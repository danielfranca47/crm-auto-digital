"""Histórico de prospecção: os envios feitos a empresas, para a página Pesquisa e o app Gerador de Leads.

`prospection_logs` guarda todo o tipo de evento do lead (decisões da IA, mudanças de etapa,
follow-ups...). A lista e o resumo leem as mesmas linhas (`_visible_sql`), para os números baterem:

- enviado: `manual_outbound`, ou `sent` com mensagem;
- falhou: último `failed` de um envio (o Agente Local grava um por tentativa);
- na fila: último `queued` de uma mensagem que ainda tem um job por concluir, mesmo que uma
  tentativa já tenha falhado.

"Com mensagem" (`message_id`) separa a prospecção das mensagens do bot, que usam o mesmo tipo de job
(`whatsapp.send.local`) mas não têm linha em `messages`.
"""

import json
from typing import Any, Dict, List, Optional, Set, Tuple

from database import get_connection
from services.jobs_service import (
    JOB_STATUS_IN_PROGRESS,
    JOB_STATUS_PENDING,
    TYPE_EMAIL_SEND_COLD,
    TYPE_WHATSAPP_SEND,
    expand_type_variants,
)

_CHANNEL_BY_JOB_TYPE = {
    **{job_type: "whatsapp" for job_type in expand_type_variants(TYPE_WHATSAPP_SEND)},
    **{job_type: "email" for job_type in expand_type_variants(TYPE_EMAIL_SEND_COLD)},
}


def _as_int(value: Any) -> Optional[int]:
    try:
        return int(value)
    except (TypeError, ValueError):
        return None


def _open_messages(conn, user_id: int) -> Set[Tuple[int, str, int]]:
    """(lead, canal, mensagem) dos jobs de prospecção por concluir."""
    job_types = list(_CHANNEL_BY_JOB_TYPE)
    placeholders = ",".join("?" * len(job_types))
    rows = conn.execute(
        f"""
        SELECT type, payload
          FROM jobs
         WHERE user_id = ?
           AND status IN (?, ?)
           AND type IN ({placeholders})
        """,
        [user_id, JOB_STATUS_PENDING, JOB_STATUS_IN_PROGRESS, *job_types],
    ).fetchall()

    open_messages: Set[Tuple[int, str, int]] = set()
    for row in rows:
        try:
            payload = json.loads(row["payload"] or "{}")
        except ValueError:
            continue
        if not isinstance(payload, dict):
            continue
        lead_id = _as_int(payload.get("lead_id"))
        message_id = _as_int(payload.get("message_id"))
        if lead_id is not None and message_id is not None:
            open_messages.add((lead_id, _CHANNEL_BY_JOB_TYPE[row["type"]], message_id))
    return open_messages


def _open_sends(conn, user_id: int) -> Tuple[List[int], List[int]]:
    """Ids dos `queued` por concluir e dos últimos eventos depois deles (tentativas que vão repetir-se)."""
    open_messages = _open_messages(conn, user_id)
    if not open_messages:
        return [], []
    rows = conn.execute(
        """
        SELECT lead_id, channel, message_id,
               MAX(id) AS last_id,
               MAX(CASE WHEN action = 'queued' THEN id END) AS queued_id
          FROM prospection_logs
         WHERE user_id = ?
           AND action IN ('queued', 'sent', 'failed')
           AND message_id IS NOT NULL
         GROUP BY lead_id, channel, message_id
        """,
        (user_id,),
    ).fetchall()
    still_open = [
        row
        for row in rows
        if row["queued_id"] and (row["lead_id"], row["channel"], row["message_id"]) in open_messages
    ]
    return (
        [row["queued_id"] for row in still_open],
        [row["last_id"] for row in still_open if row["last_id"] != row["queued_id"]],
    )


def _visible_sql(conn, user_id: int) -> Tuple[str, List[Any]]:
    """CTE `visible(id, status)` com uma linha por envio, e os parâmetros dela."""
    queued_ids, retrying_ids = _open_sends(conn, user_id)
    queued = ",".join("?" * len(queued_ids))
    retrying = ",".join("?" * len(retrying_ids))
    sql = f"""
        WITH sends AS (
            SELECT id, action,
                   LEAD(action) OVER (PARTITION BY lead_id, channel, message_id ORDER BY id) AS next_action
              FROM prospection_logs
             WHERE user_id = ?
               AND action IN ('queued', 'sent', 'failed')
               AND message_id IS NOT NULL
        ),
        visible AS (
            SELECT id, 'sent' AS status FROM sends WHERE action = 'sent'
            UNION ALL
            SELECT id, 'sent' FROM prospection_logs WHERE user_id = ? AND action = 'manual_outbound'
            UNION ALL
            SELECT id, 'failed' FROM sends
             WHERE action = 'failed'
               AND (next_action = 'queued' OR (next_action IS NULL AND id NOT IN ({retrying})))
            UNION ALL
            SELECT id, 'queued' FROM sends WHERE id IN ({queued})
        )
    """
    return sql, [user_id, user_id, *retrying_ids, *queued_ids]


def list_prospection_history(
    *,
    user_id: int,
    limit: int,
    offset: int = 0,
    channel: Optional[str] = None,
    status: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Envios de prospecção, do mais recente para o mais antigo."""
    with get_connection() as conn:
        visible_sql, params = _visible_sql(conn, user_id)
        params += [user_id, user_id]
        filters = ""
        if channel:
            filters += " AND pl.channel = ?"
            params.append(channel)
        if status:
            filters += " AND v.status = ?"
            params.append(status)

        rows = conn.execute(
            f"""
            {visible_sql}
            SELECT
                pl.id,
                pl.lead_id,
                pl.action,
                pl.channel,
                pl.notes,
                pl.createdAt AS created_at,
                COALESCE(
                    NULLIF(TRIM(l.companyName), ''), NULLIF(TRIM(l.contactName), ''), 'Lead'
                ) AS lead_name,
                l.phone,
                COALESCE(pl.email, CASE WHEN pl.channel = 'email' THEN l.email END) AS email
            FROM visible v
            JOIN prospection_logs pl ON pl.id = v.id
            LEFT JOIN leads l ON l.id = pl.lead_id AND l.user_id = ?
            WHERE pl.user_id = ? {filters}
            ORDER BY pl.createdAt DESC, pl.id DESC
            LIMIT ? OFFSET ?
            """,
            [*params, limit, offset],
        ).fetchall()

    return [
        {
            "id": r["id"],
            "lead_id": r["lead_id"],
            "lead_name": r["lead_name"],
            "phone": r["phone"] or "",
            "email": r["email"] or "",
            "channel": r["channel"] or "",
            "action": r["action"],
            "notes": r["notes"] or "",
            "created_at": str(r["created_at"]).replace(" ", "T") if r["created_at"] else "",
        }
        for r in rows
    ]


def get_prospection_summary(*, user_id: int, channel: Optional[str] = None) -> Dict[str, int]:
    """Contagens exatas das mesmas linhas que `list_prospection_history` devolve."""
    with get_connection() as conn:
        visible_sql, params = _visible_sql(conn, user_id)
        params.append(user_id)
        channel_sql = ""
        if channel:
            channel_sql = "AND pl.channel = ?"
            params.append(channel)
        rows = conn.execute(
            f"""
            {visible_sql}
            SELECT v.status, COUNT(*) AS total
              FROM visible v
              JOIN prospection_logs pl ON pl.id = v.id
             WHERE pl.user_id = ? {channel_sql}
             GROUP BY v.status
            """,
            params,
        ).fetchall()

    return {"sent": 0, "failed": 0, "queued": 0, **{row["status"]: row["total"] for row in rows}}
