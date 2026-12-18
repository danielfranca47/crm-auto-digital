"""Avisos ao dono da conta, mostrados no cartão do contacto (tabela `notifications`)."""

from __future__ import annotations

import sqlite3
from typing import Optional

NOTIFY_OPT_OUT = "opt_out"
NOTIFY_OPT_OUT_REPLY = "opt_out_reply"
NOTIFY_HANDOFF = "handoff_requested"
# Passagem para o dono sem o contacto o ter pedido (falha da IA, pedido fora da tabela)
NOTIFY_HANDOFF_OTHER = "handoff_other"

_REPEAT_WINDOW = "-12 hours"

_SYSTEM_HANDOFF_REASONS = {
    "llm_failure": "A IA não conseguiu responder",
    "service_not_in_table": "Pediu um serviço fora da tabela",
    "service_not_in_table_insisted": "Insistiu num serviço fora da tabela",
    "ai_unsure": "A IA não soube responder e prometeu confirmar consigo",
}


def notify_owner(
    conn: sqlite3.Connection,
    *,
    user_id: int,
    lead_id: int,
    notification_type: str,
    body: Optional[str] = None,
    reopen: bool = False,
) -> bool:
    """Cria o aviso (não faz commit), no máximo um por contacto e tipo em 12 h.

    `reopen`: um facto novo (não uma repetição) volta a mostrar o aviso já lido dessa janela.
    """
    recent = conn.execute(
        """
        SELECT id FROM notifications
         WHERE user_id = ? AND lead_id = ? AND type = ?
           AND datetime(created_at) > datetime('now', ?)
         ORDER BY id DESC
         LIMIT 1
        """,
        (user_id, lead_id, notification_type, _REPEAT_WINDOW),
    ).fetchone()
    if recent:
        if not reopen:
            return False
        conn.execute("UPDATE notifications SET read = 0, body = ? WHERE id = ?", (body, recent[0]))
        return True
    conn.execute(
        "INSERT INTO notifications (user_id, lead_id, type, body) VALUES (?, ?, ?, ?)",
        (user_id, lead_id, notification_type, body),
    )
    return True


def notify_handoff(
    conn: sqlite3.Connection, *, user_id: int, lead_id: int, reason: Optional[str]
) -> bool:
    """Aviso de conversa passada para o dono, com a última mensagem do contacto (não faz commit)."""
    row = conn.execute(
        "SELECT body FROM messages WHERE lead_id = ? AND model = 'inbound' ORDER BY id DESC LIMIT 1",
        (lead_id,),
    ).fetchone()
    last_message = f": «{str(row[0])[:200]}»" if row and row[0] else ""
    system_reason = _SYSTEM_HANDOFF_REASONS.get(reason or "")
    return notify_owner(
        conn,
        user_id=user_id,
        lead_id=lead_id,
        notification_type=NOTIFY_HANDOFF_OTHER if system_reason else NOTIFY_HANDOFF,
        body=f"{system_reason or 'Pediu para falar com uma pessoa'}{last_message}",
    )


def dismiss_notifications(
    conn: sqlite3.Connection, *, user_id: int, lead_id: int, types: tuple[str, ...]
) -> None:
    """Marca como lidos os avisos destes tipos que já ficaram resolvidos (não faz commit)."""
    placeholders = ",".join("?" for _ in types)
    conn.execute(
        f"UPDATE notifications SET read = 1 WHERE user_id = ? AND lead_id = ? AND type IN ({placeholders})",
        (user_id, lead_id, *types),
    )
