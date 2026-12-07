"""Opt-out: quem pediu para não receber mensagens automáticas.

O registo vive em `contact_opt_outs`, por conta e telefone, e não em `leads.bot_disabled`:
follow-ups, resultados de reunião e cancelamentos voltam a ligar o bot. Só a revogação
(o dono reativa o bot no cartão do contacto) volta a permitir envios.

A deteção é uma regra fixa e restrita. Formulações livres ficam para a IA.
"""

from __future__ import annotations

import re
import sqlite3
import unicodedata
from typing import Optional

from services.whatsapp_inbound.phone import normalize_phone

CONFIRMATION_TEXT = (
    "Entendido! Removemos este número da nossa lista e não enviaremos mais mensagens. "
    "Se quiser retomar, é só responder aqui."
)

# Uma frase inteira igual a uma destas palavras (com ou sem cortesia à volta)
_STOP_WORDS = {"parar", "pare", "stop", "sair", "descadastrar"}

_COURTESY = r"(?:por favor|pfv|pf|obrigad[oa])"

# Pedidos explícitos dentro de uma frase (texto já sem acentos e em minúsculas).
# Os que terminam em `$` só valem se a frase acabar ali: "pare de me mandar áudio" e
# "não me contactem antes das 10h" não são opt-out.
_EXPLICIT_PATTERNS = tuple(
    re.compile(p)
    for p in (
        r"\bnao quero (?:mais )?receber (?:mais )?(?:mensagens|mensagem|msgs?)\b(?! (?:de|do|da|sobre|com) )",
        r"\bnao quero mais (?:mensagens|msgs)\b(?! (?:de|do|da|sobre|com) )",
        r"\b(?:pare|parem|para) de (?:me )?(?:enviar|mandar|escrever)(?: mais)?(?: (?:mensagens|mensagem|msgs?))?$",
        r"\bnao me (?:mande|mandem|envie|enviem|escreva|escrevam) mais(?: (?:mensagens|nada))?$",
        r"\b(?:remover|removam|remova|retirar|retirem|retire|apagar|apaguem|apague|excluir|excluam|exclua)"
        r" (?:o )?meu (?:numero|contacto|contato)\b",
        r"\bnao me (?:contacte|contactem|contate|contatem)(?: mais)?$",
    )
)


def _sentences(text: str) -> list[str]:
    plain = unicodedata.normalize("NFKD", text or "")
    plain = "".join(c for c in plain if not unicodedata.combining(c)).lower()
    plain = re.sub(r"^\s*\[audio\]:", " ", plain)
    sentences = []
    for raw in re.split(r"[.!?;\n]+", plain):
        words = " ".join(re.sub(r"[^a-z0-9 ]+", " ", raw).split())
        words = re.sub(rf"^(?:{_COURTESY} )+|(?: {_COURTESY})+$", "", words)
        if words:
            sentences.append(words)
    return sentences


def detect_opt_out(text: Optional[str]) -> bool:
    return any(
        sentence in _STOP_WORDS or any(p.search(sentence) for p in _EXPLICIT_PATTERNS)
        for sentence in _sentences(text or "")
    )


def _digits(phone: Optional[str]) -> str:
    return re.sub(r"\D+", "", normalize_phone(phone) or str(phone or ""))


def _same_number(a: str, b: str) -> bool:
    """Iguais, ou um é o fim do outro (contacto gravado sem indicativo do país)."""
    short, long = sorted((a, b), key=len)
    return a == b or (len(short) >= 9 and long.endswith(short))


def _active_ids(conn: sqlite3.Connection, user_id: int, phone: Optional[str]) -> list[int]:
    digits = _digits(phone)
    if not digits:
        return []
    rows = conn.execute(
        "SELECT id, phone_digits FROM contact_opt_outs WHERE user_id = ? AND revoked_at IS NULL",
        (user_id,),
    ).fetchall()
    return [int(r[0]) for r in rows if _same_number(str(r[1]), digits)]


def is_opted_out(conn: sqlite3.Connection, user_id: int, phone: Optional[str]) -> bool:
    return bool(_active_ids(conn, user_id, phone))


def opted_out_since(conn: sqlite3.Connection, user_id: int, phone: Optional[str]) -> Optional[str]:
    """Data (UTC) do pedido de paragem em vigor mais antigo do número, ou None."""
    ids = _active_ids(conn, user_id, phone)
    if not ids:
        return None
    placeholders = ",".join("?" for _ in ids)
    row = conn.execute(
        f"SELECT MIN(created_at) FROM contact_opt_outs WHERE id IN ({placeholders})", ids
    ).fetchone()
    return str(row[0])


def can_send_automatically(
    conn: sqlite3.Connection, user_id: int, phone: Optional[str], *, lead_id: Optional[int] = None
) -> bool:
    """Pergunta de todos os envios automáticos: verifica o destino e o telefone do contacto.

    Os dois contam porque o telefone de uma tarefa nem sempre é o gravado no contacto.
    """
    if is_opted_out(conn, user_id, phone):
        return False
    if lead_id is None:
        return True
    row = conn.execute(
        "SELECT phone FROM leads WHERE id = ? AND user_id = ?", (lead_id, user_id)
    ).fetchone()
    return not (row and is_opted_out(conn, user_id, row[0]))


def lead_is_opted_out(conn: sqlite3.Connection, user_id: int, lead_id: int) -> bool:
    """O telefone do contacto tem um pedido de paragem em vigor.

    Quem arranca um follow-up (e com ele volta a ligar o bot) pergunta aqui primeiro.
    """
    if not conn.execute(
        "SELECT 1 FROM contact_opt_outs WHERE user_id = ? AND revoked_at IS NULL LIMIT 1", (user_id,)
    ).fetchone():
        return False
    return not can_send_automatically(conn, user_id, None, lead_id=lead_id)


def register_opt_out(
    conn: sqlite3.Connection,
    *,
    user_id: int,
    phone: Optional[str],
    source: str,
    message_id: Optional[str] = None,
) -> bool:
    """Regista o pedido (não faz commit). Devolve False se já estava registado."""
    digits = _digits(phone)
    if not digits or _active_ids(conn, user_id, phone):
        return False
    conn.execute(
        "INSERT INTO contact_opt_outs (user_id, phone_digits, source, message_id) VALUES (?, ?, ?, ?)",
        (user_id, digits, source, message_id),
    )
    return True


def revoke_opt_out(conn: sqlite3.Connection, *, user_id: int, phone: Optional[str]) -> int:
    """Volta a permitir envios para o número (não faz commit). Devolve quantos registos revogou."""
    ids = _active_ids(conn, user_id, phone)
    for opt_out_id in ids:
        conn.execute(
            "UPDATE contact_opt_outs SET revoked_at = CURRENT_TIMESTAMP WHERE id = ?", (opt_out_id,)
        )
    return len(ids)
