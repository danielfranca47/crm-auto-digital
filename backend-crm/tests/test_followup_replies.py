import json
import os
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from routes.leads import list_active_followups
from security_core import CurrentUser
from services import followup_replies
from services.followup_replies import last_replies

USER_ID = 11
OTHER_USER_ID = 22


def _current_user() -> CurrentUser:
    return CurrentUser(id=USER_ID, email="x@example.com", token="t", entitlements={"limits": {}})


class FollowupRepliesTest(unittest.TestCase):
    def setUp(self):
        fd, self.db_path = tempfile.mkstemp(suffix="_followup_replies.db")
        os.close(fd)
        self.conn = sqlite3.connect(self.db_path)
        self.conn.row_factory = sqlite3.Row
        self.conn.executescript(
            """
            CREATE TABLE leads (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                companyName TEXT,
                contactName TEXT,
                phone TEXT,
                category TEXT DEFAULT 'follow-up',
                bot_disabled INTEGER DEFAULT 0,
                agent_type TEXT DEFAULT 'agent_1',
                followup_contract TEXT,
                followup_status TEXT,
                next_followup_at DATETIME,
                is_playground INTEGER DEFAULT 0,
                createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
                lastMovement DATETIME DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                lead_id INTEGER NOT NULL,
                channel TEXT NOT NULL DEFAULT 'whatsapp',
                subject TEXT,
                body TEXT NOT NULL,
                model TEXT,
                createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
            );
            """
        )

    def tearDown(self):
        self.conn.close()
        os.remove(self.db_path)

    def _lead(self, *, status="paused", stop_reason="inbound_reply", user_id=USER_ID, mirror=True) -> int:
        contract = {"status": status, "stop_reason": stop_reason, "attempts": 1, "max_attempts": 4}
        cur = self.conn.execute(
            "INSERT INTO leads (user_id, followup_contract, followup_status) VALUES (?, ?, ?)",
            (user_id, json.dumps(contract), status if mirror else None),
        )
        self.conn.commit()
        return int(cur.lastrowid)

    def _message(self, lead_id, body, at, *, model="inbound", channel="whatsapp"):
        self.conn.execute(
            "INSERT INTO messages (lead_id, body, model, channel, createdAt) VALUES (?, ?, ?, ?, ?)",
            (lead_id, body, model, channel, at),
        )
        self.conn.commit()

    def _list(self):
        with patch("routes.leads.get_connection", return_value=self.conn):
            return {item["id"]: item for item in list_active_followups(current_user=_current_user())}

    def test_list_brings_the_latest_inbound_message_of_who_replied(self):
        lead_id = self._lead()
        self._message(lead_id, "Antiga", "2026-11-30 10:00:00")
        self._message(lead_id, "Consegue parcelar?", "2026-12-01 12:30:00")
        self._message(lead_id, "Resposta do bot", "2026-12-01 12:31:00", model="outbound")
        self._message(lead_id, "Rascunho da IA", "2026-12-01 12:32:00", model="gpt-4o-mini")
        self._message(lead_id, "E-mail recebido", "2026-12-01 12:33:00", channel="email")
        self.assertEqual(
            self._list()[lead_id]["last_reply"],
            {"body": "Consegue parcelar?", "createdAt": "2026-12-01T12:30:00"},
        )

    def test_latest_is_by_date_and_not_by_insertion_order(self):
        # O registo manual de conversas antigas grava depois mensagens com datas anteriores.
        lead_id = self._lead()
        self._message(lead_id, "Mais recente", "2026-12-01 12:30:00")
        self._message(lead_id, "Registada depois", "2026-11-01T09:00:00+00:00")
        self.assertEqual(self._list()[lead_id]["last_reply"]["body"], "Mais recente")

    def test_same_second_uses_the_last_one_saved(self):
        lead_id = self._lead()
        self._message(lead_id, "Primeira", "2026-12-01 12:30:00")
        self._message(lead_id, "Segunda", "2026-12-01 12:30:00")
        self.assertEqual(self._list()[lead_id]["last_reply"]["body"], "Segunda")

    def test_only_who_replied_gets_a_reply(self):
        situations = {
            "active": self._lead(status="active", stop_reason=None),
            "manually_paused": self._lead(status="manually_paused", stop_reason=None),
            "handoff": self._lead(stop_reason="handoff_human"),
        }
        for lead_id in situations.values():
            self._message(lead_id, "Mensagem", "2026-12-01 12:30:00")
        never_wrote = self._lead()
        items = self._list()
        for name, lead_id in {**situations, "never_wrote": never_wrote}.items():
            with self.subTest(name):
                self.assertIsNone(items[lead_id]["last_reply"])

    def test_status_comes_from_the_contract_when_the_column_is_empty(self):
        lead_id = self._lead(mirror=False)
        self._message(lead_id, "Oi", "2026-12-01 12:30:00")
        self.assertEqual(self._list()[lead_id]["last_reply"]["body"], "Oi")

    def test_lead_without_followup_has_no_reply(self):
        cur = self.conn.execute("INSERT INTO leads (user_id) VALUES (?)", (USER_ID,))
        self.conn.commit()
        self._message(int(cur.lastrowid), "Oi", "2026-12-01 12:30:00")
        self.assertIsNone(self._list()[int(cur.lastrowid)]["last_reply"])

    def test_messages_of_another_account_stay_out(self):
        other = self._lead(user_id=OTHER_USER_ID)
        self._message(other, "De outra conta", "2026-12-01 12:30:00")
        self.assertEqual(last_replies(self.conn, user_id=USER_ID, lead_ids=[other]), {})
        self.assertNotIn(other, self._list())

    def test_more_leads_than_one_query_takes(self):
        lead_ids = [self._lead() for _ in range(7)]
        for lead_id in lead_ids:
            self._message(lead_id, f"Resposta {lead_id}", "2026-12-01 12:30:00")
        with patch.object(followup_replies, "_CHUNK_SIZE", 3):
            items = self._list()
        self.assertEqual([items[i]["last_reply"]["body"] for i in lead_ids], [f"Resposta {i}" for i in lead_ids])


if __name__ == "__main__":
    unittest.main()
