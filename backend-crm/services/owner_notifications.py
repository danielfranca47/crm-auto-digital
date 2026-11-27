"""Avisos ao dono da conta, mostrados no cartão do contacto (tabela `notifications`)."""

from __future__ import annotations

import sqlite3
from typing import Optional

NOTIFY_OPT_OUT = "opt_out"
NOTIFY_OPT_OUT_REPLY = "opt_out_reply"
NOTIFY_HANDOFF = "handoff_requested"

_REPEAT_WINDOW = "-12 hours"


def notify_owner(
    conn: sqlite3.Connection,
    *,
    user_id: int,
    lead_id: int,
    notification_type: str,
    body: Optional[str] = None,
) -> bool:
    """Cria o aviso (não faz commit), no máximo um por contacto e tipo em 12 h."""
    recent = conn.execute(
        """
        SELECT 1 FROM notifications
         WHERE user_id = ? AND lead_id = ? AND type = ?
           AND datetime(created_at) > datetime('now', ?)
         LIMIT 1
        """,
        (user_id, lead_id, notification_type, _REPEAT_WINDOW),
    ).fetchone()
    if recent:
        return False
    conn.execute(
        "INSERT INTO notifications (user_id, lead_id, type, body) VALUES (?, ?, ?, ?)",
        (user_id, lead_id, notification_type, body),
    )
    return True
