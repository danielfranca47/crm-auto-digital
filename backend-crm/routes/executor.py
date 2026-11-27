from __future__ import annotations

import json
import logging
import os
import sqlite3
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)

from database import get_connection
from services.ai_orchestrator import (
    InboundEvent,
    build_context_bundle_from_inbound,
    enrich_context_bundle,
)
from services.ai_orchestrator.orchestrator import _load_training_examples
from services.qualification_state import (
    get_qualification_state,
    increment_attempt,
    upsert_qualification_state,
)
from services.jobs_service import (
    JOB_BACKOFF_SECONDS,
    JOB_STATUS_COMPLETED,
    JOB_STATUS_FAILED,
    JOB_STATUS_IN_PROGRESS,
    JOB_STATUS_PENDING,
    JOB_MAX_ATTEMPTS,
    backoff_schedule_for,
    max_attempts_for,
    LEAD_CATEGORIES,
    TYPE_WHATSAPP_FOLLOWUP_TICK,
    TYPE_WHATSAPP_FOLLOWUP_PREGENERATE,
    TYPE_WHATSAPP_APPOINTMENT_REMINDER,
    TYPE_WHATSAPP_APPOINTMENT_BRIEFING,
    TYPE_WHATSAPP_PREAGENDAMENTO_CHECKIN,
    TYPE_WHATSAPP_INBOUND,
    TYPE_EMAIL_SEND_COLD,
    apply_outcome_highlight,
    apply_suggested_category,
    create_job,
    extract_outcome_payload,
    extract_suggested_category,
    expand_type_variants,
    get_job,
    normalize_job_type,
    handle_email_report,
    is_owner_or_operator_send,
    skip_opted_out_jobs,
)
from services.opt_out import can_send_automatically
from services.owner_notifications import notify_handoff
from services.briefing_service import generate_and_send_briefing
from services.followup_reconciler import reconcile_due_followups
from services.followup_channel_context import resolve_followup_tick_channel_context
from services.followup_state import (
    progress_followup_after_auto_send,
    stop_followup_on_handoff,
    start_cart_recovery_followup,
)
from core_client import fetch_core_ai_profile_resolve
from models import AppointmentCreate, AppointmentOut, AppointmentUpdate
import routes.appointments as appointments_module

router = APIRouter(prefix="/api", tags=["WhatsApp Executor"])


def _require_service_token(x_service_token: str | None = Header(None, alias="X-Service-Token")) -> str:
    expected = os.getenv("CRM_SERVICE_TOKEN") or os.getenv("CORE_SERVICE_TOKEN")
    if not expected or x_service_token != expected:
        raise HTTPException(status_code=401, detail="Invalid service token")
    return x_service_token


def _json_dumps(data: Any) -> str:
    return json.dumps(data, ensure_ascii=False)


def _json_loads(data: Optional[str]) -> Any:
    if not data:
        return None
    try:
        return json.loads(data)
    except json.JSONDecodeError:
        return None


def _normalize_job(
    job: Dict[str, Any],
    *,
    status_override: Optional[str] = None,
    lease_owner_override: Optional[str] = None,
) -> Dict[str, Any]:
    status_map = {
        JOB_STATUS_PENDING: "queued",
        JOB_STATUS_IN_PROGRESS: "running",
        JOB_STATUS_COMPLETED: "succeeded",
        JOB_STATUS_FAILED: "failed",
    }
    raw_status = status_override or job.get("status")
    return {
        "status": status_map.get(raw_status, raw_status),
        "attempts": job.get("attempts"),
        "locked_at": job.get("started_at"),
        "lease_owner": lease_owner_override or job.get("assigned_agent_id"),
        "last_error": job.get("error"),
    }


def _parse_db_datetime(value: Optional[Any]) -> Optional[datetime]:
    if not value:
        return None
    if isinstance(value, datetime):
        return value
    text = str(value).replace(" ", "T")
    try:
        return datetime.fromisoformat(text)
    except ValueError:
        return None


def _compute_backoff_seconds(attempts: int, job_type: Optional[str] = None) -> int:
    return backoff_schedule_for(job_type).get(attempts, 0)


def _is_retryable(details: Optional[Dict[str, Any]]) -> bool:
    if not details:
        return False
    if "retryable" in details:
        return bool(details.get("retryable"))
    http_status = details.get("http_status")
    if isinstance(http_status, int):
        if http_status == 429:
            return True
        if 500 <= http_status <= 599:
            return True
    error_type = details.get("error_type")
    if isinstance(error_type, str) and error_type in {"timeout", "network"}:
        return True
    return False


@router.get("/jobs/{job_id}")
def get_job_by_id(job_id: int, _: str = Depends(_require_service_token)):
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job não encontrado")
    return {"job": job}


@router.get("/internal/jobs/next")
def get_next_job_internal(
    types: Optional[str] = Query(None, description="Comma-separated job types"),
    limit: int = Query(1, ge=1, le=10),
    _: str = Depends(_require_service_token),
):
    requested_types = []
    if types:
        for raw in types.split(","):
            cleaned = raw.strip()
            if cleaned:
                requested_types.append(normalize_job_type(cleaned))
    if not requested_types:
        raise HTTPException(status_code=400, detail="types é obrigatório")

    expanded_types: list[str] = []
    for job_type in requested_types:
        expanded_types.extend(expand_type_variants(job_type))
    if not expanded_types:
        raise HTTPException(status_code=400, detail="types inválido")

    # Filtro defensivo/redundante — a aplicação real do limite de tentativas é
    # feita em fail_job_internal (que já marca o job como failed ao esgotar).
    # Usamos o máximo entre os tipos pedidos para não excluir tentativas 4/5 de
    # tipos com override (ex.: whatsapp.appointment.reminder) sem afrouxar a
    # regra real dos demais tipos.
    max_attempts_bind = max(max_attempts_for(t) for t in expanded_types)

    placeholders = ",".join(["?"] * len(expanded_types))
    params: list[Any] = [
        JOB_STATUS_PENDING,
        *expanded_types,
        max_attempts_bind,
        limit,
    ]
    with get_connection() as conn:
        if skip_opted_out_jobs(conn):
            conn.commit()
        cur = conn.cursor()
        row = cur.execute(
            f"""
            SELECT * FROM jobs
             WHERE status=?
               AND type IN ({placeholders})
               AND COALESCE(datetime(scheduled_at), CURRENT_TIMESTAMP) <= CURRENT_TIMESTAMP
               AND attempts < ?
             ORDER BY priority DESC, COALESCE(datetime(scheduled_at), created_at) ASC, created_at ASC, id ASC
             LIMIT ?
            """,
            params,
        ).fetchone()
    if not row:
        return Response(status_code=204)
    job = dict(row)
    job["payload"] = _json_loads(job.get("payload"))
    job["result"] = _json_loads(job.get("result"))
    return {"job": job}


def _fetch_latest_ai_decision(lead_id: int) -> Optional[Dict[str, Any]]:
    with get_connection() as conn:
        cur = conn.cursor()
        row = cur.execute(
            """
            SELECT notes FROM prospection_logs
             WHERE lead_id = ? AND action = 'ai_decided'
             ORDER BY id DESC
             LIMIT 1
            """,
            (lead_id,),
        ).fetchone()
    if not row:
        return None
    notes = row["notes"]
    if not notes:
        return None
    try:
        return json.loads(notes)
    except json.JSONDecodeError:
        return {"raw_notes": notes}


def _extract_preagendamento_checkin_iso(result_obj: Dict[str, Any]) -> Optional[str]:
    """Extrai checkin_at_iso do sinal emitido pelo child de pré-agendamento."""
    trace = result_obj.get("decision_trace") or {}
    child_sigs = trace.get("child_signals_structured") or {}
    val = child_sigs.get("checkin_at_iso")
    return str(val).strip() if val else None


def _dispatch_sales_flow_media(
    lead_id: int,
    user_id: int,
    phone: str,
    pre_send_media: list,
) -> List[Dict[str, Any]]:
    """Monta as specs de job de mídia pré-envio, sem criar o job.

    Não chama create_job() aqui: esta função roda dentro do BEGIN IMMEDIATE de
    complete_job_internal() — abrir uma conexão nova nesse momento colide com o
    lock ainda aberto ("database is locked"). O chamador cria os jobs a partir
    das specs devolvidas, sempre depois do próprio commit.
    """
    from services.jobs_service import TYPE_WHATSAPP_SEND
    pending_jobs: List[Dict[str, Any]] = []
    for item in sorted(pre_send_media, key=lambda m: m.get("send_order", 0)):
        media_url = item.get("media_url")
        if not media_url:
            continue
        pending_jobs.append({
            "job_type": TYPE_WHATSAPP_SEND,
            "payload": {
                "lead_id": lead_id,
                "user_id": user_id,
                "phone": phone,
                "body": "",
                "media_url": media_url,
                "media_type": item.get("media_type", "image"),
                "source": "sales_flow_media",
            },
            "user_id": user_id,
        })
    return pending_jobs


_PHASE_ID_TO_CATEGORY = {
    "p1":  "qualification",
    "p2":  "apresentation",
    "p3a": "pre-agendamento",
    "p3b": "agendamento",
    "p4":  "followup",
    "p5":  "closing",
}


def _dispatch_system_actions(
    lead_id: int,
    user_id: int,
    phone: str,
    system_actions: list,
    conn,
    *,
    instance_id: Optional[str] = None,
    provider: Optional[str] = None,
    source_message_id: Optional[str] = None,
    inbound_message_text: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Executa os system_actions e devolve as specs de job pendentes de criação.

    Não chama create_job() para nenhuma ação: esta função roda dentro do
    BEGIN IMMEDIATE de complete_job_internal() — abrir uma conexão nova nesse
    momento colide com o lock ainda aberto ("database is locked"). O
    chamador cria os jobs a partir das specs devolvidas, sempre depois do
    próprio commit. Ações que só alteram estado via `conn` (advance_phase,
    mark_phase_triggered, mark_trigger_fired, mark_branch_selected,
    sales_flow_pause_set/clear, mark_knowledge_shown) não são afetadas — não
    criam job.
    """
    from services.jobs_service import TYPE_SALES_FLOW_WEBHOOK, TYPE_WHATSAPP_SEND
    pending_jobs: List[Dict[str, Any]] = []
    for action in system_actions:
        atype = action.get("type")

        if atype == "send_message":
            body = action.get("content", "")
            if not body:
                continue
            pending_jobs.append({
                "job_type": TYPE_WHATSAPP_SEND,
                "payload": {
                    "lead_id": lead_id,
                    "user_id": user_id,
                    "phone": phone,
                    "body": body,
                    "source": "sales_flow_message",
                },
                "user_id": user_id,
            })

        elif atype == "send_media":
            media_url = action.get("media_url", "")
            if not media_url:
                continue
            pending_jobs.append({
                "job_type": TYPE_WHATSAPP_SEND,
                "payload": {
                    "lead_id": lead_id,
                    "user_id": user_id,
                    "phone": phone,
                    "body": "",
                    "media_url": media_url,
                    "media_type": action.get("media_type", "image"),
                    "source": "sales_flow_media",
                },
                "user_id": user_id,
            })

        elif atype == "advance_phase":
            target = action.get("target_phase")
            category = _PHASE_ID_TO_CATEGORY.get(target) if target else None
            if category:
                apply_suggested_category(
                    conn,
                    lead_id=lead_id,
                    user_id=user_id,
                    suggested_category=category,
                    reason="sales_flow_advance_phase",
                    inbound_message_text=inbound_message_text,
                )

        elif atype == "mark_phase_triggered":
            phase_id = action.get("phase_id", "")
            if phase_id:
                import json
                row = conn.execute(
                    "SELECT phases_triggered FROM leads WHERE id = ? AND user_id = ?", (lead_id, user_id)
                ).fetchone()
                if row:
                    try:
                        existing: list = json.loads(row["phases_triggered"] or "[]")
                    except (ValueError, TypeError):
                        existing = []
                    if phase_id not in existing:
                        existing.append(phase_id)
                        conn.execute(
                            "UPDATE leads SET phases_triggered = ? WHERE id = ? AND user_id = ?",
                            (json.dumps(existing), lead_id, user_id),
                        )
                        conn.commit()

        elif atype == "mark_trigger_fired":
            block_id = action.get("block_id", "")
            if block_id:
                import json
                row = conn.execute(
                    "SELECT triggers_fired FROM leads WHERE id = ? AND user_id = ?", (lead_id, user_id)
                ).fetchone()
                if row:
                    try:
                        existing_tf: list = json.loads(row["triggers_fired"] or "[]")
                    except (ValueError, TypeError):
                        existing_tf = []
                    if block_id not in existing_tf:
                        existing_tf.append(block_id)
                        conn.execute(
                            "UPDATE leads SET triggers_fired = ? WHERE id = ? AND user_id = ?",
                            (json.dumps(existing_tf), lead_id, user_id),
                        )
                        conn.commit()

        elif atype == "mark_branch_selected":
            branch_block_id = action.get("block_id", "")
            branch_id = action.get("branch_id", "")
            if branch_block_id and branch_id:
                import json
                row = conn.execute(
                    "SELECT branches_selected FROM leads WHERE id = ? AND user_id = ?", (lead_id, user_id)
                ).fetchone()
                if row:
                    try:
                        existing_bs: dict = json.loads(row["branches_selected"] or "{}")
                    except (ValueError, TypeError):
                        existing_bs = {}
                    if existing_bs.get(branch_block_id) != branch_id:
                        existing_bs[branch_block_id] = branch_id
                        conn.execute(
                            "UPDATE leads SET branches_selected = ? WHERE id = ? AND user_id = ?",
                            (json.dumps(existing_bs), lead_id, user_id),
                        )
                        conn.commit()

        elif atype == "webhook":
            url = (action.get("url") or "").strip()
            if not url:
                continue
            lead_row = conn.execute(
                "SELECT companyName, contactName, email FROM leads WHERE id = ? AND user_id = ?",
                (lead_id, user_id),
            ).fetchone()
            pending_jobs.append({
                "job_type": TYPE_SALES_FLOW_WEBHOOK,
                "payload": {
                    "lead_id": lead_id,
                    "phone": phone,
                    "name": (lead_row["contactName"] or lead_row["companyName"]) if lead_row else None,
                    "email": lead_row["email"] if lead_row else None,
                    "url": url,
                    "method": (action.get("method") or "POST").strip().upper(),
                    "note": action.get("note") or "",
                    "block_id": action.get("block_id", ""),
                    "phase_id": action.get("phase_id", ""),
                    "triggered_at": datetime.now(timezone.utc).isoformat(),
                },
                "user_id": user_id,
            })

        elif atype == "sales_flow_pause_set":
            wait_until = action.get("wait_until", "")
            block_id = action.get("block_id", "")
            if wait_until and block_id:
                conn.execute(
                    "UPDATE leads SET sales_flow_wait = ? WHERE id = ? AND user_id = ?",
                    (
                        json.dumps({
                            "until": wait_until,
                            "block_id": block_id,
                            "phase_id": action.get("phase_id", ""),
                            "suppress_llm": bool(action.get("suppress_llm")),
                        }),
                        lead_id,
                        user_id,
                    ),
                )
                conn.commit()

        elif atype == "sales_flow_pause_clear":
            conn.execute(
                "UPDATE leads SET sales_flow_wait = NULL WHERE id = ? AND user_id = ?",
                (lead_id, user_id),
            )
            conn.commit()

        elif atype == "mark_knowledge_shown":
            categories = action.get("categories") or []
            if categories:
                import json
                row = conn.execute(
                    "SELECT knowledge_categories_shown FROM leads WHERE id = ? AND user_id = ?", (lead_id, user_id)
                ).fetchone()
                if row:
                    try:
                        existing_kc: list = json.loads(row["knowledge_categories_shown"] or "[]")
                    except (ValueError, TypeError):
                        existing_kc = []
                    changed = False
                    for category in categories:
                        if category not in existing_kc:
                            existing_kc.append(category)
                            changed = True
                    if changed:
                        conn.execute(
                            "UPDATE leads SET knowledge_categories_shown = ? WHERE id = ? AND user_id = ?",
                            (json.dumps(existing_kc), lead_id, user_id),
                        )
                        conn.commit()

        elif atype == "requeue_pending_message":
            pending_text = str(action.get("message_text") or "").strip()
            if not pending_text:
                continue
            if not instance_id or not provider:
                # Sem instance_id/provider não há como enviar a resposta depois —
                # loga e descarta em vez de criar um job que nunca vai poder responder.
                logger.warning(
                    "event=requeue_pending_message_skipped reason=missing_channel_context "
                    "lead_id=%s user_id=%s",
                    lead_id, user_id,
                )
                continue
            from services.whatsapp_inbound.inbound_handler import build_job_payload
            new_payload = build_job_payload(
                lead_id=lead_id,
                user_id=user_id,
                instance_id=instance_id,
                provider=provider,
                phone=phone,
                message_text=pending_text,
                external_event_id=f"requeue:{source_message_id or ''}:{uuid.uuid4().hex[:8]}",
                received_at=datetime.now(timezone.utc).isoformat(),
            )
            pending_jobs.append({
                "job_type": TYPE_WHATSAPP_INBOUND,
                "payload": new_payload,
                "user_id": user_id,
            })
            logger.info(
                "event=requeue_pending_message_queued lead_id=%s user_id=%s source_message_id=%s",
                lead_id, user_id, source_message_id,
            )

    return pending_jobs


def _build_preagendamento_checkin_job(
    lead_id: int,
    user_id: int,
    checkin_at_iso: str,
) -> Optional[Dict[str, Any]]:
    """Monta a spec do job de check-in de pré-agendamento, sem criar o job.

    Não chama create_job() aqui: quem chama esta função (complete_job_internal)
    está dentro do próprio BEGIN IMMEDIATE — abrir conexão nova nesse momento
    colide com o lock ainda aberto ("database is locked"). O chamador cria o
    job a partir da spec devolvida, sempre depois do próprio commit.
    """
    try:
        checkin_dt = datetime.fromisoformat(checkin_at_iso)
        if checkin_dt.tzinfo is None:
            checkin_dt = checkin_dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None
    if checkin_dt <= datetime.now(timezone.utc):
        return None
    return {
        "job_type": TYPE_WHATSAPP_PREAGENDAMENTO_CHECKIN,
        "payload": {"lead_id": lead_id, "user_id": user_id, "checkin_at_iso": checkin_at_iso},
        "scheduled_at": checkin_dt,
        "user_id": user_id,
    }


@router.get("/whatsapp/execution-context")
def whatsapp_execution_context(
    job_id: int = Query(..., description="ID do job inbound"),
    _: str = Depends(_require_service_token),
):
    job = get_job(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job não encontrado")

    payload = job.get("payload") or {}
    lead_id = payload.get("lead_id")
    user_id = payload.get("user_id")
    message_text = payload.get("message_text")
    if not lead_id or not user_id:
        raise HTTPException(status_code=400, detail="Payload do job incompleto para montar contexto")

    job_type = normalize_job_type(job.get("type") or "")
    if job_type in (TYPE_WHATSAPP_FOLLOWUP_TICK, TYPE_WHATSAPP_FOLLOWUP_PREGENERATE):
        with get_connection() as conn:
            channel_ctx = resolve_followup_tick_channel_context(conn, lead_id=int(lead_id), user_id=int(user_id))
        payload = {
            **payload,
            "message_text": str(message_text or "followup_tick_auto_trigger"),
            "instance_id": channel_ctx.get("instance_id"),
            "provider": channel_ctx.get("provider"),
            "phone": channel_ctx.get("phone") or payload.get("phone"),
        }
    elif job_type == TYPE_WHATSAPP_APPOINTMENT_REMINDER:
        with get_connection() as conn:
            channel_ctx = resolve_followup_tick_channel_context(conn, lead_id=int(lead_id), user_id=int(user_id))
        payload = {
            **payload,
            "message_text": str(message_text or "appointment_reminder_trigger"),
            "instance_id": channel_ctx.get("instance_id"),
            "provider": channel_ctx.get("provider"),
            "phone": channel_ctx.get("phone") or payload.get("phone"),
        }
    elif job_type == TYPE_WHATSAPP_PREAGENDAMENTO_CHECKIN:
        with get_connection() as conn:
            channel_ctx = resolve_followup_tick_channel_context(conn, lead_id=int(lead_id), user_id=int(user_id))
        payload = {
            **payload,
            "message_text": "preagendamento_checkin_trigger",
            "instance_id": channel_ctx.get("instance_id"),
            "provider": channel_ctx.get("provider"),
            "phone": channel_ctx.get("phone") or payload.get("phone"),
        }

    event = InboundEvent(
        user_id=int(user_id),
        lead_id=int(lead_id),
        channel="whatsapp",
        message_text=str(payload.get("message_text") or ""),
        received_at=str(payload.get("received_at") or ""),
        phone=payload.get("phone"),
        message_id=payload.get("message_id"),
        instance_id=payload.get("instance_id"),
        provider=payload.get("provider"),
    )

    bundle = build_context_bundle_from_inbound(event)
    bundle = enrich_context_bundle(bundle, event.user_id)
    decision = _fetch_latest_ai_decision(lead_id=event.lead_id)
    qualification_state = get_qualification_state(event.lead_id)

    if bundle.lead.get("bot_disabled"):
        bundle.metadata["bot_disabled"] = True
        _reason = bundle.lead.get("bot_disabled_reason")
        _meeting_management_enabled = bool((bundle.ai_profile or {}).get("meeting_management_enabled", True))
        if _reason == "meeting_scheduled" and not _meeting_management_enabled:
            _reason = None
        bundle.metadata["bot_disabled_reason"] = _reason

    bundle.metadata["allowed_lead_categories"] = LEAD_CATEGORIES

    # training_examples carregado separadamente pois requer ai_profile_id resolvido
    _ai_profile = bundle.ai_profile or {}
    training_examples = _load_training_examples(
        user_id=event.user_id,
        ai_profile_id=_ai_profile.get("id", 0),
        agent_mode=_ai_profile.get("agent_mode"),
    )

    return {
        "job": job,
        "lead": bundle.lead,
        "history": bundle.history,
        "ai_profile": bundle.ai_profile,
        "playbook": bundle.playbook,
        "decision": decision,
        "qualification_state": qualification_state,
        "metadata": bundle.metadata,
        "knowledge_items": bundle.knowledge_items or {},
        "knowledge_media": bundle.knowledge_media or {},
        "knowledge_reference": bundle.knowledge_reference or [],
        "lead_detected_language": bundle.lead_detected_language or "all",
        "generated_prompt_parts": bundle.generated_prompt_parts or {},
        "training_examples": training_examples,
    }


class PregenerateResultPayload(BaseModel):
    lead_id: int
    user_id: int
    content: str


@router.put("/whatsapp/followup/scheduled-message")
def save_pregenerated_message(
    payload: PregenerateResultPayload,
    _: str = Depends(_require_service_token),
):
    """Salva mensagem pré-gerada pelo executor em followup_contract.scheduled_message."""
    with get_connection() as conn:
        row = conn.execute(
            "SELECT followup_contract FROM leads WHERE id = ? AND user_id = ?",
            (payload.lead_id, payload.user_id),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Lead não encontrado")

        raw = row["followup_contract"]
        if isinstance(raw, str) and raw.strip():
            try:
                contract = json.loads(raw)
            except json.JSONDecodeError:
                contract = {}
        elif isinstance(raw, dict):
            contract = raw
        else:
            contract = {}

        existing = contract.get("scheduled_message") or {}
        if existing.get("edited_by_user"):
            return {"status": "skipped", "reason": "user_already_edited"}

        contract["scheduled_message"] = {
            "content": payload.content,
            "media_url": None,
            "media_type": None,
            "edited_by_user": False,
            "saved_at": datetime.now(timezone.utc).isoformat(),
        }
        conn.execute(
            "UPDATE leads SET followup_contract = ?, lastMovement = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?",
            (json.dumps(contract, ensure_ascii=False), payload.lead_id, payload.user_id),
        )
        conn.commit()
    return {"status": "ok"}


class QualificationStateUpsertRequest(BaseModel):
    user_id: int
    patch: Dict[str, Any] = Field(default_factory=dict)


class QualificationStateAttemptRequest(BaseModel):
    user_id: int
    field: str


class FollowupReconcileRequest(BaseModel):
    limit: int = Field(default=100, ge=1, le=500)
    dry_run: bool = False


class ExecuteBriefingRequest(BaseModel):
    job_id: int
    lead_id: int
    user_id: int
    appointment_id: Optional[int] = None


@router.post("/internal/appointments/briefing/execute")
def execute_appointment_briefing(
    payload: ExecuteBriefingRequest,
    _: str = Depends(_require_service_token),
):
    """Executa o job de briefing pré-reunião: gera e envia o dossiê para o operador."""
    job = get_job(payload.job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job não encontrado")

    job_type = normalize_job_type(job.get("type") or "")
    if job_type != TYPE_WHATSAPP_APPOINTMENT_BRIEFING:
        raise HTTPException(status_code=400, detail="Tipo de job inválido para briefing")

    try:
        generate_and_send_briefing(
            lead_id=payload.lead_id,
            user_id=payload.user_id,
            appointment_id=payload.appointment_id,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Erro ao gerar briefing: {exc}")

    return {"status": "ok", "job_id": payload.job_id}


@router.post("/internal/followup/reconcile")
def reconcile_followup_internal(
    payload: FollowupReconcileRequest,
    _: str = Depends(_require_service_token),
):
    result = reconcile_due_followups(limit=payload.limit, dry_run=payload.dry_run)
    return {"status": "ok", **result}


@router.get("/internal/leads/{lead_id}/qualification-state")
def get_lead_qualification_state(
    lead_id: int,
    _: str = Depends(_require_service_token),
):
    return {"qualification_state": get_qualification_state(lead_id)}


@router.post("/internal/leads/{lead_id}/qualification-state")
def upsert_lead_qualification_state(
    lead_id: int,
    payload: QualificationStateUpsertRequest,
    _: str = Depends(_require_service_token),
):
    state = upsert_qualification_state(lead_id=lead_id, user_id=payload.user_id, patch=payload.patch or {})
    return {"qualification_state": state}


@router.post("/internal/leads/{lead_id}/qualification-state/increment-attempt")
def increment_lead_qualification_attempt(
    lead_id: int,
    payload: QualificationStateAttemptRequest,
    _: str = Depends(_require_service_token),
):
    state = increment_attempt(lead_id=lead_id, user_id=payload.user_id, field=payload.field)
    return {"qualification_state": state}


class OutboundMessage(BaseModel):
    job_id: int
    lead_id: int
    user_id: int
    phone: str
    body: str
    provider_message_id: str | None = None
    in_reply_to_message_id: str | None = None


class SendPermissionRequest(BaseModel):
    user_id: int
    lead_id: Optional[int] = None
    phone: Optional[str] = None


class ClaimJobRequest(BaseModel):
    lease_owner: str = Field(..., description="Identificador do executor/worker")
    lease_ttl_seconds: int = Field(300, ge=1, description="Tempo de lease em segundos")


class CompleteJobRequest(BaseModel):
    result: Dict[str, Any] = Field(default_factory=dict)


class FailJobRequest(BaseModel):
    error: str = Field(..., description="Mensagem de erro")
    details: Optional[Dict[str, Any]] = Field(default=None)


class BotDisabledRequest(BaseModel):
    disabled: bool
    reason: Optional[str] = None


class HandoffRequestedLog(BaseModel):
    user_id: int
    lead_id: int
    job_id: int
    message_id: Optional[str] = None
    reason: Optional[str] = None
    policy: str
    identity_mode: str


class MeetingScheduledLog(BaseModel):
    lead_id: int
    user_id: Optional[int] = None
    job_id: Optional[int] = None
    reason: str


class MarkOutboundSentRequest(BaseModel):
    provider_message_id: str
    provider: Optional[str] = None


class AttachProviderRequest(BaseModel):
    provider_message_id: str
    provider: Optional[str] = None


@router.get("/internal/outbound-events/{outbound_event_id}")
def get_outbound_event_internal(
    outbound_event_id: int,
    _: str = Depends(_require_service_token),
):
    with get_connection() as conn:
        cur = conn.cursor()
        row = cur.execute(
            "SELECT * FROM outbound_events WHERE id = ?",
            (outbound_event_id,),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Outbound event não encontrado")
    event = dict(row)
    return {"outbound_event": event}


@router.post("/internal/jobs/{job_id}/claim")
def claim_job_internal(
    job_id: int,
    payload: ClaimJobRequest,
    _: str = Depends(_require_service_token),
):
    final_status = JOB_STATUS_FAILED
    with get_connection() as conn:
        cur = conn.cursor()
        cur.execute("BEGIN IMMEDIATE")
        row = cur.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
        if not row:
            conn.rollback()
            raise HTTPException(status_code=404, detail="Job não encontrado")

        current_status = row["status"]
        if current_status in {JOB_STATUS_COMPLETED, JOB_STATUS_FAILED}:
            conn.rollback()
            raise HTTPException(status_code=409, detail="Job já finalizado")

        if current_status == JOB_STATUS_IN_PROGRESS:
            started_at = _parse_db_datetime(row["started_at"])
            if started_at:
                now = datetime.utcnow()
                if (now - started_at).total_seconds() < payload.lease_ttl_seconds:
                    conn.rollback()
                    raise HTTPException(status_code=409, detail="Job já está em execução")

        threshold_delta = f"-{payload.lease_ttl_seconds} seconds"
        updated = cur.execute(
            """
            UPDATE jobs
               SET status=?,
                   started_at=CURRENT_TIMESTAMP,
                   attempts=attempts + 1,
                   updated_at=CURRENT_TIMESTAMP
             WHERE id=?
               AND status IN (?, ?)
               AND (
                    status != ?
                    OR started_at IS NULL
                    OR started_at < datetime('now', ?)
               )
            """,
            (
                JOB_STATUS_IN_PROGRESS,
                job_id,
                JOB_STATUS_PENDING,
                JOB_STATUS_IN_PROGRESS,
                JOB_STATUS_IN_PROGRESS,
                threshold_delta,
            ),
        )
        if updated.rowcount == 0:
            conn.rollback()
            raise HTTPException(status_code=409, detail="Job já está em execução")

        refreshed = cur.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
        conn.commit()

    job = dict(refreshed)
    job["payload"] = _json_loads(job.get("payload"))
    job["result"] = _json_loads(job.get("result"))
    return {
        "job": job,
        "normalized": _normalize_job(
            job,
            status_override=JOB_STATUS_IN_PROGRESS,
            lease_owner_override=payload.lease_owner,
        ),
    }


@router.post("/internal/jobs/{job_id}/complete")
def complete_job_internal(
    job_id: int,
    payload: CompleteJobRequest,
    _: str = Depends(_require_service_token),
):
    result_txt = _json_dumps(payload.result)
    pending_jobs: List[Dict[str, Any]] = []
    with get_connection() as conn:
        cur = conn.cursor()
        cur.execute("BEGIN IMMEDIATE")
        row = cur.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
        if not row:
            conn.rollback()
            raise HTTPException(status_code=404, detail="Job não encontrado")
        if row["status"] in {JOB_STATUS_COMPLETED, JOB_STATUS_FAILED}:
            conn.rollback()
            raise HTTPException(status_code=409, detail="Job já finalizado")

        job_payload = _json_loads(row["payload"]) or {}
        job_type = normalize_job_type(row["type"])

        cur.execute(
            """
            UPDATE jobs
               SET status=?,
                   completed_at=CURRENT_TIMESTAMP,
                   result=?,
                   error=NULL,
                   started_at=NULL,
                   updated_at=CURRENT_TIMESTAMP
             WHERE id=?
            """,
            (JOB_STATUS_COMPLETED, result_txt, job_id),
        )

        if job_type == TYPE_WHATSAPP_INBOUND:
            lead_id = job_payload.get("lead_id")
            if lead_id is not None:
                result_obj = payload.result if isinstance(payload.result, dict) else {}
                decision_trace = result_obj.get("decision_trace") if isinstance(result_obj.get("decision_trace"), dict) else None
                outcome = result_obj.get("outcome")
                suggested_category, category_reason = extract_suggested_category(payload.result)
                apply_suggested_category(
                    conn,
                    lead_id=int(lead_id),
                    user_id=row["user_id"],
                    suggested_category=suggested_category,
                    reason=category_reason,
                    inbound_message_text=job_payload.get("message_text"),
                    decision_trace=decision_trace,
                    outcome=outcome,
                )
                # outcome / kanban_highlight MUST be persisted only for inbound jobs.
                # Never persist these signals for outbound (whatsapp.send.local).
                outcome, highlight, outcome_reason, source_job_id = extract_outcome_payload(payload.result)
                apply_outcome_highlight(
                    conn,
                    lead_id=int(lead_id),
                    user_id=row["user_id"],
                    outcome=outcome,
                    highlight=highlight,
                    reason=outcome_reason,
                    source_job_id=source_job_id,
                )
                checkin_iso = _extract_preagendamento_checkin_iso(result_obj)
                if checkin_iso:
                    checkin_job = _build_preagendamento_checkin_job(
                        lead_id=int(lead_id),
                        user_id=row["user_id"],
                        checkin_at_iso=checkin_iso,
                    )
                    if checkin_job:
                        pending_jobs.append(checkin_job)
                _pre_send_media = result_obj.get("pre_send_media") or []
                if isinstance(_pre_send_media, dict):
                    _pre_send_media = [_pre_send_media]
                _lead_phone = job_payload.get("phone")
                if _lead_phone and _pre_send_media:
                    pending_jobs.extend(_dispatch_sales_flow_media(
                        lead_id=int(lead_id),
                        user_id=row["user_id"],
                        phone=_lead_phone,
                        pre_send_media=_pre_send_media,
                    ))
                _system_actions = result_obj.get("system_actions") or []
                if _lead_phone and _system_actions:
                    pending_jobs.extend(_dispatch_system_actions(
                        lead_id=int(lead_id),
                        user_id=row["user_id"],
                        phone=_lead_phone,
                        system_actions=_system_actions,
                        conn=conn,
                        instance_id=job_payload.get("instance_id"),
                        provider=job_payload.get("provider"),
                        source_message_id=job_payload.get("message_id"),
                        inbound_message_text=job_payload.get("message_text"),
                    ))
        elif job_type == TYPE_EMAIL_SEND_COLD:
            result_obj = payload.result if isinstance(payload.result, dict) else {}
            handle_email_report(
                conn, job_payload, JOB_STATUS_COMPLETED, result_obj, None, user_id=row["user_id"]
            )

        refreshed = cur.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
        conn.commit()

    # create_job() abre a própria conexão — só depois do commit acima, senão a
    # transação ainda aberta causa "database is locked" (ver _dispatch_system_actions
    # e afins, que por isso só devolvem specs em vez de criar o job).
    for job_spec in pending_jobs:
        create_job(**job_spec)

    job = dict(refreshed)
    job["payload"] = _json_loads(job.get("payload"))
    job["result"] = _json_loads(job.get("result"))
    return {"job": job, "normalized": _normalize_job(job, status_override=JOB_STATUS_COMPLETED)}


@router.post("/internal/jobs/{job_id}/fail")
def fail_job_internal(
    job_id: int,
    payload: FailJobRequest,
    _: str = Depends(_require_service_token),
):
    details = payload.details or {}
    if payload.details is not None:
        error_txt = _json_dumps({"error": payload.error, "details": payload.details})
    else:
        error_txt = str(payload.error)

    final_status = JOB_STATUS_FAILED
    with get_connection() as conn:
        cur = conn.cursor()
        cur.execute("BEGIN IMMEDIATE")
        row = cur.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
        if not row:
            conn.rollback()
            raise HTTPException(status_code=404, detail="Job não encontrado")
        if row["status"] in {JOB_STATUS_COMPLETED, JOB_STATUS_FAILED}:
            conn.rollback()
            raise HTTPException(status_code=409, detail="Job já finalizado")

        attempts = int(row["attempts"] or 0)
        job_type = row["type"]
        retryable = _is_retryable(details)
        update_stmt = None
        update_params: list[Any] = []
        if retryable and attempts < max_attempts_for(job_type):
            final_status = JOB_STATUS_PENDING
            backoff_seconds = _compute_backoff_seconds(attempts, job_type)
            schedule_expr = "CURRENT_TIMESTAMP"
            schedule_params: list[Any] = []
            if backoff_seconds > 0:
                schedule_expr = "datetime('now', ?)"
                schedule_params.append(f"+{backoff_seconds} seconds")
            update_stmt = f"""
                UPDATE jobs
                   SET status=?,
                       error=?,
                       result=NULL,
                       started_at=NULL,
                       assigned_agent_id=NULL,
                       scheduled_at={schedule_expr},
                       completed_at=NULL,
                       updated_at=CURRENT_TIMESTAMP
                 WHERE id=?
            """
            update_params = [JOB_STATUS_PENDING, error_txt, *schedule_params, job_id]
        else:
            update_stmt = """
                UPDATE jobs
                   SET status=?,
                       completed_at=CURRENT_TIMESTAMP,
                       error=?,
                       result=NULL,
                       started_at=NULL,
                       assigned_agent_id=NULL,
                       updated_at=CURRENT_TIMESTAMP
                 WHERE id=?
            """
            update_params = [JOB_STATUS_FAILED, error_txt, job_id]
        cur.execute(update_stmt, update_params)

        if normalize_job_type(job_type) == TYPE_EMAIL_SEND_COLD:
            job_payload = _json_loads(row["payload"]) or {}
            handle_email_report(
                conn, job_payload, final_status, None, payload.error, user_id=row["user_id"]
            )

        refreshed = cur.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
        conn.commit()

    job = dict(refreshed)
    job["payload"] = _json_loads(job.get("payload"))
    job["result"] = _json_loads(job.get("result"))
    return {"job": job, "normalized": _normalize_job(job, status_override=final_status)}


@router.post("/internal/leads/{lead_id}/bot-disabled")
def set_lead_bot_disabled(
    lead_id: int,
    payload: BotDisabledRequest,
    _: str = Depends(_require_service_token),
):
    with get_connection() as conn:
        cur = conn.cursor()
        row = cur.execute("SELECT id, user_id FROM leads WHERE id = ?", (lead_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Lead não encontrado")

        cur.execute(
            """
            UPDATE leads
               SET bot_disabled = ?,
                   bot_disabled_reason = ?,
                   lastMovement = CURRENT_TIMESTAMP
             WHERE id = ?
            """,
            (
                1 if payload.disabled else 0,
                (payload.reason or None) if payload.disabled else None,
                lead_id,
            ),
        )

        notes = {"disabled": payload.disabled}
        if payload.reason:
            notes["reason"] = payload.reason
        cur.execute(
            """
            INSERT INTO prospection_logs (lead_id, channel, message_id, action, notes, user_id)
            VALUES (?, NULL, NULL, 'bot_disabled_changed', ?, ?)
            """,
            (lead_id, _json_dumps(notes), row["user_id"]),
        )
        if payload.disabled:
            stop_followup_on_handoff(
                conn,
                lead_id=lead_id,
                user_id=int(row["user_id"]),
                reason=payload.reason,
            )
        conn.commit()
        return {"status": "ok", "lead_id": lead_id, "bot_disabled": payload.disabled}


@router.post("/internal/leads/{lead_id}/buying-signal")
def create_buying_signal_notification(
    lead_id: int,
    _: str = Depends(_require_service_token),
):
    """Cria notificação buying_signal_detected para o operador."""
    with get_connection() as conn:
        cur = conn.cursor()
        row = cur.execute("SELECT id, user_id FROM leads WHERE id = ?", (lead_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Lead não encontrado")
        user_id = row["user_id"]
        cur.execute(
            """
            INSERT INTO notifications (user_id, lead_id, type, read, created_at)
            VALUES (?, ?, 'buying_signal_detected', 0, CURRENT_TIMESTAMP)
            """,
            (user_id, lead_id),
        )
        conn.commit()
    return {"status": "ok", "lead_id": lead_id}


@router.post("/internal/logs/handoff-requested")
def log_handoff_requested(
    payload: HandoffRequestedLog,
    _: str = Depends(_require_service_token),
):
    with get_connection() as conn:
        cur = conn.cursor()
        notes = payload.dict()
        cur.execute(
            """
            INSERT INTO prospection_logs (lead_id, channel, message_id, action, notes, user_id)
            VALUES (?, NULL, NULL, 'handoff_requested', ?, ?)
            """,
            (payload.lead_id, _json_dumps(notes), payload.user_id),
        )
        owns_lead = cur.execute(
            "SELECT 1 FROM leads WHERE id = ? AND user_id = ?", (payload.lead_id, payload.user_id)
        ).fetchone()
        if owns_lead:
            notify_handoff(conn, user_id=payload.user_id, lead_id=payload.lead_id, reason=payload.reason)
        conn.commit()
        return {"status": "ok"}


@router.post("/internal/logs/meeting-scheduled")
def log_meeting_scheduled(
    payload: MeetingScheduledLog,
    _: str = Depends(_require_service_token),
):
    with get_connection() as conn:
        cur = conn.cursor()
        notes = payload.dict()
        user_id = payload.user_id
        if user_id is None:
            row = cur.execute("SELECT user_id FROM leads WHERE id = ?", (payload.lead_id,)).fetchone()
            if row:
                user_id = row["user_id"]
        cur.execute(
            """
            INSERT INTO prospection_logs (lead_id, channel, message_id, action, notes, user_id)
            VALUES (?, NULL, NULL, 'meeting_scheduled', ?, ?)
            """,
            (payload.lead_id, _json_dumps(notes), user_id),
        )
        conn.commit()
        return {"status": "ok"}


@router.post("/internal/appointments", response_model=AppointmentOut, status_code=201)
def create_appointment_internal(
    payload: AppointmentCreate,
    _: str = Depends(_require_service_token),
) -> AppointmentOut:
    """Cria appointment em nome do backend-executors (Playground e WhatsApp real).

    Rota irmã de POST /api/appointments (rota pública, exige JWT de usuário via
    require_crm_access) — o executor só tem X-Service-Token, nunca um JWT de usuário.
    Confia no lead_id vindo do contexto já resolvido pelo próprio backend-crm.
    Ver docs/implementations/fix-confirm-exact-agenda-vazia.md, Fase 2.
    """
    with get_connection() as conn:
        appointments_module._ensure_lead_exists(conn, payload.lead_id)
        owner_user_id = appointments_module._resolve_owner_user_id(conn, lead_id=payload.lead_id)
        return appointments_module._create_appointment_row(conn, payload, owner_user_id)


@router.put("/internal/appointments/{appointment_id}", response_model=AppointmentOut)
def update_appointment_internal(
    appointment_id: int,
    payload: AppointmentUpdate,
    _: str = Depends(_require_service_token),
) -> AppointmentOut:
    """Reagenda um appointment em nome do backend-executors. Ver create_appointment_internal."""
    with get_connection() as conn:
        row = appointments_module._get_appointment(conn, appointment_id)
        current = {key: row[key] for key in row.keys()}
        owner_user_id = appointments_module._resolve_owner_user_id(
            conn, lead_id=current.get("lead_id"), fallback_user_id=current.get("user_id")
        )
        return appointments_module._update_appointment_row(conn, appointment_id, payload, owner_user_id, current)


@router.post("/internal/appointments/{appointment_id}/cancel", response_model=AppointmentOut)
def cancel_appointment_internal(
    appointment_id: int,
    _: str = Depends(_require_service_token),
) -> AppointmentOut:
    """Cancela um appointment em nome do backend-executors. Ver create_appointment_internal."""
    with get_connection() as conn:
        row = appointments_module._get_appointment(conn, appointment_id)
        appointment = {key: row[key] for key in row.keys()}
        owner_user_id = appointments_module._resolve_owner_user_id(
            conn, lead_id=appointment.get("lead_id"), fallback_user_id=appointment.get("user_id")
        )
    return appointments_module._update_status(appointment_id, "canceled", owner_user_id)


@router.post("/internal/contacts/send-permission")
def check_send_permission(
    payload: SendPermissionRequest,
    _: str = Depends(_require_service_token),
):
    """Para os envios do executor que não passam por /whatsapp/outbound.

    POST para o telefone não ficar nos logs de acesso.
    """
    with get_connection() as conn:
        allowed = can_send_automatically(conn, payload.user_id, payload.phone, lead_id=payload.lead_id)
    return {"allowed": allowed}


@router.post("/whatsapp/outbound")
def register_outbound(
    payload: OutboundMessage,
    _: str = Depends(_require_service_token),
):
    if not payload.in_reply_to_message_id:
        raise HTTPException(
            status_code=400,
            detail="in_reply_to_message_id é obrigatório para outbound WhatsApp",
        )

    job = get_job(payload.job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job não encontrado")
    if job.get("user_id") and int(job["user_id"]) != payload.user_id:
        raise HTTPException(status_code=400, detail="user_id não corresponde ao job")

    with get_connection() as conn:
        # Ponto central do opt-out: o executor só envia com status reserved/reserved_exists
        if not is_owner_or_operator_send(job.get("payload")) and not can_send_automatically(
            conn, payload.user_id, payload.phone, lead_id=payload.lead_id
        ):
            logger.info(
                "event=outbound_blocked_opt_out job_id=%s lead_id=%s user_id=%s",
                payload.job_id, payload.lead_id, payload.user_id,
            )
            return {"status": "opted_out"}

        cur = conn.cursor()

        try:
            cur.execute(
                """
                INSERT INTO outbound_events (
                    job_id, lead_id, user_id, phone, provider_message_id, in_reply_to_message_id, status
                )
                VALUES (?, ?, ?, ?, ?, ?, 'reserved')
                """,
                (
                    payload.job_id,
                    payload.lead_id,
                    payload.user_id,
                    payload.phone,
                    payload.provider_message_id,
                    payload.in_reply_to_message_id,
                ),
            )
            outbound_event_id = int(cur.lastrowid)
        except sqlite3.IntegrityError as exc:
            if "UNIQUE" in str(exc).upper():
                conn.rollback()
                existing = cur.execute(
                    """
                    SELECT id, provider_message_id, in_reply_to_message_id, status, message_id
                      FROM outbound_events
                     WHERE job_id = ? AND in_reply_to_message_id = ?
                     LIMIT 1
                    """,
                    (payload.job_id, payload.in_reply_to_message_id),
                ).fetchone()

                if not existing:
                    raise HTTPException(
                        status_code=500,
                        detail="IntegrityError sem registro existente encontrado (inconsistência de idempotência)",
                    )

                if existing["status"] == "sent":
                    return {
                        "status": "already_sent",
                        "outbound_event_id": existing["id"],
                        "provider_message_id": existing["provider_message_id"],
                        "in_reply_to_message_id": existing["in_reply_to_message_id"],
                        "message_id": existing["message_id"],
                        "outbound_event_status": existing["status"],
                    }

                return {
                    "status": "reserved_exists",
                    "outbound_event_id": existing["id"],
                    "provider_message_id": existing["provider_message_id"],
                    "in_reply_to_message_id": existing["in_reply_to_message_id"],
                    "message_id": existing["message_id"],
                    "outbound_event_status": existing["status"],
                }
            raise

        # Create message and link
        cur.execute(
            """
            INSERT INTO messages (lead_id, channel, subject, body, model)
            VALUES (?, 'whatsapp', NULL, ?, 'outbound')
            """,
            (payload.lead_id, payload.body),
        )
        message_id = int(cur.lastrowid)

        cur.execute(
            """
            UPDATE outbound_events
               SET message_id = ?
             WHERE id = ?
            """,
            (message_id, outbound_event_id),
        )

        notes = {
            "job_id": payload.job_id,
            "provider_message_id": payload.provider_message_id,
            "in_reply_to_message_id": payload.in_reply_to_message_id,
        }
        cur.execute(
            """
            INSERT INTO prospection_logs (lead_id, channel, message_id, action, notes, user_id)
            VALUES (?, 'whatsapp', ?, 'outbound_reserved', ?, ?)
            """,
            (
                payload.lead_id,
                message_id,
                json.dumps(notes, ensure_ascii=False),
                payload.user_id,
            ),
        )

        conn.commit()

    return {
        "status": "reserved",
        "message_id": message_id,
        "outbound_event_id": outbound_event_id,
    }



@router.post("/whatsapp/outbound/{outbound_event_id}/mark-sent")
def mark_outbound_sent(
    outbound_event_id: int,
    payload: MarkOutboundSentRequest,
    _: str = Depends(_require_service_token),
):
    # Pré-leitura do user_id fora do lock exclusivo, para buscar AI Profile
    _ai_profile: Optional[Dict[str, Any]] = None
    with get_connection() as _pre_conn:
        _pre_row = _pre_conn.execute(
            "SELECT user_id FROM outbound_events WHERE id = ?",
            (outbound_event_id,),
        ).fetchone()
    if _pre_row:
        try:
            _ai_profile = fetch_core_ai_profile_resolve(int(_pre_row["user_id"])) or {}
        except Exception:
            pass

    followup_progress: Optional[Dict[str, Any]] = None
    with get_connection() as conn:
        cur = conn.cursor()
        cur.execute("BEGIN IMMEDIATE")
        row = cur.execute(
            "SELECT * FROM outbound_events WHERE id = ?",
            (outbound_event_id,),
        ).fetchone()
        if not row:
            conn.rollback()
            raise HTTPException(status_code=404, detail="Outbound event não encontrado")

        if row["status"] == "sent":
            conn.rollback()
            return {
                "status": "already_sent",
                "outbound_event_id": outbound_event_id,
                "provider_message_id": row["provider_message_id"],
            }

        cur.execute(
            """
            UPDATE outbound_events
               SET status = 'sent',
                   provider_message_id = COALESCE(?, provider_message_id)
             WHERE id = ?
            """,
            (payload.provider_message_id, outbound_event_id),
        )

        message_id = row["message_id"]
        existing_log = None
        if message_id:
            existing_log = cur.execute(
                """
                SELECT id FROM prospection_logs
                 WHERE lead_id = ? AND action = 'outbound_sent' AND message_id = ?
                 LIMIT 1
                """,
                (row["lead_id"], message_id),
            ).fetchone()

        if not existing_log:
            notes = {
                "job_id": row["job_id"],
                "provider_message_id": payload.provider_message_id,
                "in_reply_to_message_id": row["in_reply_to_message_id"],
                "provider": payload.provider,
            }
            cur.execute(
                """
                INSERT INTO prospection_logs (lead_id, channel, message_id, action, notes, user_id)
                VALUES (?, 'whatsapp', ?, 'outbound_sent', ?, ?)
                """,
                (
                    row["lead_id"],
                    message_id,
                    json.dumps(notes, ensure_ascii=False),
                    row["user_id"],
                ),
            )

        job_row = cur.execute(
            "SELECT id, type FROM jobs WHERE id = ?",
            (row["job_id"],),
        ).fetchone()
        job_type = normalize_job_type(job_row["type"]) if job_row else None
        if job_type == "whatsapp.followup.tick":
            followup_progress = progress_followup_after_auto_send(
                conn,
                lead_id=int(row["lead_id"]),
                user_id=int(row["user_id"]),
                source_job_id=int(row["job_id"]),
                ai_profile=_ai_profile,
            )
        else:
            # Cart recovery: detecta envio de link de pagamento pelo bot para agent_2
            if message_id:
                msg_row = cur.execute(
                    "SELECT body FROM messages WHERE id = ?",
                    (message_id,),
                ).fetchone()
                message_body = (msg_row["body"] if msg_row else "") or ""
                if "http" in message_body.lower():
                    lead_row = cur.execute(
                        "SELECT agent_type, followup_status FROM leads WHERE id = ?",
                        (row["lead_id"],),
                    ).fetchone()
                    if (
                        lead_row
                        and lead_row["agent_type"] == "agent_2"
                        and str(lead_row["followup_status"] or "").lower() != "active"
                    ):
                        start_cart_recovery_followup(
                            conn,
                            lead_id=int(row["lead_id"]),
                            user_id=int(row["user_id"]),
                        )

        conn.commit()

    # create_job() abre a própria conexão — só depois do commit acima, senão
    # a transação ainda aberta causa "database is locked" (mesmo padrão de
    # start_followup_for_inactivity() em followup_reconciler.py).
    if followup_progress and followup_progress.get("reason") == "progressed":
        create_job(
            job_type=TYPE_WHATSAPP_FOLLOWUP_PREGENERATE,
            payload={"lead_id": int(row["lead_id"]), "user_id": int(row["user_id"])},
            user_id=int(row["user_id"]),
        )

    return {
        "status": "sent",
        "outbound_event_id": outbound_event_id,
        "provider_message_id": payload.provider_message_id,
    }


@router.post("/whatsapp/outbound/{outbound_event_id}/attach-provider")
def attach_outbound_provider(
    outbound_event_id: int,
    payload: AttachProviderRequest,
    _: str = Depends(_require_service_token),
):
    if not payload.provider_message_id:
        raise HTTPException(status_code=400, detail="provider_message_id é obrigatório")

    with get_connection() as conn:
        cur = conn.cursor()
        cur.execute("BEGIN IMMEDIATE")
        row = cur.execute(
            "SELECT id, provider_message_id, status FROM outbound_events WHERE id = ?",
            (outbound_event_id,),
        ).fetchone()
        if not row:
            conn.rollback()
            raise HTTPException(status_code=404, detail="Outbound event não encontrado")

        existing = row["provider_message_id"]
        if existing:
            if existing != payload.provider_message_id:
                conn.rollback()
                raise HTTPException(
                    status_code=409,
                    detail="provider_message_id já definido com valor diferente",
                )
            conn.rollback()
            return {
                "status": "ok",
                "outbound_event_id": outbound_event_id,
                "provider_message_id": existing,
                "outbound_event_status": row["status"],
            }

        if row["status"] == "sent":
            if not existing:
                cur.execute(
                    """
                    UPDATE outbound_events
                       SET provider_message_id = ?
                     WHERE id = ?
                    """,
                    (payload.provider_message_id, outbound_event_id),
                )
                conn.commit()
                return {
                    "status": "ok",
                    "outbound_event_id": outbound_event_id,
                    "provider_message_id": payload.provider_message_id,
                    "outbound_event_status": row["status"],
                }
            conn.rollback()
            return {
                "status": "ok",
                "outbound_event_id": outbound_event_id,
                "provider_message_id": existing,
                "outbound_event_status": row["status"],
            }

        cur.execute(
            """
            UPDATE outbound_events
               SET provider_message_id = ?
             WHERE id = ?
            """,
            (payload.provider_message_id, outbound_event_id),
        )
        conn.commit()

    return {
        "status": "ok",
        "outbound_event_id": outbound_event_id,
        "provider_message_id": payload.provider_message_id,
        "outbound_event_status": row["status"],
    }
