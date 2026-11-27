"""O que acontece quando um contacto pede para parar (a mesma ação para qualquer deteção)."""

from __future__ import annotations

import sqlite3
from datetime import datetime
from typing import Optional

from services.followup_state import STOP_OPT_OUT, _cancel_pending_jobs_for_lead, stop_followup
from services.jobs_service import cancel_pending_automatic_jobs
from services.opt_out import opted_out_since, register_opt_out, revoke_opt_out
from services.owner_notifications import (
    NOTIFY_OPT_OUT,
    NOTIFY_OPT_OUT_REPLY,
    dismiss_notifications,
    notify_owner,
)

BOT_DISABLED_REASON = "opt_out"


def _lead_phone(conn: sqlite3.Connection, user_id: int, lead_id: int) -> Optional[str]:
    row = conn.execute(
        "SELECT phone FROM leads WHERE id = ? AND user_id = ?", (lead_id, user_id)
    ).fetchone()
    return row[0] if row else None


def lead_opted_out_since(conn: sqlite3.Connection, *, user_id: int, lead_id: int) -> Optional[str]:
    """Data do pedido de paragem em vigor para o telefone do contacto, ou None."""
    return opted_out_since(conn, user_id, _lead_phone(conn, user_id, lead_id))


def revoke_lead_opt_out(conn: sqlite3.Connection, *, user_id: int, lead_id: int) -> int:
    """Volta a permitir envios ao contacto (não faz commit).

    Só o botão "Reativar bot" do cartão, depois do alerta, chama isto.
    """
    revoked = revoke_opt_out(conn, user_id=user_id, phone=_lead_phone(conn, user_id, lead_id))
    if revoked:
        dismiss_notifications(
            conn, user_id=user_id, lead_id=lead_id, types=(NOTIFY_OPT_OUT, NOTIFY_OPT_OUT_REPLY)
        )
    return revoked


def _upcoming_meeting(conn: sqlite3.Connection, lead_id: int) -> str:
    row = conn.execute(
        """
        SELECT start_at FROM appointments
         WHERE lead_id = ? AND status = 'pending' AND datetime(start_at) > datetime('now')
         ORDER BY datetime(start_at) LIMIT 1
        """,
        (lead_id,),
    ).fetchone()
    if not row:
        return ""
    try:
        start = datetime.fromisoformat(str(row[0]).replace("Z", "+00:00"))
    except ValueError:
        return " Tem uma marcação por acontecer."
    return f" Tem marcação em {start:%d/%m às %H:%M}."


def apply_opt_out(
    conn: sqlite3.Connection,
    *,
    user_id: int,
    lead_id: int,
    phone: str,
    source: str,
    message_text: str,
    message_id: Optional[str] = None,
) -> bool:
    """Regista o pedido, pára tudo o que é automático e avisa o dono (não faz commit).

    Devolve False, sem fazer nada, se o número já tinha pedido para parar.
    """
    if not register_opt_out(conn, user_id=user_id, phone=phone, source=source, message_id=message_id):
        return False

    # Desligar antes de parar o follow-up: o encerramento de um check-in não troca o motivo
    conn.execute(
        "UPDATE leads SET bot_disabled = 1, bot_disabled_reason = ?, lastMovement = CURRENT_TIMESTAMP WHERE id = ?",
        (BOT_DISABLED_REASON, lead_id),
    )
    _cancel_pending_jobs_for_lead(conn, lead_id=lead_id)
    stop_followup(conn, lead_id=lead_id, user_id=user_id, stop_reason=STOP_OPT_OUT, status="closed")
    cancel_pending_automatic_jobs(conn, user_id=user_id, lead_id=lead_id)
    notify_owner(
        conn,
        user_id=user_id,
        lead_id=lead_id,
        notification_type=NOTIFY_OPT_OUT,
        body=f"Pediu para não receber mensagens: «{message_text[:200]}».{_upcoming_meeting(conn, lead_id)}",
        # Um pedido novo depois de o dono ter reativado tem de voltar a aparecer
        reopen=True,
    )
    return True
