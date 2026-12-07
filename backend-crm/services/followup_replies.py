"""Resposta de quem está em follow-up, para a página Follow-ups mostrar o que o contato escreveu."""

from typing import Any, Dict, List, Optional, Sequence

from services.followup_state import STOP_HANDOFF_HUMAN

# Limite de variáveis por consulta nas versões antigas do SQLite: 999.
_CHUNK_SIZE = 500


def stopped_by_reply(status: Optional[str], contract: Optional[Dict[str, Any]]) -> bool:
    """`paused` cobre duas situações: o contato respondeu ou o bot foi desligado."""
    return status == "paused" and (contract or {}).get("stop_reason") != STOP_HANDOFF_HUMAN


def last_replies(conn, *, user_id: int, lead_ids: Sequence[int]) -> Dict[int, Dict[str, Any]]:
    """Última mensagem de WhatsApp recebida de cada lead; quem nunca escreveu fica de fora."""
    replies: Dict[int, Dict[str, Any]] = {}
    for start in range(0, len(lead_ids), _CHUNK_SIZE):
        chunk: List[int] = list(lead_ids[start : start + _CHUNK_SIZE])
        placeholders = ",".join("?" * len(chunk))
        rows = conn.execute(
            f"""
            SELECT lead_id, body, createdAt
              FROM (
                SELECT m.lead_id, m.body, m.createdAt,
                       ROW_NUMBER() OVER (
                           PARTITION BY m.lead_id ORDER BY datetime(m.createdAt) DESC, m.id DESC
                       ) AS position
                  FROM messages m
                  JOIN leads l ON l.id = m.lead_id
                 WHERE l.user_id = ?
                   AND m.lead_id IN ({placeholders})
                   AND m.channel = 'whatsapp'
                   AND m.model = 'inbound'
              )
             WHERE position = 1
            """,
            [user_id, *chunk],
        ).fetchall()
        for row in rows:
            replies[int(row["lead_id"])] = {
                "body": row["body"],
                "createdAt": str(row["createdAt"] or "").replace(" ", "T"),
            }
    return replies
