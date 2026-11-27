"""Serviços de fila de jobs e agentes locais."""

from __future__ import annotations

import json
import logging
import re
import sqlite3
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Sequence, Tuple

from fastapi import HTTPException

from database import DB_PATH, get_connection
from services.lead_category_policy import (
    apply_closing_bot_disable_side_effect,
    apply_disqualified_bot_disable_side_effect,
    apply_prospect_refused_bot_disable_side_effect,
)
from services.opt_out import can_send_automatically
from services.qualification_guardrails import (
    QUALIFICATION_GATED_CATEGORIES,
    can_advance_score_gate,
)

logger = logging.getLogger(__name__)

JOB_STATUS_PENDING = "pending"
JOB_STATUS_IN_PROGRESS = "in_progress"
JOB_STATUS_COMPLETED = "completed"
JOB_STATUS_FAILED = "failed"

JOB_LEASE_SECONDS = 600  # 10 minutos
JOB_MAX_ATTEMPTS = 3
JOB_BACKOFF_SECONDS = {1: 60, 2: 180}

AGENT_STATUS_ONLINE = "online"
AGENT_STATUS_OFFLINE = "offline"

TYPE_WHATSAPP_SEND = "whatsapp.send.local"
TYPE_EMAIL_SEND_COLD = "email.send.cold"
TYPE_WHATSAPP_INBOUND = "whatsapp.inbound.n8n"
TYPE_WHATSAPP_FOLLOWUP_TICK = "whatsapp.followup.tick"
TYPE_WHATSAPP_FOLLOWUP_PREGENERATE = "whatsapp.followup.pregenerate"
TYPE_WHATSAPP_APPOINTMENT_REMINDER = "whatsapp.appointment.reminder"
TYPE_WHATSAPP_APPOINTMENT_BRIEFING = "whatsapp.appointment.briefing"
TYPE_WHATSAPP_PREAGENDAMENTO_CHECKIN = "whatsapp.preagendamento.checkin"
TYPE_MAPS_SEARCH = "maps.search.local"
TYPE_MAPS_ENRICH = "maps.enrich.local"
TYPE_SPY_MEDIA_PROCESS = "spy.media.process"
TYPE_KNOWLEDGE_INGEST = "knowledge.ingest.internal"
TYPE_SALES_FLOW_WEBHOOK = "sales_flow.webhook.dispatch"
TYPE_COLLAB_MONITOR_CLASSIFY = "collab_monitor.classify.local"
TYPE_COLLAB_MONITOR_MEDIA = "collab_monitor.media.process"

# Override por tipo de job: lembrete de reunião tenta mais vezes que o default
# global, com uma pausa de 15 min antes da penúltima tentativa — dá tempo de
# uma falha transitória da IA (rede, rate limit) se resolver antes de aceitar
# o template fixo como fallback definitivo.
APPOINTMENT_REMINDER_MAX_ATTEMPTS = 5
APPOINTMENT_REMINDER_BACKOFF_SECONDS = {1: 60, 2: 180, 3: 900, 4: 60}

_JOB_TYPE_MAX_ATTEMPTS: Dict[str, int] = {
    TYPE_WHATSAPP_APPOINTMENT_REMINDER: APPOINTMENT_REMINDER_MAX_ATTEMPTS,
}
_JOB_TYPE_BACKOFF_SECONDS: Dict[str, Dict[int, int]] = {
    TYPE_WHATSAPP_APPOINTMENT_REMINDER: APPOINTMENT_REMINDER_BACKOFF_SECONDS,
}


def max_attempts_for(job_type: Optional[str]) -> int:
    """Limite de tentativas para o tipo de job — default global se não houver override."""
    return _JOB_TYPE_MAX_ATTEMPTS.get(job_type, JOB_MAX_ATTEMPTS) if job_type else JOB_MAX_ATTEMPTS


def backoff_schedule_for(job_type: Optional[str]) -> Dict[int, int]:
    """Tabela {tentativas: segundos de espera} para o tipo de job — default global se não houver override."""
    return _JOB_TYPE_BACKOFF_SECONDS.get(job_type, JOB_BACKOFF_SECONDS) if job_type else JOB_BACKOFF_SECONDS


_TYPE_ALIASES: Dict[str, List[str]] = {
    TYPE_WHATSAPP_SEND: ["whatsapp_send"],
    TYPE_EMAIL_SEND_COLD: [],
    TYPE_WHATSAPP_INBOUND: [],
    TYPE_WHATSAPP_FOLLOWUP_TICK: [],
    TYPE_WHATSAPP_FOLLOWUP_PREGENERATE: [],
    TYPE_WHATSAPP_APPOINTMENT_REMINDER: [],
    TYPE_WHATSAPP_APPOINTMENT_BRIEFING: [],
    TYPE_WHATSAPP_PREAGENDAMENTO_CHECKIN: [],
    TYPE_MAPS_SEARCH: ["maps_search_fallback"],
    TYPE_MAPS_ENRICH: ["maps_enrich_fallback"],
    TYPE_SPY_MEDIA_PROCESS: [],
    TYPE_KNOWLEDGE_INGEST: [],
    TYPE_SALES_FLOW_WEBHOOK: [],
    TYPE_COLLAB_MONITOR_CLASSIFY: [],
    TYPE_COLLAB_MONITOR_MEDIA: [],
}

_VALID_JOB_STATUSES = {
    JOB_STATUS_PENDING,
    JOB_STATUS_IN_PROGRESS,
    JOB_STATUS_COMPLETED,
    JOB_STATUS_FAILED,
}

LEAD_CATEGORIES = [
    "to-prospect",
    "in-progress",
    "qualification",
    "apresentation",
    "pre-agendamento",
    "agendamento",
    "follow-up",
    "closing",
    "client-list",
    "prospect-refused",
    "disqualified",
    "nurture",
]

LEAD_CATEGORIES_SET = set(LEAD_CATEGORIES)

_STRONG_SIGNAL_KEYWORDS = (
    "quero",
    "comprar",
    "agendar",
    "reunião",
    "preço",
    "contratar",
    "fechar",
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _json_dumps(data: Any) -> str:
    return json.dumps(data, ensure_ascii=False)


def _json_loads(data: Optional[str]) -> Any:
    if not data:
        return None
    try:
        return json.loads(data)
    except json.JSONDecodeError:
        return None


def _capabilities_to_text(capabilities: Optional[Sequence[str]]) -> Optional[str]:
    if not capabilities:
        return None
    return _json_dumps(list(capabilities))


def _compute_backoff_seconds(attempts: int) -> int:
    return JOB_BACKOFF_SECONDS.get(attempts, 0)


def _sanitize_agent(row: sqlite3.Row | Dict[str, Any]) -> Dict[str, Any]:
    data = dict(row)
    data.pop("token", None)
    data["capabilities"] = _json_loads(data.get("capabilities"))

    for key in ("last_seen", "last_seen_at", "revoked_at", "created_at", "updated_at"):
        if data.get(key):
            data[key] = str(data[key]).replace(" ", "T")

    data["revoked"] = data.get("revoked_at") is not None
    return data


def _get_agent_by_credentials(agent_id: str, token: str) -> Tuple[Dict[str, Any], sqlite3.Connection]:
    conn = get_connection()
    cur = conn.cursor()
    row = cur.execute("SELECT * FROM agents WHERE id=?", (agent_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=401, detail="Agent not registered")
    if not row["token"] or row["token"] != token:
        conn.close()
        raise HTTPException(status_code=401, detail="Invalid agent token")
    if row["revoked_at"] or row["status"] == "disabled":
        conn.close()
        raise HTTPException(status_code=403, detail="Agent revoked")
    data = dict(row)
    if data.get("user_id") is None:
        conn.close()
        raise HTTPException(status_code=403, detail="Agent has no owner assigned")
    return data, conn


def _update_agent_touch(agent_id: str, *, user_id: Optional[int] = None) -> None:
    with get_connection() as conn:
        params: List[Any] = [AGENT_STATUS_ONLINE, agent_id]
        where_clause = "WHERE id=?"
        if user_id is not None:
            where_clause += " AND user_id = ?"
            params.append(user_id)

        conn.execute(
            f"""
            UPDATE agents
               SET last_seen=CURRENT_TIMESTAMP,
                   last_seen_at=CURRENT_TIMESTAMP,
                   status=?,
                   updated_at=CURRENT_TIMESTAMP
             {where_clause}
            """,
            params,
        )
        conn.commit()


def normalize_job_type(job_type: str) -> str:
    """Converte aliases legados para o tipo canônico <canal>.<ação>.<executor>."""
    if not job_type:
        return job_type
    cleaned = job_type.strip()
    for canonical, aliases in _TYPE_ALIASES.items():
        if cleaned == canonical or cleaned in aliases:
            return canonical
    return cleaned


def _extract_channel(job_type: str) -> str:
    canonical = normalize_job_type(job_type or "")
    if not canonical:
        return ""
    return canonical.split(".")[0]


def _type_variants_for_query(types: Sequence[str]) -> List[str]:
    """Expande uma lista de tipos para incluir aliases legados (para filtros SQL)."""
    variants: List[str] = []
    seen = set()
    for raw in types:
        canonical = normalize_job_type(raw)
        for t in [canonical, *(_TYPE_ALIASES.get(canonical, []))]:
            if t and t not in seen:
                seen.add(t)
                variants.append(t)
    return variants


def _variants_for_canonical(canonical: str) -> List[str]:
    return _type_variants_for_query([canonical])


def expand_type_variants(job_type: str) -> List[str]:
    """Retorna o tipo normalizado + aliases para consultas SQL (uso em rate limits)."""

    canonical = normalize_job_type(job_type)
    return _variants_for_canonical(canonical)


# ---------------------------------------------------------------------------
# Agent management
# ---------------------------------------------------------------------------

def register_agent(
    *,
    agent_id: str,
    name: Optional[str],
    token: str,
    capabilities: Optional[Sequence[str]] = None,
    version: Optional[str] = None,
) -> Dict[str, Any]:
    if not agent_id or not token:
        raise HTTPException(status_code=400, detail="agent_id e token são obrigatórios")

    caps_txt = _capabilities_to_text(capabilities)

    _, conn = _get_agent_by_credentials(agent_id, token)
    try:
        cur = conn.cursor()
        cur.execute(
            """
            UPDATE agents
               SET name=COALESCE(?, name),
                   capabilities=?,
                   version=?,
                   status=?,
                   last_seen=CURRENT_TIMESTAMP,
                   last_seen_at=CURRENT_TIMESTAMP,
                   updated_at=CURRENT_TIMESTAMP
             WHERE id=? AND token=?
            """,
            (name, caps_txt, version, AGENT_STATUS_ONLINE, agent_id, token),
        )
        conn.commit()
        row = cur.execute("SELECT * FROM agents WHERE id=?", (agent_id,)).fetchone()
    finally:
        conn.close()

    return _sanitize_agent(row)


def provision_agent(*, user_id: int, name: Optional[str] = None) -> Dict[str, Any]:
    import secrets
    from uuid import uuid4

    agent_id = uuid4().hex
    agent_token = secrets.token_urlsafe(32)
    with get_connection() as conn:
        cur = conn.cursor()
        cur.execute(
            """
            INSERT INTO agents (id, user_id, name, token, capabilities, version, status, last_seen, last_seen_at, revoked_at)
            VALUES (?, ?, ?, ?, NULL, NULL, ?, NULL, NULL, NULL)
            """,
            (agent_id, user_id, name, agent_token, AGENT_STATUS_OFFLINE),
        )
        conn.commit()

    return {
        "agent_id": agent_id,
        "agent_token": agent_token,
        "name": name,
        "user_id": user_id,
        "status": AGENT_STATUS_OFFLINE,
    }


def list_agents(max_age_seconds: int = 120, *, user_id: Optional[int] = None) -> List[Dict[str, Any]]:
    threshold_dt = datetime.utcnow() - timedelta(seconds=max_age_seconds)
    agents: List[Dict[str, Any]] = []
    with get_connection() as conn:
        cur = conn.cursor()
        params: List[Any] = []
        where_clause = ""
        if user_id is not None:
            where_clause = "WHERE user_id = ?"
            params.append(user_id)
        for row in cur.execute(
            f"SELECT * FROM agents {where_clause} ORDER BY name ASC, id ASC",
            params,
        ):
            data = _sanitize_agent(row)
            last_seen = data.get("last_seen_at") or data.get("last_seen")
            if last_seen:
                try:
                    last_seen_dt = datetime.fromisoformat(str(last_seen))
                except ValueError:
                    last_seen_dt = None
                data["online"] = last_seen_dt is not None and last_seen_dt >= threshold_dt
            else:
                data["online"] = False
            if data.get("revoked_at"):
                data["status"] = "disabled"
            agents.append(data)
    return agents


def revoke_agent(*, agent_id: str, user_id: int) -> Dict[str, Any]:
    with get_connection() as conn:
        cur = conn.cursor()
        row = cur.execute(
            "SELECT * FROM agents WHERE id=? AND user_id=?",
            (agent_id, user_id),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Agente não encontrado")

        cur.execute(
            """
            UPDATE agents
               SET revoked_at=CURRENT_TIMESTAMP,
                   status='disabled',
                   updated_at=CURRENT_TIMESTAMP
             WHERE id=? AND user_id=?
            """,
            (agent_id, user_id),
        )
        conn.commit()
        refreshed = cur.execute(
            "SELECT * FROM agents WHERE id=? AND user_id=?",
            (agent_id, user_id),
        ).fetchone()
    return _sanitize_agent(refreshed)


def reprovision_agent(*, agent_id: str, user_id: int) -> Dict[str, Any]:
    import secrets

    new_token = secrets.token_urlsafe(32)
    with get_connection() as conn:
        cur = conn.cursor()
        row = cur.execute(
            "SELECT * FROM agents WHERE id=? AND user_id=?",
            (agent_id, user_id),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Agente não encontrado")

        cur.execute(
            """
            UPDATE agents
               SET token=?,
                   revoked_at=NULL,
                   status='offline',
                   updated_at=CURRENT_TIMESTAMP
             WHERE id=? AND user_id=?
            """,
            (new_token, agent_id, user_id),
        )
        conn.commit()
        refreshed = cur.execute(
            "SELECT * FROM agents WHERE id=? AND user_id=?",
            (agent_id, user_id),
        ).fetchone()

    agent_data = _sanitize_agent(refreshed)
    agent_data["agent_token"] = new_token
    return agent_data


# ---------------------------------------------------------------------------
# Job helpers
# ---------------------------------------------------------------------------

def _insert_job(
    cur,
    *,
    job_type: str,
    payload: Dict[str, Any],
    priority: int = 0,
    scheduled_at: Optional[datetime] = None,
    user_id: Optional[int] = None,
):
    scheduled_value = scheduled_at.isoformat() if scheduled_at else None
    payload_txt = _json_dumps(payload)

    cur.execute(
        """
        INSERT INTO jobs (type, payload, priority, scheduled_at, status, result, error, assigned_agent_id, attempts, created_at, updated_at, user_id)
        VALUES (?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP), 'pending', NULL, NULL, NULL, 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, ?)
        """,
        (job_type, payload_txt, priority, scheduled_value, user_id),
    )
    job_id = cur.lastrowid
    row = cur.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
    job = dict(row)
    job["payload"] = payload
    job["result"] = _json_loads(job.get("result"))
    logger.info(
        "create_job id=%s type=%s lead_id=%s message_id=%s",
        job_id,
        job_type,
        payload.get("lead_id"),
        payload.get("message_id"),
    )
    return job


def _unlock_expired_jobs(
    cur: sqlite3.Cursor,
    *,
    user_id: Optional[int],
    lease_seconds: int = JOB_LEASE_SECONDS,
) -> Dict[str, int]:
    """Libera jobs in_progress que excederam o TTL.

    - Jobs com attempts >= JOB_MAX_ATTEMPTS são marcados como failed definitivo.
    - Demais jobs voltam para pending com assigned_agent_id e started_at limpos.
    """

    threshold_delta = f"-{lease_seconds} seconds"
    params: List[Any] = []
    user_clause = ""
    if user_id is not None:
        user_clause = " AND user_id = ?"
        params.append(user_id)

    failed_params = [
        JOB_STATUS_FAILED,
        JOB_STATUS_IN_PROGRESS,
        threshold_delta,
        JOB_MAX_ATTEMPTS,
        *params,
    ]
    failed_sql = f"""
        UPDATE jobs
           SET status=?,
               completed_at=CURRENT_TIMESTAMP,
               updated_at=CURRENT_TIMESTAMP
         WHERE status=?
           AND started_at IS NOT NULL
           AND started_at < datetime('now', ?)
           AND attempts >= ?
           {user_clause}
    """
    failed_rowcount = cur.execute(failed_sql, failed_params).rowcount

    pending_params = [
        JOB_STATUS_PENDING,
        JOB_STATUS_IN_PROGRESS,
        threshold_delta,
        JOB_MAX_ATTEMPTS,
        *params,
    ]
    pending_sql = f"""
        UPDATE jobs
           SET status=?,
               assigned_agent_id=NULL,
               started_at=NULL,
               scheduled_at=CURRENT_TIMESTAMP,
               updated_at=CURRENT_TIMESTAMP
         WHERE status=?
           AND started_at IS NOT NULL
           AND started_at < datetime('now', ?)
           AND attempts < ?
           {user_clause}
    """
    pending_rowcount = cur.execute(pending_sql, pending_params).rowcount

    if failed_rowcount or pending_rowcount:
        logger.info(
            "jobs.unlock_expired lease=%ss user_id=%s failed=%s requeued=%s",
            lease_seconds,
            user_id,
            failed_rowcount,
            pending_rowcount,
        )

    return {"failed": failed_rowcount, "requeued": pending_rowcount}


def get_job(job_id: int, *, user_id: Optional[int] = None) -> Optional[Dict[str, Any]]:
    with get_connection() as conn:
        cur = conn.cursor()
        params: List[Any] = [job_id]
        where_clause = "WHERE id=?"
        if user_id is not None:
            where_clause += " AND user_id = ?"
            params.append(user_id)
        row = cur.execute(f"SELECT * FROM jobs {where_clause}", params).fetchone()
        if not row:
            return None

    job = dict(row)
    job["payload"] = _json_loads(job.get("payload"))
    job["result"] = _json_loads(job.get("result"))
    return job


def create_job(
    *,
    job_type: str,
    payload: Dict[str, Any],
    priority: int = 0,
    scheduled_at: Optional[datetime] = None,
    user_id: Optional[int] = None,
) -> Dict[str, Any]:
    agent_local_job_types = {TYPE_MAPS_SEARCH, TYPE_MAPS_ENRICH}
    normalized_type = normalize_job_type(job_type)
    if normalized_type in agent_local_job_types and user_id is None:
        raise HTTPException(status_code=400, detail="user_id é obrigatório para jobs do agente local")

    with get_connection() as conn:
        cur = conn.cursor()
        job = _insert_job(
            cur,
            job_type=normalized_type,
            payload=payload,
            priority=priority,
            scheduled_at=scheduled_at,
            user_id=user_id,
        )
        conn.commit()
    return job


def cancel_pending_appointment_jobs(conn: sqlite3.Connection, appointment_id: int) -> int:
    """Cancela jobs pendentes de lembrete/briefing que referenciam este appointment.

    payload é JSON em TEXT (sem coluna própria de appointment_id) — filtra em Python
    em vez de depender da extensão JSON1 do SQLite. Compartilhado por routes/appointments.py
    e routes/leads.py — os dois pontos de entrada para cancelar/editar um compromisso.

    Não existe status 'cancelled' no CHECK constraint da tabela jobs (apenas pending/
    in_progress/completed/failed) — usa 'completed' com result.skipped=true em vez de
    introduzir um valor fora do enum (o worker nunca repesca jobs completed).
    """
    cur = conn.cursor()
    cur.execute(
        "SELECT id, payload FROM jobs WHERE status = 'pending' AND type IN (?, ?)",
        (TYPE_WHATSAPP_APPOINTMENT_REMINDER, TYPE_WHATSAPP_APPOINTMENT_BRIEFING),
    )
    cancelled = 0
    skip_result = json.dumps({"skipped": True, "reason": "appointment_cancelled_or_rescheduled"})
    for row in cur.fetchall():
        try:
            job_payload = json.loads(row["payload"] or "{}")
        except (TypeError, ValueError):
            continue
        if job_payload.get("appointment_id") != appointment_id:
            continue
        cur.execute(
            "UPDATE jobs SET status = 'completed', result = ?, updated_at = CURRENT_TIMESTAMP"
            " WHERE id = ? AND status = 'pending'",
            (skip_result, row["id"]),
        )
        cancelled += 1
    return cancelled


# Tipos que acabam numa mensagem automática para o contacto
_AUTOMATIC_CONTACT_JOB_TYPES = {
    TYPE_WHATSAPP_SEND,
    TYPE_WHATSAPP_INBOUND,
    TYPE_WHATSAPP_FOLLOWUP_TICK,
    TYPE_WHATSAPP_FOLLOWUP_PREGENERATE,
    TYPE_WHATSAPP_APPOINTMENT_REMINDER,
    TYPE_WHATSAPP_PREAGENDAMENTO_CHECKIN,
    # Pós-compra (routes/webhooks.py)
    "whatsapp.onboarding",
    "whatsapp.upsell",
    "whatsapp.nps",
}

# `payload.source` do que o dono manda à mão: /followup/send-now e /jobs/manual-whatsapp
_OWNER_SEND_SOURCES = {"followup_send_now", "manual"}

_OPT_OUT_SKIP_RESULT = json.dumps({"skipped": True, "reason": "opt_out"})


def is_owner_or_operator_send(payload: Optional[Dict[str, Any]]) -> bool:
    """O que passa mesmo com opt-out: o dossiê para o operador e os envios manuais do dono."""
    payload = payload or {}
    return bool(payload.get("briefing")) or payload.get("source") in _OWNER_SEND_SOURCES


def is_automatic_contact_job(job_type: str, payload: Optional[Dict[str, Any]]) -> bool:
    """True se a tarefa envia uma mensagem automática ao contacto."""
    if normalize_job_type(job_type) not in _AUTOMATIC_CONTACT_JOB_TYPES:
        return False
    return not is_owner_or_operator_send(payload)


def _close_as_opted_out(conn: sqlite3.Connection, job_id: int) -> int:
    return conn.execute(
        "UPDATE jobs SET status = ?, result = ?, completed_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP"
        " WHERE id = ? AND status = ?",
        (JOB_STATUS_COMPLETED, _OPT_OUT_SKIP_RESULT, job_id, JOB_STATUS_PENDING),
    ).rowcount


def skip_opted_out_jobs(conn: sqlite3.Connection, *, user_id: Optional[int] = None) -> int:
    """Fecha como ignoradas as tarefas automáticas na hora de sair cujo destino pediu para parar.

    Chamada pelas duas entregas de tarefas antes de escolher a próxima (não faz commit).
    As agendadas para mais tarde ficam: o dono pode revogar o pedido antes da hora delas.
    """
    owners = {
        int(row[0])
        for row in conn.execute("SELECT DISTINCT user_id FROM contact_opt_outs WHERE revoked_at IS NULL")
    }
    if user_id is not None:
        owners &= {int(user_id)}
    if not owners:
        return 0
    placeholders = ",".join(["?"] * len(owners))
    rows = conn.execute(
        f"""
        SELECT id, type, payload, user_id FROM jobs
         WHERE status = ?
           AND user_id IN ({placeholders})
           AND COALESCE(datetime(scheduled_at), CURRENT_TIMESTAMP) <= CURRENT_TIMESTAMP
        """,
        (JOB_STATUS_PENDING, *owners),
    ).fetchall()
    skipped = 0
    for row in rows:
        payload = _json_loads(row["payload"])
        if not isinstance(payload, dict) or not is_automatic_contact_job(row["type"], payload):
            continue
        if can_send_automatically(conn, row["user_id"], payload.get("phone"), lead_id=payload.get("lead_id")):
            continue
        if _close_as_opted_out(conn, row["id"]):
            skipped += 1
            logger.info("jobs.skip_opted_out job_id=%s type=%s user_id=%s", row["id"], row["type"], row["user_id"])
    return skipped


def cancel_pending_automatic_jobs(conn: sqlite3.Connection, *, user_id: int, lead_id: int) -> int:
    """Fecha como ignoradas as tarefas automáticas pendentes de um contacto (não faz commit)."""
    rows = conn.execute(
        "SELECT id, type, payload FROM jobs WHERE user_id = ? AND status = ?",
        (user_id, JOB_STATUS_PENDING),
    ).fetchall()
    cancelled = 0
    for row in rows:
        try:
            payload = json.loads(row["payload"] or "{}")
        except (TypeError, ValueError):
            continue
        if payload.get("lead_id") != lead_id or not is_automatic_contact_job(row["type"], payload):
            continue
        cancelled += _close_as_opted_out(conn, row["id"])
    return cancelled


_REMINDER_DEFAULTS_BY_TEMPLATE: Dict[str, List[int]] = {
    "hybrid_scheduler": [-1440, -120],  # Agent 3: -24h, -2h
}
_REMINDER_DEFAULTS_FALLBACK: List[int] = [-1440, -60]  # Agent 1 default: -24h, -1h


def schedule_appointment_reminder_jobs(
    *,
    lead_id: int,
    user_id: int,
    appointment_id: int,
    appointment_title: str,
    appointment_start_at: datetime,
) -> None:
    """Agenda os jobs de lembrete (whatsapp.appointment.reminder) para um compromisso.

    Compartilhado por routes/appointments.py e routes/leads.py — os dois pontos de
    entrada para criar/editar um compromisso.
    """
    from datetime import timezone as _tz
    from core_client import fetch_core_ai_profile_resolve

    try:
        ai_profile = fetch_core_ai_profile_resolve(user_id)
    except Exception:
        ai_profile = None

    template_key = (ai_profile or {}).get("template_key") or ""
    offsets = (ai_profile or {}).get("appointment_reminder_offsets")
    if not offsets:
        offsets = _REMINDER_DEFAULTS_BY_TEMPLATE.get(template_key, _REMINDER_DEFAULTS_FALLBACK)

    now_utc = datetime.now(_tz.utc)
    # reminder_kind: "final" identifica o offset mais próximo do compromisso (ex.: -2h),
    # os demais são "early" (ex.: -24h) — usado para diferenciar o tom do lembrete
    # (aviso leve vs. pedido de confirmação mais direto), sem assumir exatamente 2 offsets.
    min_abs_offset = min(abs(o) for o in offsets)
    for offset_minutes in offsets:
        send_at = appointment_start_at + timedelta(minutes=offset_minutes)
        if send_at.tzinfo is None:
            send_at = send_at.replace(tzinfo=_tz.utc)
        if send_at <= now_utc:
            continue
        reminder_kind = "final" if abs(offset_minutes) == min_abs_offset else "early"
        try:
            create_job(
                job_type=TYPE_WHATSAPP_APPOINTMENT_REMINDER,
                payload={
                    "lead_id": lead_id,
                    "user_id": user_id,
                    "appointment_id": appointment_id,
                    "appointment_title": appointment_title,
                    "appointment_start_at": appointment_start_at.isoformat(),
                    "reminder_kind": reminder_kind,
                    "message_text": "appointment_reminder_trigger",
                },
                scheduled_at=send_at,
                user_id=user_id,
            )
            logger.info(
                "reminder_job_scheduled lead_id=%s appointment_id=%s send_at=%s",
                lead_id,
                appointment_id,
                send_at.isoformat(),
            )
        except Exception as exc:
            logger.warning(
                "reminder_job_schedule_failed lead_id=%s appointment_id=%s error=%s",
                lead_id,
                appointment_id,
                exc,
            )


def fetch_next_job(
    *,
    agent_id: str,
    token: str,
    accepted_types: Optional[Sequence[str]] = None,
) -> Optional[Dict[str, Any]]:
    agent, conn = _get_agent_by_credentials(agent_id, token)
    user_id = agent.get("user_id")
    conn.close()
    # Escopa jobs ao dono do agente; impede que um agente visualize jobs de outro usuário.
    params: List[Any] = [user_id]
    type_filter = ""
    if accepted_types:
        expanded_types = _type_variants_for_query(accepted_types)
        if not expanded_types:
            return None
        placeholders = ",".join(["?"] * len(expanded_types))
        type_filter = f"AND type IN ({placeholders})"
        params.extend(expanded_types)

    with get_connection() as conn:
        cur = conn.cursor()
        cur.execute("BEGIN IMMEDIATE")
        _unlock_expired_jobs(cur, user_id=user_id)
        skip_opted_out_jobs(conn, user_id=user_id)
        blocked_channels: set[str] = set()
        for locked in cur.execute(
            "SELECT type FROM jobs WHERE user_id=? AND status=?",
            (user_id, JOB_STATUS_IN_PROGRESS),
        ):
            ch = _extract_channel(locked["type"])
            if ch:
                blocked_channels.add(ch)

        candidates = cur.execute(
            f"""
            SELECT * FROM jobs
             WHERE status=?
               AND user_id = ?
               {type_filter}
               AND COALESCE(scheduled_at, CURRENT_TIMESTAMP) <= CURRENT_TIMESTAMP
               AND attempts < ?
             ORDER BY priority DESC, scheduled_at ASC, created_at ASC, id ASC
             LIMIT ?
            """,
            [JOB_STATUS_PENDING, *params, JOB_MAX_ATTEMPTS, 25],
        ).fetchall()
        selected = None
        for candidate in candidates:
            ch = _extract_channel(candidate["type"])
            if ch and ch in blocked_channels:
                logger.debug(
                    "jobs.fetch_next_job skip job_id=%s channel=%s blocked_for_user=%s",
                    candidate["id"],
                    ch,
                    user_id,
                )
                continue
            selected = candidate
            break

        if not selected:
            conn.commit()
            return None

        job_id = selected["id"]
        updated = cur.execute(
            """
            UPDATE jobs
               SET status=?,
                   assigned_agent_id=?,
                   attempts = attempts + 1,
                   started_at=CURRENT_TIMESTAMP,
                   updated_at=CURRENT_TIMESTAMP
             WHERE id=? AND status=?
            """,
            (JOB_STATUS_IN_PROGRESS, agent_id, job_id, JOB_STATUS_PENDING),
        )
        if updated.rowcount == 0:
            conn.rollback()
            return None
        refreshed = cur.execute("SELECT * FROM jobs WHERE id=?", (job_id,)).fetchone()
        conn.commit()

    _update_agent_touch(agent_id, user_id=user_id)
    logger.info(
        "jobs.fetch_next_job db=%s agent_id=%s job_id=%s status=%s rowcount=%s",
        DB_PATH,
        agent_id,
        job_id,
        JOB_STATUS_IN_PROGRESS,
        updated.rowcount,
    )

    job_row = refreshed or selected
    job = dict(job_row)
    job["type"] = normalize_job_type(job.get("type") or "")
    job["payload"] = _json_loads(job.get("payload"))
    job["result"] = _json_loads(job.get("result"))
    return job


def report_job(
    *,
    agent_id: str,
    token: str,
    job_id: int,
    status: str,
    result: Optional[Dict[str, Any]] = None,
    error: Optional[str] = None,
) -> Dict[str, Any]:
    if status not in {JOB_STATUS_COMPLETED, JOB_STATUS_FAILED}:
        raise HTTPException(status_code=400, detail="Status inválido; use completed ou failed")

    agent, conn = _get_agent_by_credentials(agent_id, token)
    user_id = agent.get("user_id")
    conn.close()

    with get_connection() as conn:
        cur = conn.cursor()
        cur.execute("BEGIN IMMEDIATE")
        params: List[Any] = [job_id]
        where_clause = "WHERE id=?"
        if user_id is not None:
            where_clause += " AND user_id = ?"
            params.append(user_id)
        row = cur.execute(f"SELECT * FROM jobs {where_clause}", params).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Job não encontrado")
        if row["status"] != JOB_STATUS_IN_PROGRESS:
            conn.rollback()
            raise HTTPException(status_code=409, detail="Job não está mais em andamento (possível requeue ou timeout)")
        if row["assigned_agent_id"] and row["assigned_agent_id"] != agent_id:
            conn.rollback()
            raise HTTPException(status_code=409, detail="Job atribuído a outro agente")

        result_txt = _json_dumps(result) if result is not None else None
        error_txt = str(error) if error else None
        attempts = int(row["attempts"] or 0)
        update_where = "id=? AND status=? AND assigned_agent_id=?"
        update_params: List[Any] = [job_id, JOB_STATUS_IN_PROGRESS, agent_id]
        if user_id is not None:
            update_where += " AND user_id=?"
            update_params.append(user_id)

        updated = None
        if status == JOB_STATUS_FAILED and attempts < JOB_MAX_ATTEMPTS:
            backoff_seconds = _compute_backoff_seconds(attempts)
            schedule_expr = "CURRENT_TIMESTAMP"
            schedule_params: List[Any] = []
            if backoff_seconds > 0:
                schedule_expr = "datetime('now', ?)"
                schedule_params.append(f"+{backoff_seconds} seconds")
            updated = cur.execute(
                f"""
                UPDATE jobs
                   SET status=?,
                       result=?,
                       error=?,
                       assigned_agent_id=NULL,
                       started_at=NULL,
                       scheduled_at={schedule_expr},
                       completed_at=NULL,
                       updated_at=CURRENT_TIMESTAMP
                 WHERE {update_where}
                """,
                [
                    JOB_STATUS_PENDING,
                    result_txt,
                    error_txt,
                    *schedule_params,
                    *update_params,
                ],
            )
        else:
            completed_at_expr = "CURRENT_TIMESTAMP"
            updated = cur.execute(
                f"""
                UPDATE jobs
                   SET status=?,
                       result=?,
                       error=?,
                       completed_at={completed_at_expr},
                       updated_at=CURRENT_TIMESTAMP
                 WHERE {update_where}
                """,
                [status, result_txt, error_txt, *update_params],
            )
        if updated.rowcount == 0:
            conn.rollback()
            raise HTTPException(status_code=409, detail="Job não atualizado (possível corrida ou ownership)")

        job_type = normalize_job_type(row["type"])
        payload = _json_loads(row["payload"])
        if job_type == TYPE_WHATSAPP_SEND:
            _handle_whatsapp_report(conn, payload, status, result, error_txt, user_id=user_id)

        conn.commit()

    _update_agent_touch(agent_id, user_id=user_id)
    refreshed = get_job(job_id, user_id=user_id)
    logger.info(
        "jobs.report_job db=%s agent_id=%s job_id=%s status_prev=%s status_new=%s rowcount=%s",
        DB_PATH,
        agent_id,
        job_id,
        row["status"],
        status,
        updated.rowcount,
    )
    if not refreshed:
        raise HTTPException(status_code=404, detail="Job não encontrado após atualização")
    refreshed["type"] = normalize_job_type(refreshed.get("type") or "")
    return {"ok": True, "status": status, "job": refreshed}


# ---------------------------------------------------------------------------
# WhatsApp helpers
# ---------------------------------------------------------------------------

def _sanitize_phone(phone: Optional[str]) -> str:
    return re.sub(r"\D+", "", phone or "")


def _log_prospection(
    conn,
    *,
    lead_id: int,
    action: str,
    channel: str = "whatsapp",
    message_id: Optional[int] = None,
    notes: Optional[str] = None,
    user_id: Optional[int] = None,
    email: Optional[str] = None,
) -> None:
    conn.execute(
        """
        INSERT INTO prospection_logs (lead_id, channel, message_id, action, notes, user_id, email)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (lead_id, channel, message_id, action, notes, user_id, email),
    )


def _normalize_category(value: Optional[str]) -> Optional[str]:
    if value is None:
        return None
    normalized = str(value).strip().lower()
    return normalized or None


def extract_suggested_category(result: Any) -> Tuple[Optional[str], Optional[str]]:
    if not isinstance(result, dict):
        return None, None
    suggested = result.get("suggested_category")
    reason = result.get("category_reason")
    if suggested is None:
        decision = result.get("decision")
        if isinstance(decision, dict):
            suggested = decision.get("suggested_category")
            reason = reason or decision.get("category_reason")
    return suggested, reason


def extract_outcome_payload(result: Any) -> Tuple[Optional[str], Optional[str], Optional[str], Optional[int]]:
    if not isinstance(result, dict):
        return None, None, None, None
    outcome = result.get("outcome")
    highlight = result.get("kanban_highlight")
    source_job_id = result.get("source_job_id")
    reason = result.get("reason")
    decision = result.get("decision")
    if isinstance(decision, dict):
        reason = reason or decision.get("reason")
    return outcome, highlight, reason, source_job_id


def _check_inbound_signal(message_text: Optional[str]) -> Tuple[bool, bool]:
    normalized = (message_text or "").strip()
    if not normalized:
        return False, False
    lowered = normalized.lower()
    keyword_hit = any(keyword in lowered for keyword in _STRONG_SIGNAL_KEYWORDS)
    return True, keyword_hit


def apply_suggested_category(
    conn: sqlite3.Connection,
    *,
    lead_id: int,
    user_id: Optional[int],
    suggested_category: Optional[str],
    reason: Optional[str],
    inbound_message_text: Optional[str],
    decision_trace: Optional[Dict[str, Any]] = None,
    outcome: Optional[str] = None,
    source: str = "ai",
) -> bool:
    normalized = _normalize_category(suggested_category)
    if not normalized:
        logger.info("lead_category_skip lead_id=%s reason=missing_suggested", lead_id)
        return False
    if normalized not in LEAD_CATEGORIES_SET:
        logger.info(
            "lead_category_skip lead_id=%s reason=invalid_category suggested=%s",
            lead_id,
            normalized,
        )
        return False

    has_signal, keyword_hit = _check_inbound_signal(inbound_message_text)
    if not has_signal:
        logger.info(
            "lead_category_skip lead_id=%s reason=no_signal suggested=%s",
            lead_id,
            normalized,
        )
        return False

    cur = conn.cursor()
    params: List[Any] = [lead_id]
    where_clause = "WHERE id=?"
    if user_id is not None:
        where_clause += " AND user_id = ?"
        params.append(user_id)
    row = cur.execute(f"SELECT category, user_id FROM leads {where_clause}", params).fetchone()
    if not row:
        logger.info("lead_category_skip lead_id=%s reason=lead_not_found", lead_id)
        return False
    current_category = (row["category"] or "").strip().lower()
    if current_category == normalized:
        logger.info(
            "lead_category_skip lead_id=%s reason=already_set category=%s",
            lead_id,
            normalized,
        )
        return False

    if current_category == "qualification" and normalized in QUALIFICATION_GATED_CATEGORIES:
        can_advance, missing = can_advance_score_gate(conn, lead_id, user_id) if user_id is not None else (True, [])
        if not can_advance:
            logger.info(
                "lead_category_blocked_incomplete_qualification lead_id=%s missing=%s suggested=%s origin=automatic",
                lead_id,
                missing,
                normalized,
            )
            return False
    update_params: List[Any] = [normalized, lead_id]
    update_clause = "WHERE id=?"
    if user_id is not None:
        update_clause += " AND user_id = ?"
        update_params.append(user_id)
    cur.execute(
        f"""
        UPDATE leads
           SET category=?,
               lastMovement=CURRENT_TIMESTAMP
         {update_clause}
        """,
        update_params,
    )

    notes_reason = (reason or "").strip()
    notes = f"{source}:{current_category}->{normalized}|{notes_reason}"
    _log_prospection(
        conn,
        lead_id=lead_id,
        channel="whatsapp",
        message_id=None,
        action="moved_stage",
        notes=notes,
        user_id=user_id,
    )
    apply_closing_bot_disable_side_effect(
        conn,
        lead_id=lead_id,
        user_id=user_id,
        old_category=current_category,
        new_category=normalized,
        agent_mode_normalized=(decision_trace or {}).get("agent_mode_normalized"),
        presentation_variant=(decision_trace or {}).get("presentation_variant"),
        meeting_scheduled=(decision_trace or {}).get("meeting_scheduled"),
        outcome=outcome,
    )
    apply_disqualified_bot_disable_side_effect(
        conn,
        lead_id=lead_id,
        user_id=user_id,
        old_category=current_category,
        new_category=normalized,
    )
    apply_prospect_refused_bot_disable_side_effect(
        conn,
        lead_id=lead_id,
        user_id=user_id,
        old_category=current_category,
        new_category=normalized,
    )
    logger.info(
        "lead_category_updated lead_id=%s user_id=%s from=%s to=%s keyword=%s",
        lead_id,
        user_id,
        current_category,
        normalized,
        keyword_hit,
    )
    return True


def apply_outcome_highlight(
    conn: sqlite3.Connection,
    *,
    lead_id: int,
    user_id: Optional[int],
    outcome: Optional[str],
    highlight: Optional[str],
    reason: Optional[str],
    source_job_id: Optional[int],
) -> bool:
    if not outcome and not highlight:
        return False

    conn.execute(
        """
        INSERT INTO lead_outcomes (lead_id, user_id, outcome, highlight, reason, source_job_id)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (lead_id, user_id, outcome, highlight, reason, source_job_id),
    )

    if highlight:
        params: List[Any] = [highlight, lead_id]
        where_clause = "WHERE id=?"
        if user_id is not None:
            where_clause += " AND user_id = ?"
            params.append(user_id)
        conn.execute(
            f"""
            UPDATE leads
               SET kanban_highlight=?,
                   kanban_highlight_at=CURRENT_TIMESTAMP
             {where_clause}
            """,
            params,
        )

    return True


def _handle_whatsapp_report(conn, payload, status, result, error_txt, *, user_id: Optional[int] = None):
    lead_id = (payload or {}).get("lead_id")
    message_id = (payload or {}).get("message_id")
    if not lead_id:
        return

    notes = None
    if isinstance(result, dict):
        notes = result.get("notes") or result.get("detail")
    if not notes and error_txt:
        notes = error_txt

    if status == JOB_STATUS_COMPLETED:
        result_obj = result if isinstance(result, dict) else {}
        decision_trace = result_obj.get("decision_trace") if isinstance(result_obj.get("decision_trace"), dict) else None
        outcome = result_obj.get("outcome")
        _log_prospection(
            conn,
            lead_id=lead_id,
            channel="whatsapp",
            message_id=message_id,
            action="sent",
            notes=notes,
            user_id=user_id,
        )
        suggested_category, category_reason = extract_suggested_category(result)
        inbound_message_text = (payload or {}).get("message_text")
        apply_suggested_category(
            conn,
            lead_id=lead_id,
            user_id=user_id,
            suggested_category=suggested_category,
            reason=category_reason,
            inbound_message_text=inbound_message_text,
            decision_trace=decision_trace,
            outcome=outcome,
        )
        # Confirmar prospecção outbound: só seta se origin ainda estiver neutro
        _cur = conn.cursor()
        _cur.execute(
            """UPDATE leads
                  SET origin = 'outbound'
                WHERE id = ?
                  AND user_id = ?
                  AND (origin IS NULL OR origin = '' OR origin = 'Manual')""",
            (lead_id, user_id),
        )
    elif status == JOB_STATUS_FAILED:
        _log_prospection(
            conn,
            lead_id=lead_id,
            channel="whatsapp",
            message_id=message_id,
            action="failed",
            notes=notes or "erro",
            user_id=user_id,
        )


def handle_email_report(conn, payload, status, result, error_txt, *, user_id: Optional[int] = None):
    lead_id = (payload or {}).get("lead_id")
    message_id = (payload or {}).get("message_id")
    email_addr = (payload or {}).get("email")
    if not lead_id:
        return

    notes = None
    if isinstance(result, dict):
        notes = result.get("notes") or result.get("detail")
    if not notes and error_txt:
        notes = error_txt

    if status == JOB_STATUS_COMPLETED:
        _log_prospection(
            conn,
            lead_id=lead_id,
            channel="email",
            message_id=message_id,
            action="sent",
            notes=notes,
            email=email_addr,
            user_id=user_id,
        )
    elif status == JOB_STATUS_FAILED:
        _log_prospection(
            conn,
            lead_id=lead_id,
            channel="email",
            message_id=message_id,
            action="failed",
            notes=notes or "erro",
            email=email_addr,
            user_id=user_id,
        )


def _persist_whatsapp_message(cur, lead_id: int, body: str) -> Dict[str, Any]:
    body_txt = (body or "").strip()
    if not body_txt:
        raise ValueError("mensagem vazia")

    cur.execute(
        """
        INSERT INTO messages (lead_id, channel, subject, body, model)
        VALUES (?, 'whatsapp', NULL, ?, 'outbound')
        """,
        (lead_id, body_txt),
    )
    message_id = int(cur.lastrowid)
    cur.execute(
        """
        INSERT INTO message_selections (lead_id, channel, message_id)
        VALUES (?, 'whatsapp', ?)
        ON CONFLICT(lead_id, channel)
        DO UPDATE SET message_id=excluded.message_id, selectedAt=CURRENT_TIMESTAMP
        """,
        (lead_id, message_id),
    )
    return {"id": message_id, "body": body_txt}


def _persist_email_message(cur, lead_id: int, subject: Optional[str], body: str) -> Dict[str, Any]:
    body_txt = (body or "").strip()
    if not body_txt:
        raise ValueError("mensagem vazia")

    cur.execute(
        """
        INSERT INTO messages (lead_id, channel, subject, body, model)
        VALUES (?, 'email', ?, ?, 'outbound')
        """,
        (lead_id, subject, body_txt),
    )
    message_id = int(cur.lastrowid)
    cur.execute(
        """
        INSERT INTO message_selections (lead_id, channel, message_id)
        VALUES (?, 'email', ?)
        ON CONFLICT(lead_id, channel)
        DO UPDATE SET message_id=excluded.message_id, selectedAt=CURRENT_TIMESTAMP
        """,
        (lead_id, message_id),
    )
    return {"id": message_id, "subject": subject, "body": body_txt}


def enqueue_whatsapp_jobs(
    lead_ids: Sequence[int], *, message: Optional[str] = None, lead_messages: Optional[Dict[int, str]] = None, user_id: Optional[int] = None, entitlements: Optional[Dict[str, Any]] = None
) -> Dict[str, Any]:
    if not lead_ids:
        return {"queued": [], "skipped": []}

    queued: List[Dict[str, Any]] = []
    skipped: List[Dict[str, Any]] = []

    logger.info(
        "enqueue_whatsapp_jobs lead_ids=%s message_present=%s overrides=%s",
        list(lead_ids),
        bool((message or "").strip()),
        list((lead_messages or {}).keys()),
    )

    from services import rate_limit_service

    with get_connection() as conn:
        rate_limit_state = rate_limit_service.build_rate_limit_state(
            job_type=TYPE_WHATSAPP_SEND,
            user_id=user_id,
            entitlements=entitlements,
            conn=conn,
        )
        try:
            cur = conn.cursor()
            whatsapp_types = _variants_for_canonical(TYPE_WHATSAPP_SEND)
            type_placeholders = ",".join(["?"] * len(whatsapp_types))
            params_jobs: List[Any] = [*whatsapp_types, JOB_STATUS_PENDING, JOB_STATUS_IN_PROGRESS]
            user_filter = ""
            if user_id is not None:
                user_filter = "AND user_id = ?"
                params_jobs.append(user_id)
            pending_rows = cur.execute(
                f"""
                SELECT id, payload
                  FROM jobs
                 WHERE type IN ({type_placeholders})
                   AND status IN (?, ?)
                   {user_filter}
                """,
                params_jobs,
            ).fetchall()
            existing = []
            for row in pending_rows:
                payload = _json_loads(row["payload"])
                if isinstance(payload, dict):
                    existing.append((row["id"], payload.get("lead_id"), payload.get("message_id")))

            for lead_id in lead_ids:
                try:
                    lead_params: List[Any] = [lead_id]
                    lead_clause = "WHERE id=?"
                    if user_id is not None:
                        lead_clause += " AND user_id = ?"
                        lead_params.append(user_id)
                    lead = cur.execute(
                        f"SELECT id, phone, customMessage, user_id FROM leads {lead_clause}",
                        lead_params,
                    ).fetchone()
                    if not lead:
                        reason = "lead_nao_encontrado"
                        skipped.append({"lead_id": lead_id, "reason": reason})
                        logger.info("enqueue_whatsapp_jobs skip lead_id=%s reason=%s", lead_id, reason)
                        continue

                    phone = _sanitize_phone(lead["phone"])
                    if not phone:
                        reason = "telefone_invalido"
                        skipped.append({"lead_id": lead_id, "reason": reason})
                        logger.info("enqueue_whatsapp_jobs skip lead_id=%s reason=%s", lead_id, reason)
                        continue

                    if not can_send_automatically(conn, lead["user_id"], lead["phone"]):
                        reason = "opt_out"
                        skipped.append({"lead_id": lead_id, "reason": reason})
                        logger.info("enqueue_whatsapp_jobs skip lead_id=%s reason=%s", lead_id, reason)
                        continue

                    override_msg = None
                    if lead_messages and lead_id in lead_messages:
                        override_msg = (lead_messages[lead_id] or "").strip() or None
                    if not override_msg and message:
                        override_msg = message

                    msg_row = None
                    if override_msg:
                        msg_row = _persist_whatsapp_message(cur, lead_id, override_msg)
                        logger.info(
                            "enqueue_whatsapp_jobs persisted override message lead_id=%s message_id=%s",
                            lead_id,
                            msg_row["id"],
                        )
                    else:
                        msg_row = cur.execute(
                            """
                            SELECT m.id, m.body
                              FROM message_selections s
                              JOIN messages m ON m.id = s.message_id
                             WHERE s.lead_id=? AND s.channel='whatsapp'
                             ORDER BY s.selectedAt DESC
                             LIMIT 1
                            """,
                            (lead_id,),
                        ).fetchone()
                        if not msg_row:
                            msg_row = cur.execute(
                                """
                                SELECT id, body
                                  FROM messages
                                 WHERE lead_id=? AND channel='whatsapp'
                                 ORDER BY createdAt DESC
                                 LIMIT 1
                                """,
                                (lead_id,),
                            ).fetchone()
                        if not msg_row:
                            custom_msg = (lead["customMessage"] or "").strip()
                            if custom_msg:
                                msg_row = _persist_whatsapp_message(cur, lead_id, custom_msg)
                                logger.info(
                                    "enqueue_whatsapp_jobs created message from customMessage lead_id=%s message_id=%s",
                                    lead_id,
                                    msg_row["id"],
                                )
                            else:
                                reason = "sem_mensagem"
                                skipped.append({"lead_id": lead_id, "reason": reason})
                                logger.info("enqueue_whatsapp_jobs skip lead_id=%s reason=%s", lead_id, reason)
                                continue

                    message_id = int(msg_row["id"])
                    body = msg_row["body"]

                    already = next(
                        (row_id for row_id, lid, mid in existing if lid == lead_id and mid == message_id), None
                    )
                    if already:
                        reason = "ja_pendente"
                        skipped.append({"lead_id": lead_id, "reason": reason, "job_id": already})
                        logger.info(
                            "enqueue_whatsapp_jobs skip lead_id=%s reason=%s job_id=%s",
                            lead_id,
                            reason,
                            already,
                        )
                        continue

                    rate_limit_state.ensure_can_consume()

                    job = _insert_job(
                        cur,
                        job_type=TYPE_WHATSAPP_SEND,
                        payload={
                            "lead_id": lead_id,
                            "message_id": message_id,
                            "phone": phone,
                            "body": body,
                        },
                        user_id=user_id,
                    )

                    _log_prospection(
                        conn,
                        lead_id=lead_id,
                        channel="whatsapp",
                        message_id=message_id,
                        action="queued",
                        notes=f"phone={phone}",
                        user_id=user_id,
                    )

                    queued.append({"lead_id": lead_id, "message_id": message_id, "job_id": job["id"]})
                    logger.info(
                        "enqueue_whatsapp_jobs queued lead_id=%s message_id=%s job_id=%s",
                        lead_id,
                        message_id,
                        job["id"],
                    )
                except Exception:
                    logger.exception("enqueue_whatsapp_jobs unexpected error lead_id=%s", lead_id)
                    skipped.append({"lead_id": lead_id, "reason": "erro_interno"})
                    continue

            conn.commit()
        finally:
            rate_limit_state.close()

    return {"queued": queued, "skipped": skipped}


def enqueue_email_jobs(
    lead_ids: Sequence[int],
    *,
    subject: Optional[str] = None,
    message: Optional[str] = None,
    lead_messages: Optional[Dict[int, str]] = None,
    user_id: Optional[int] = None,
    entitlements: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    if not lead_ids:
        return {"queued": [], "skipped": []}

    queued: List[Dict[str, Any]] = []
    skipped: List[Dict[str, Any]] = []

    logger.info(
        "enqueue_email_jobs lead_ids=%s message_present=%s overrides=%s",
        list(lead_ids),
        bool((message or "").strip()),
        list((lead_messages or {}).keys()),
    )

    from services import rate_limit_service

    with get_connection() as conn:
        rate_limit_state = rate_limit_service.build_rate_limit_state(
            job_type=TYPE_EMAIL_SEND_COLD,
            user_id=user_id,
            entitlements=entitlements,
            conn=conn,
        )
        try:
            cur = conn.cursor()
            email_types = _variants_for_canonical(TYPE_EMAIL_SEND_COLD)
            type_placeholders = ",".join(["?"] * len(email_types))
            params_jobs: List[Any] = [*email_types, JOB_STATUS_PENDING, JOB_STATUS_IN_PROGRESS]
            user_filter = ""
            if user_id is not None:
                user_filter = "AND user_id = ?"
                params_jobs.append(user_id)
            pending_rows = cur.execute(
                f"""
                SELECT id, payload
                  FROM jobs
                 WHERE type IN ({type_placeholders})
                   AND status IN (?, ?)
                   {user_filter}
                """,
                params_jobs,
            ).fetchall()
            existing = []
            for row in pending_rows:
                payload = _json_loads(row["payload"])
                if isinstance(payload, dict):
                    existing.append((row["id"], payload.get("lead_id"), payload.get("message_id")))

            for lead_id in lead_ids:
                try:
                    lead_params: List[Any] = [lead_id]
                    lead_clause = "WHERE id=?"
                    if user_id is not None:
                        lead_clause += " AND user_id = ?"
                        lead_params.append(user_id)
                    lead = cur.execute(
                        f"SELECT id, email FROM leads {lead_clause}",
                        lead_params,
                    ).fetchone()
                    if not lead:
                        reason = "lead_nao_encontrado"
                        skipped.append({"lead_id": lead_id, "reason": reason})
                        logger.info("enqueue_email_jobs skip lead_id=%s reason=%s", lead_id, reason)
                        continue

                    email_addr = (lead["email"] or "").strip()
                    if not email_addr:
                        reason = "email_ausente"
                        skipped.append({"lead_id": lead_id, "reason": reason})
                        logger.info("enqueue_email_jobs skip lead_id=%s reason=%s", lead_id, reason)
                        continue

                    override_msg = None
                    if lead_messages and lead_id in lead_messages:
                        override_msg = (lead_messages[lead_id] or "").strip() or None
                    if not override_msg and message:
                        override_msg = message

                    if override_msg:
                        msg_row = _persist_email_message(cur, lead_id, subject, override_msg)
                        logger.info(
                            "enqueue_email_jobs persisted override message lead_id=%s message_id=%s",
                            lead_id,
                            msg_row["id"],
                        )
                    else:
                        msg_row = cur.execute(
                            """
                            SELECT m.id, m.subject, m.body
                              FROM message_selections s
                              JOIN messages m ON m.id = s.message_id
                             WHERE s.lead_id=? AND s.channel='email'
                             ORDER BY s.selectedAt DESC
                             LIMIT 1
                            """,
                            (lead_id,),
                        ).fetchone()
                        if not msg_row:
                            msg_row = cur.execute(
                                """
                                SELECT id, subject, body
                                  FROM messages
                                 WHERE lead_id=? AND channel='email'
                                 ORDER BY createdAt DESC
                                 LIMIT 1
                                """,
                                (lead_id,),
                            ).fetchone()
                        if not msg_row:
                            reason = "sem_mensagem"
                            skipped.append({"lead_id": lead_id, "reason": reason})
                            logger.info("enqueue_email_jobs skip lead_id=%s reason=%s", lead_id, reason)
                            continue

                    message_id = int(msg_row["id"])
                    msg_subject = msg_row["subject"] if "subject" in msg_row.keys() else subject
                    body = msg_row["body"]

                    already = next(
                        (row_id for row_id, lid, mid in existing if lid == lead_id and mid == message_id), None
                    )
                    if already:
                        reason = "ja_pendente"
                        skipped.append({"lead_id": lead_id, "reason": reason, "job_id": already})
                        logger.info(
                            "enqueue_email_jobs skip lead_id=%s reason=%s job_id=%s",
                            lead_id,
                            reason,
                            already,
                        )
                        continue

                    rate_limit_state.ensure_can_consume()

                    job = _insert_job(
                        cur,
                        job_type=TYPE_EMAIL_SEND_COLD,
                        payload={
                            "lead_id": lead_id,
                            "message_id": message_id,
                            "email": email_addr,
                            "subject": msg_subject,
                            "body": body,
                        },
                        user_id=user_id,
                    )

                    _log_prospection(
                        conn,
                        lead_id=lead_id,
                        channel="email",
                        message_id=message_id,
                        action="queued",
                        notes=f"email={email_addr}",
                        email=email_addr,
                        user_id=user_id,
                    )

                    queued.append({"lead_id": lead_id, "message_id": message_id, "job_id": job["id"]})
                    logger.info(
                        "enqueue_email_jobs queued lead_id=%s message_id=%s job_id=%s",
                        lead_id,
                        message_id,
                        job["id"],
                    )
                except HTTPException as exc:
                    # Limite diário atingido (429) não deve virar "erro_interno" opaco —
                    # os demais leads do lote continuam sendo processados (todos vão
                    # bater no mesmo limite, mas cada um recebe o motivo correto).
                    reason = "limite_diario_atingido" if exc.status_code == 429 else "erro_interno"
                    skipped.append({"lead_id": lead_id, "reason": reason})
                    logger.info("enqueue_email_jobs skip lead_id=%s reason=%s", lead_id, reason)
                except Exception:
                    logger.exception("enqueue_email_jobs unexpected error lead_id=%s", lead_id)
                    skipped.append({"lead_id": lead_id, "reason": "erro_interno"})
                    continue

            conn.commit()
        finally:
            rate_limit_state.close()

    return {"queued": queued, "skipped": skipped}


def get_whatsapp_queue(limit: int = 5, *, user_id: Optional[int] = None) -> List[Dict[str, Any]]:
    whatsapp_types = _variants_for_canonical(TYPE_WHATSAPP_SEND)
    type_placeholders = ",".join(["?"] * len(whatsapp_types))
    with get_connection() as conn:
        cur = conn.cursor()
        params: List[Any] = [*whatsapp_types, JOB_STATUS_PENDING, limit]
        user_filter = ""
        if user_id is not None:
            user_filter = "AND user_id = ?"
            params.insert(len(whatsapp_types) + 1, user_id)
        rows = cur.execute(
            f"""
            SELECT id, payload, created_at, scheduled_at
              FROM jobs
             WHERE type IN ({type_placeholders}) AND status=? {user_filter}
             ORDER BY scheduled_at ASC, created_at ASC, id ASC
             LIMIT ?
            """,
            params,
        ).fetchall()
    queue: List[Dict[str, Any]] = []
    for row in rows:
        payload = _json_loads(row["payload"])
        queue.append(
            {
                "id": row["id"],
                "payload": payload,
                "lead_id": (payload or {}).get("lead_id"),
                "message_id": (payload or {}).get("message_id"),
                "created_at": str(row["created_at"]).replace(" ", "T") if row["created_at"] else None,
                "scheduled_at": str(row["scheduled_at"]).replace(" ", "T") if row["scheduled_at"] else None,
            }
        )
    return queue


def get_whatsapp_recent(seconds: int = 300, *, user_id: Optional[int] = None) -> List[Dict[str, Any]]:
    seconds = max(30, min(int(seconds), 3600))
    whatsapp_types = _variants_for_canonical(TYPE_WHATSAPP_SEND)
    type_placeholders = ",".join(["?"] * len(whatsapp_types))
    with get_connection() as conn:
        cur = conn.cursor()
        params: List[Any] = [*whatsapp_types, JOB_STATUS_COMPLETED, JOB_STATUS_FAILED, f"-{seconds} seconds"]
        user_filter = ""
        if user_id is not None:
            user_filter = "AND user_id = ?"
            params.append(user_id)
        rows = cur.execute(
            f"""
            SELECT id, payload, status, result, error, completed_at
              FROM jobs
             WHERE type IN ({type_placeholders})
               AND status IN (?, ?)
               AND completed_at IS NOT NULL
               AND completed_at >= datetime('now', ?)
               {user_filter}
             ORDER BY completed_at DESC
             LIMIT 200
            """,
            params,
        ).fetchall()
    items: List[Dict[str, Any]] = []
    for row in rows:
        payload = _json_loads(row["payload"])
        result = _json_loads(row["result"])
        items.append(
            {
                "id": row["id"],
                "lead_id": (payload or {}).get("lead_id"),
                "message_id": (payload or {}).get("message_id"),
                "status": row["status"],
                "notes": (result or {}).get("notes") if isinstance(result, dict) else None,
                "error": row["error"],
                "completed_at": str(row["completed_at"]).replace(" ", "T") if row["completed_at"] else None,
            }
        )
    return items


def get_whatsapp_summary(*, user_id: Optional[int] = None) -> Dict[str, Any]:
    whatsapp_types = _variants_for_canonical(TYPE_WHATSAPP_SEND)
    type_placeholders = ",".join(["?"] * len(whatsapp_types))
    with get_connection() as conn:
        cur = conn.cursor()
        params_pending: List[Any] = [*whatsapp_types, JOB_STATUS_PENDING]
        params_completed: List[Any] = [*whatsapp_types, JOB_STATUS_COMPLETED]
        params_failed: List[Any] = [*whatsapp_types, JOB_STATUS_FAILED]
        user_filter = ""
        if user_id is not None:
            user_filter = "AND user_id = ?"
            params_pending.append(user_id)
            params_completed.append(user_id)
            params_failed.append(user_id)
        pending = cur.execute(
            f"SELECT COUNT(*) AS c FROM jobs WHERE type IN ({type_placeholders}) AND status=? {user_filter}",
            params_pending,
        ).fetchone()["c"]
        sent_today = cur.execute(
            f"""
            SELECT COUNT(*) AS c
              FROM jobs
             WHERE type IN ({type_placeholders})
               AND status=?
               AND date(completed_at) = date('now')
               {user_filter}
            """,
            params_completed,
        ).fetchone()["c"]
        failed_today = cur.execute(
            f"""
            SELECT COUNT(*) AS c
              FROM jobs
             WHERE type IN ({type_placeholders})
               AND status=?
               AND date(completed_at) = date('now')
               {user_filter}
            """,
            params_failed,
        ).fetchone()["c"]
    return {
        "pending": int(pending or 0),
        "sent_today": int(sent_today or 0),
        "failed_today": int(failed_today or 0),
    }


def get_prospection_summary(*, user_id: Optional[int] = None, channel: Optional[str] = None) -> Dict[str, Any]:
    """
    Contagens exactas de prospecção (email + whatsapp) para o resumo agregado
    do painel Histórico. `queued` vem da tabela `jobs` (status='pending'),
    não de `prospection_logs`, porque o log de eventos mantém a linha
    "queued" mesmo depois do job resolver para sent/failed — contá-la
    directamente inflacionaria o número de pendentes.
    """
    job_types: List[str] = []
    if channel in (None, "whatsapp"):
        job_types.extend(_variants_for_canonical(TYPE_WHATSAPP_SEND))
    if channel in (None, "email"):
        job_types.extend(_variants_for_canonical(TYPE_EMAIL_SEND_COLD))

    with get_connection() as conn:
        cur = conn.cursor()

        queued = 0
        if job_types:
            type_placeholders = ",".join(["?"] * len(job_types))
            params_queued: List[Any] = [*job_types, JOB_STATUS_PENDING]
            user_filter_jobs = ""
            if user_id is not None:
                user_filter_jobs = "AND user_id = ?"
                params_queued.append(user_id)
            queued = cur.execute(
                f"SELECT COUNT(*) AS c FROM jobs WHERE type IN ({type_placeholders}) AND status=? {user_filter_jobs}",
                params_queued,
            ).fetchone()["c"]

        log_where = "action IN ('sent','manual_outbound')"
        user_filter_logs = ""
        if user_id is not None:
            user_filter_logs = "AND user_id = ?"
        if channel:
            log_where_channel = "AND channel = ?"
        else:
            log_where_channel = ""
        sent = cur.execute(
            f"SELECT COUNT(*) AS c FROM prospection_logs WHERE {log_where} {log_where_channel} {user_filter_logs}",
            [*([channel] if channel else []), *([user_id] if user_id is not None else [])],
        ).fetchone()["c"]
        failed = cur.execute(
            f"SELECT COUNT(*) AS c FROM prospection_logs WHERE action='failed' {log_where_channel} {user_filter_logs}",
            [*([channel] if channel else []), *([user_id] if user_id is not None else [])],
        ).fetchone()["c"]

    return {
        "sent": int(sent or 0),
        "failed": int(failed or 0),
        "queued": int(queued or 0),
    }


def get_jobs_overview(seconds: int = 120, *, user_id: Optional[int] = None) -> Dict[str, Any]:
    return {
        "agents": list_agents(max_age_seconds=seconds, user_id=user_id),
        "summary": get_whatsapp_summary(user_id=user_id),
    }


# ---------------------------------------------------------------------------
# Multi-message buffer helpers
# ---------------------------------------------------------------------------

def find_pending_inbound_job(conn: sqlite3.Connection, lead_id: int, user_id: int) -> Optional[Dict[str, Any]]:
    """Retorna o job whatsapp.inbound.n8n pendente mais recente para o lead, se existir."""
    row = conn.execute(
        """
        SELECT * FROM jobs
         WHERE user_id = ?
           AND type = ?
           AND status = ?
           AND JSON_EXTRACT(payload, '$.lead_id') = ?
         ORDER BY created_at DESC
         LIMIT 1
        """,
        (user_id, TYPE_WHATSAPP_INBOUND, JOB_STATUS_PENDING, lead_id),
    ).fetchone()
    return dict(row) if row else None


def update_inbound_job_accumulation(
    conn: sqlite3.Connection,
    job_id: int,
    accumulated_text: str,
    new_scheduled_at: datetime,
) -> None:
    """Acumula texto e reseta scheduled_at de um job inbound pendente."""
    conn.execute(
        """
        UPDATE jobs
           SET payload = JSON_SET(payload, '$.message_text', ?),
               scheduled_at = ?,
               updated_at = CURRENT_TIMESTAMP
         WHERE id = ?
        """,
        (accumulated_text, new_scheduled_at.isoformat(), job_id),
    )
    logger.info(
        "inbound_job_accumulated job_id=%s new_scheduled_at=%s",
        job_id,
        new_scheduled_at.isoformat(),
    )


__all__ = [
    "provision_agent",
    "register_agent",
    "fetch_next_job",
    "report_job",
    "get_job",
    "create_job",
    "enqueue_whatsapp_jobs",
    "get_whatsapp_queue",
    "get_whatsapp_recent",
    "get_whatsapp_summary",
    "get_jobs_overview",
    "list_agents",
    "find_pending_inbound_job",
    "update_inbound_job_accumulation",
]
