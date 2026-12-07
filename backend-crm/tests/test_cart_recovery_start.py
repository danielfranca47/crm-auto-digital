"""Carrinho abandonado (Agente 02): quando começa e onde aparece."""
import json
import os
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from routes import executor as executor_routes
from routes.executor import MarkOutboundSentRequest, mark_outbound_sent
from routes.leads import list_active_followups
from security_core import CurrentUser
from services.followup_state import maybe_start_cart_recovery

USER_ID = 11
CART = {"followup_variant": "cart_recovery", "status": "active", "attempts": 1}

SCHEMA = """
CREATE TABLE leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    category TEXT,
    agent_type TEXT,
    bot_disabled INTEGER DEFAULT 0,
    followup_status TEXT,
    next_followup_at DATETIME,
    followup_contract TEXT,
    companyName TEXT,
    contactName TEXT,
    phone TEXT,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    lastMovement DATETIME DEFAULT CURRENT_TIMESTAMP,
    is_playground INTEGER DEFAULT 0
);
CREATE TABLE messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lead_id INTEGER,
    channel TEXT,
    subject TEXT,
    body TEXT,
    model TEXT,
    createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE outbound_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    job_id INTEGER NOT NULL,
    lead_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    phone TEXT NOT NULL,
    provider_message_id TEXT,
    in_reply_to_message_id TEXT,
    message_id INTEGER,
    status TEXT NOT NULL DEFAULT 'reserved'
);
CREATE TABLE jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    type TEXT NOT NULL,
    payload TEXT,
    status TEXT DEFAULT 'pending'
);
CREATE TABLE contact_opt_outs (id INTEGER PRIMARY KEY, user_id INTEGER, phone_digits TEXT, revoked_at DATETIME);

CREATE TABLE prospection_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lead_id INTEGER,
    channel TEXT,
    message_id INTEGER,
    action TEXT,
    notes TEXT,
    user_id INTEGER
);
"""


class CartRecoveryStartTest(unittest.TestCase):
    def setUp(self):
        fd, self.db_path = tempfile.mkstemp(suffix="_cart_recovery.db")
        os.close(fd)
        self.conns: list[sqlite3.Connection] = []
        self.conn = self._connect()
        self.conn.executescript(SCHEMA)
        self.conn.commit()

    def tearDown(self):
        # No Windows o ficheiro não se apaga com uma conexão aberta.
        for conn in self.conns:
            conn.close()
        os.remove(self.db_path)

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        self.conns.append(conn)
        return conn

    def _lead(self, *, agent_type="agent_2", category="closing", status=None, contract=None) -> int:
        cur = self.conn.execute(
            "INSERT INTO leads (user_id, category, agent_type, followup_status, followup_contract, phone) "
            "VALUES (?, ?, ?, ?, ?, '5511900000000')",
            (USER_ID, category, agent_type, status, json.dumps(contract) if contract else None),
        )
        self.conn.commit()
        return int(cur.lastrowid)

    def _followup(self, lead_id: int):
        row = self._connect().execute(
            "SELECT followup_contract, followup_status FROM leads WHERE id = ?", (lead_id,)
        ).fetchone()
        contract = json.loads(row["followup_contract"]) if row["followup_contract"] else None
        return contract, row["followup_status"]

    # ── Quando começa ──────────────────────────────────────────

    def test_agent_2_starts_unless_running_or_paused_by_the_operator(self):
        cases = [
            ("agent_2", None, None, True),
            # Respondeu ou acabou: um link novo recomeça do zero.
            ("agent_2", "paused", {**CART, "status": "paused"}, True),
            ("agent_2", "closed", {**CART, "status": "closed", "attempts": 3}, True),
            ("agent_2", "active", CART, False),
            # Pausado pelo operador: um link novo não desfaz a pausa.
            ("agent_2", "manually_paused", {**CART, "status": "manually_paused"}, False),
            ("agent_1", None, None, False),
            ("agent_3", None, None, False),
        ]
        for agent_type, status, contract, starts in cases:
            with self.subTest(agent_type=agent_type, status=status):
                lead_id = self._lead(agent_type=agent_type, status=status, contract=contract)
                result = maybe_start_cart_recovery(self.conn, lead_id=lead_id, user_id=USER_ID)
                self.conn.commit()
                self.assertEqual(result.get("started", False), starts, result)
                new_contract, new_status = self._followup(lead_id)
                if starts:
                    self.assertEqual(new_status, "active")
                    self.assertEqual(new_contract["followup_variant"], "cart_recovery")
                    self.assertEqual(new_contract["attempts"], 0)
                else:
                    self.assertEqual(new_status, status)
                    self.assertEqual(new_contract, contract)

    # ── Mensagem marcada como enviada ──────────────────────────

    def _outbound(self, lead_id: int, *, stored_part: str) -> int:
        job_id = self.conn.execute(
            "INSERT INTO jobs (user_id, type) VALUES (?, 'whatsapp.inbound.n8n')", (USER_ID,)
        ).lastrowid
        message_id = self.conn.execute(
            "INSERT INTO messages (lead_id, channel, body, model) VALUES (?, 'whatsapp', ?, 'outbound')",
            (lead_id, stored_part),
        ).lastrowid
        event_id = self.conn.execute(
            "INSERT INTO outbound_events (job_id, lead_id, user_id, phone, in_reply_to_message_id, message_id) "
            "VALUES (?, ?, ?, '5511900000000', 'wamid-1', ?)",
            (job_id, lead_id, USER_ID, message_id),
        ).lastrowid
        self.conn.commit()
        return int(event_id)

    def _mark_sent(self, event_id: int, **fields):
        with patch.object(executor_routes, "get_connection", side_effect=self._connect), patch.object(
            executor_routes, "fetch_core_ai_profile_resolve", return_value={}
        ):
            return mark_outbound_sent(event_id, MarkOutboundSentRequest(provider_message_id="pmid-1", **fields))

    def test_link_in_a_later_part_starts_the_cart(self):
        # O CRM guarda só a primeira parte; o link saiu noutra, e é o executor que o diz.
        lead_id = self._lead()
        result = self._mark_sent(self._outbound(lead_id, stored_part="Perfeito, Ana! Vou te mandar o acesso."), has_link=True)
        self.assertEqual(result["status"], "sent")
        contract, status = self._followup(lead_id)
        self.assertEqual(status, "active")
        self.assertEqual(contract["followup_variant"], "cart_recovery")

    def test_message_without_link_does_not_start_the_cart(self):
        lead_id = self._lead()
        self._mark_sent(self._outbound(lead_id, stored_part="Segue: https://loja.com.br"), has_link=False)
        self.assertEqual(self._followup(lead_id), (None, None))

    def test_previous_executor_without_has_link_reads_the_stored_part(self):
        with_link = self._lead()
        self._mark_sent(self._outbound(with_link, stored_part="Segue o link: https://pay.hotmart.com/X123"))
        self.assertEqual(self._followup(with_link)[1], "active")
        without_link = self._lead()
        self._mark_sent(self._outbound(without_link, stored_part="Perfeito, Ana! Vou te mandar o acesso."))
        self.assertEqual(self._followup(without_link), (None, None))

    # ── Página Follow-ups ──────────────────────────────────────

    def test_page_lists_cart_outside_followup_column_and_client_checkin(self):
        cases = [
            ("closing", "agent_2", "active", CART, True),
            ("apresentation", "agent_2", "active", CART, True),
            ("client-list", "agent_3", "active", {"followup_variant": "client_checkin", "status": "active"}, True),
            ("follow-up", "agent_1", "active", {"followup_variant": "sdr_scheduler", "status": "active"}, True),
            # Contrato de outra variante esquecido em Fechamento: fica de fora.
            ("closing", "agent_1", "active", {"followup_variant": "sdr_scheduler", "status": "active"}, False),
            ("client-list", "agent_3", "closed", {"followup_variant": "client_checkin", "status": "closed"}, False),
            ("qualification", "agent_2", "active", CART, False),
        ]
        expected = set()
        for category, agent_type, status, contract, listed in cases:
            lead_id = self._lead(agent_type=agent_type, category=category, status=status, contract=contract)
            if listed:
                expected.add(lead_id)
        user = CurrentUser(id=USER_ID, email="x@example.com", token="t", entitlements={"limits": {}})
        with patch("routes.leads.get_connection", side_effect=self._connect):
            items = list_active_followups(current_user=user)
        self.assertEqual({item["id"] for item in items}, expected)


if __name__ == "__main__":
    unittest.main()
