from __future__ import annotations

import logging
from typing import Any, Dict, Optional

from app.clients import crm_client
from app.schemas.decision import DecisionOutput


HANDOFF_TEMPLATES = {
    "virtual_assistant": "Sou a assistente virtual e vou encaminhar você para alguém do nosso time. Pode aguardar um instante?",
    "human_agent": "Entendi. Vou te conectar com alguém do time agora. Só um instante.",
    "user_clone": "Perfeito. Já vou chamar alguém aqui e te retorno em instantes.",
}


def _safe_get(data: Dict[str, Any], *keys: str) -> Optional[Any]:
    for key in keys:
        value = data.get(key)
        if value is not None:
            return value
    return None


def _child_signalled_handoff(decision: DecisionOutput) -> bool:
    """True quando a Filha marcou signals_structured.handoff_requested neste turno."""
    trace = decision.decision_trace
    if not isinstance(trace, dict):
        return False
    child_signals = trace.get("child_signals_structured")
    if not isinstance(child_signals, dict):
        return False
    return child_signals.get("handoff_requested") is True


def _meeting_recorded_this_turn(decision: DecisionOutput) -> bool:
    """True quando a marcação foi gravada neste mesmo turno."""
    trace = decision.decision_trace
    if not isinstance(trace, dict):
        return False
    if trace.get("meeting_scheduled") is True:
        return True
    mother_signals = trace.get("mother_signals")
    return isinstance(mother_signals, dict) and mother_signals.get("meeting_scheduled") is True


def notify_signalled_handoff(
    context: Dict[str, Any],
    decision: DecisionOutput,
    logger: Optional[logging.Logger] = None,
) -> bool:
    """Avisa o dono quando a IA prometeu confirmar com a equipa, sem mudar a resposta.

    O escape hatch das Filhas (`_ESCAPE_HATCH_BLOCK` em `decision_engine.py`) manda responder
    "vou confirmar essa informação com a equipa" e marcar
    `signals_structured.handoff_requested = true`. Esse campo não altera `next_action`, por
    isso `apply()` nunca o vê: sem esta função a promessa feita ao lead não chega a ninguém.

    Ao contrário de `apply()`, **não** toca em `message_text` nem em `questions` — a resposta
    da Filha é contextual e, nas fases de agendamento, carrega os sinais da marcação em curso.

    Devolve True quando o aviso foi registado.
    """
    if decision.next_action == "handoff":
        # O caminho de `apply()` já trata este turno; não duplicar o aviso.
        return False
    if not _child_signalled_handoff(decision):
        return False

    ai_profile = context.get("ai_profile") or {}
    lead = context.get("lead") or {}
    job = context.get("job") or {}
    payload = job.get("payload") or {}
    metadata = context.get("metadata") or {}

    identity_mode = ai_profile.get("identity_mode") or "human_agent"
    handoff_policy = ai_profile.get("handoff_policy") or "keep_active_notify"

    user_id = _safe_get(lead, "user_id") or _safe_get(payload, "user_id")
    lead_id = _safe_get(lead, "id") or _safe_get(payload, "lead_id")
    job_id = _safe_get(job, "id") or _safe_get(payload, "job_id")
    message_id = _safe_get(metadata, "message_id") or _safe_get(payload, "message_id")

    if handoff_policy not in ("disable_bot", "keep_active_notify"):
        # Mesma leitura que `apply()` faz desta política: a conta escolheu não encaminhar.
        if logger:
            logger.info(
                "handoff signalled policy=ignore override lead_id=%s user_id=%s job_id=%s",
                lead_id,
                user_id,
                job_id,
            )
        return False

    if logger:
        logger.info(
            "handoff signalled policy=%s lead_id=%s user_id=%s job_id=%s message_id=%s next_action=%s",
            handoff_policy,
            lead_id,
            user_id,
            job_id,
            message_id,
            decision.next_action,
        )

    if handoff_policy == "disable_bot" and lead_id is not None:
        if _meeting_recorded_this_turn(decision):
            # Desligar o bot no turno que gravou a marcação deixaria o lead sem resposta
            # logo depois de marcar. O aviso ao dono segue na mesma.
            if logger:
                logger.info(
                    "handoff signalled bot_disable_skipped=meeting_scheduled lead_id=%s",
                    lead_id,
                )
        else:
            try:
                crm_client.set_lead_bot_disabled(
                    int(lead_id),
                    True,
                    reason="handoff_requested",
                )
            except Exception as exc:  # noqa: BLE001
                # A resposta ao lead já está composta: falhar aqui não pode deitá-la fora.
                if logger:
                    logger.warning(
                        "handoff signalled bot_disable_failed lead_id=%s exc_type=%s exc=%s",
                        lead_id,
                        type(exc).__name__,
                        exc,
                    )

    if user_id is None or lead_id is None or job_id is None:
        return False
    try:
        crm_client.log_handoff_requested(
            user_id=int(user_id),
            lead_id=int(lead_id),
            job_id=int(job_id),
            message_id=message_id,
            reason="ai_unsure",
            policy=handoff_policy,
            identity_mode=identity_mode,
        )
    except Exception as exc:  # noqa: BLE001
        if logger:
            logger.warning(
                "handoff signalled notify_failed lead_id=%s exc_type=%s exc=%s",
                lead_id,
                type(exc).__name__,
                exc,
            )
        return False
    return True


def apply(
    context: Dict[str, Any],
    decision: DecisionOutput,
    logger: Optional[logging.Logger] = None,
) -> DecisionOutput:
    if decision.next_action != "handoff":
        return decision

    ai_profile = context.get("ai_profile") or {}
    lead = context.get("lead") or {}
    job = context.get("job") or {}
    payload = job.get("payload") or {}
    metadata = context.get("metadata") or {}

    identity_mode = ai_profile.get("identity_mode") or "human_agent"
    handoff_policy = ai_profile.get("handoff_policy") or "keep_active_notify"
    handoff_custom_text = ai_profile.get("handoff_custom_text")

    message_text = (
        str(handoff_custom_text).strip()
        if handoff_custom_text
        else HANDOFF_TEMPLATES.get(identity_mode, HANDOFF_TEMPLATES["human_agent"])
    )

    user_id = _safe_get(lead, "user_id") or _safe_get(payload, "user_id")
    lead_id = _safe_get(lead, "id") or _safe_get(payload, "lead_id")
    job_id = _safe_get(job, "id") or _safe_get(payload, "job_id")
    message_id = _safe_get(metadata, "message_id") or _safe_get(payload, "message_id")

    if handoff_policy == "disable_bot":
        if logger:
            logger.info(
                "handoff policy=disable_bot lead_id=%s user_id=%s job_id=%s message_id=%s identity_mode=%s",
                lead_id,
                user_id,
                job_id,
                message_id,
                identity_mode,
            )
        if lead_id is not None:
            crm_client.set_lead_bot_disabled(
                int(lead_id),
                True,
                reason="handoff_requested",
            )
        if user_id is not None and lead_id is not None and job_id is not None:
            crm_client.log_handoff_requested(
                user_id=int(user_id),
                lead_id=int(lead_id),
                job_id=int(job_id),
                message_id=message_id,
                reason=decision.reason,
                policy=handoff_policy,
                identity_mode=identity_mode,
            )
        return DecisionOutput(
            next_action="handoff",
            message_text=message_text,
            questions=[],
            reason=decision.reason,
        )

    if handoff_policy == "keep_active_notify":
        if logger:
            logger.info(
                "handoff policy=keep_active_notify lead_id=%s user_id=%s job_id=%s message_id=%s identity_mode=%s",
                lead_id,
                user_id,
                job_id,
                message_id,
                identity_mode,
            )
        if user_id is not None and lead_id is not None and job_id is not None:
            crm_client.log_handoff_requested(
                user_id=int(user_id),
                lead_id=int(lead_id),
                job_id=int(job_id),
                message_id=message_id,
                reason=decision.reason,
                policy=handoff_policy,
                identity_mode=identity_mode,
            )
        return DecisionOutput(
            next_action="handoff",
            message_text=message_text,
            questions=[],
            reason=decision.reason,
        )

    if logger:
        logger.info(
            "handoff policy=ignore override lead_id=%s user_id=%s job_id=%s message_id=%s identity_mode=%s",
            lead_id,
            user_id,
            job_id,
            message_id,
            identity_mode,
        )
    if handoff_custom_text:
        return DecisionOutput(
            next_action="reply",
            message_text=str(handoff_custom_text).strip(),
            questions=[],
            reason="policy_ignore_override",
        )
    return DecisionOutput(
        next_action="ignore",
        message_text="",
        questions=[],
        reason="policy_ignore_override",
    )
