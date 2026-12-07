"""Textos que o painel da página Follow-ups mostra ao operador: mensagem regenerada e recusas."""
import json
import os
import sqlite3
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi import HTTPException

from models import ScheduledMessagePayload
from routes.leads import pause_followup, regenerate_followup_message, resume_followup, update_scheduled_message
from security_core import CurrentUser


def _current_user() -> CurrentUser:
    return CurrentUser(id=11, email="x@example.com", token="t", entitlements={"limits": {}})


def _fake_openai(reply):
    """Módulo `openai` com a resposta dada (ou a exceção, se for uma)."""

    class _OpenAI:
        def __init__(self, **_kwargs):
            self.chat = types.SimpleNamespace(completions=types.SimpleNamespace(create=self._create))

        def _create(self, **_kwargs):
            if isinstance(reply, Exception):
                raise reply
            message = types.SimpleNamespace(content=reply)
            return types.SimpleNamespace(choices=[types.SimpleNamespace(message=message)])

    return types.SimpleNamespace(OpenAI=_OpenAI)


class FollowupPanelRoutesTest(unittest.TestCase):
    def setUp(self):
        fd, self.db_path = tempfile.mkstemp(suffix="_followup_panel.db")
        os.close(fd)
        self.connections: list[sqlite3.Connection] = []
        conn = self._connect()
        conn.executescript(
            """
            CREATE TABLE leads (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                companyName TEXT,
                contactName TEXT,
                category TEXT DEFAULT 'follow-up',
                bot_disabled INTEGER DEFAULT 0,
                agent_type TEXT DEFAULT 'agent_1',
                followup_contract TEXT,
                followup_status TEXT,
                next_followup_at DATETIME,
                lastMovement DATETIME DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE contact_opt_outs (id INTEGER PRIMARY KEY, user_id INTEGER, phone_digits TEXT, revoked_at DATETIME);

            CREATE TABLE prospection_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT, lead_id INTEGER, channel TEXT, message_id INTEGER,
                action TEXT, notes TEXT, user_id INTEGER
            );
            """
        )
        conn.close()
        for patcher in (
            patch("routes.leads.get_connection", side_effect=self._connect),
            patch("routes.leads.fetch_core_ai_profile", return_value={}),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def tearDown(self):
        # As rotas que usam `with get_connection()` não fecham a conexão, e o Windows não apaga um ficheiro aberto.
        for conn in self.connections:
            conn.close()
        os.remove(self.db_path)

    def _connect(self):
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        self.connections.append(conn)
        return conn

    def _lead(self, status="active"):
        conn = self._connect()
        contract = {"status": status, "attempts": 1, "max_attempts": 4, "followup_goal": "advance_closing", "outcome": "hot"}
        cur = conn.execute(
            "INSERT INTO leads (user_id, contactName, followup_contract, followup_status) VALUES (11, 'Rosa Lima', ?, ?)",
            (json.dumps(contract), status),
        )
        conn.commit()
        conn.close()
        return int(cur.lastrowid)

    def _regenerate(self, reply, *, api_key="k"):
        lead_id = self._lead()
        with patch.dict(sys.modules, {"openai": _fake_openai(reply)}), patch.dict(os.environ, {"OPENAI_API_KEY": api_key}):
            result = regenerate_followup_message(lead_id, current_user=_current_user())
        conn = self._connect()
        saved = json.loads(conn.execute("SELECT followup_contract FROM leads WHERE id = ?", (lead_id,)).fetchone()[0])
        conn.close()
        self.assertNotIn("scheduled_message", saved, "regenerar não grava nada")
        return result

    def test_regenerate_returns_what_the_ai_wrote(self):
        result = self._regenerate("  Oi, Rosa! Vamos fechar?  ")
        self.assertEqual((result["content"], result["generated"]), ("Oi, Rosa! Vamos fechar?", True))

    def test_regenerate_without_ai_uses_a_text_the_contact_can_read(self):
        for name, reply, api_key in (
            ("sem chave", "ignorado", ""),
            ("falha", RuntimeError("limite"), "k"),
            ("vazio", "   ", "k"),
            ("sem conteúdo", None, "k"),
        ):
            with self.subTest(name):
                result = self._regenerate(reply, api_key=api_key)
                self.assertFalse(result["generated"])
                self.assertTrue(result["content"].startswith("Oi Rosa!"))
                self.assertNotIn("_", result["content"])

    def test_refusals_do_not_show_internal_status(self):
        for route, status in ((pause_followup, "paused"), (pause_followup, "closed"), (resume_followup, "active"), (resume_followup, "closed")):
            with self.subTest(route=route.__name__, status=status):
                lead_id = self._lead(status)
                with self.assertRaises(HTTPException) as exc_ctx:
                    route(lead_id, current_user=_current_user())
                self.assertEqual(exc_ctx.exception.status_code, 409)
                self.assertNotIn(status, exc_ctx.exception.detail)
                self.assertNotIn("status", exc_ctx.exception.detail)

    def test_saving_a_message_with_placeholders_is_refused(self):
        lead_id = self._lead()
        with self.assertRaises(HTTPException) as exc_ctx:
            update_scheduled_message(lead_id, ScheduledMessagePayload(content="Oi {{nome_lead}}, tudo bem?"), current_user=_current_user())
        self.assertEqual(exc_ctx.exception.status_code, 422)
        self.assertIn("{{ }}", exc_ctx.exception.detail)
        conn = self._connect()
        saved = json.loads(conn.execute("SELECT followup_contract FROM leads WHERE id = ?", (lead_id,)).fetchone()[0])
        self.assertNotIn("scheduled_message", saved)

        result = update_scheduled_message(lead_id, ScheduledMessagePayload(content="Oi Rosa, tudo bem?"), current_user=_current_user())
        self.assertEqual(result["scheduled_message"]["content"], "Oi Rosa, tudo bem?")
        self.assertTrue(result["scheduled_message"]["edited_by_user"])


if __name__ == "__main__":
    unittest.main()
