"""Quem pediu para parar não ganha um follow-up novo nem vê o bot voltar a ligar-se."""

import os
import sys
import tempfile
import unittest
from unittest import mock

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, PROJECT_ROOT)

from fastapi import HTTPException

import database
from database import get_connection, init_db
from models import StartFollowupPayload
from routes import leads as leads_routes
from security_core import CurrentUser
from services import followup_state
from services.opt_out import register_opt_out

USER_ID = 123
PHONE = "+351912345678"


def _user() -> CurrentUser:
    return CurrentUser(
        id=USER_ID,
        email="x@example.com",
        token="t",
        entitlements={"products": [{"product_code": "crm", "status": "active"}], "limits": {}},
    )


class OptOutFollowupTest(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        database.DB_PATH = os.path.join(self.temp_dir.name, "crm-test.db")
        init_db()
        with get_connection() as conn:
            self.lead_id = conn.execute(
                "INSERT INTO leads (user_id, companyName, phone, category, agent_type, bot_disabled,"
                " bot_disabled_reason) VALUES (?, 'Contacto', ?, 'apresentation', 'agent_1', 1, 'opt_out')",
                (USER_ID, PHONE),
            ).lastrowid
            register_opt_out(conn, user_id=USER_ID, phone=PHONE, source="rule")
            conn.commit()

    def tearDown(self):
        self.temp_dir.cleanup()

    def _lead(self):
        with get_connection() as conn:
            return dict(conn.execute("SELECT * FROM leads WHERE id = ?", (self.lead_id,)).fetchone())

    def assertUntouched(self):
        lead = self._lead()
        self.assertEqual(lead["bot_disabled"], 1)
        self.assertEqual(lead["category"], "apresentation")
        self.assertNotEqual(lead["followup_status"], "active")

    def test_automatic_starts_are_refused(self):
        starts = {
            "inatividade": lambda conn: followup_state.start_followup_for_inactivity(
                conn, lead_id=self.lead_id, user_id=USER_ID, agent_type="agent_1"
            ),
            "check-in": lambda conn: followup_state.start_client_checkin_followup(
                conn, lead_id=self.lead_id, user_id=USER_ID
            ),
            "carrinho": lambda conn: followup_state.start_cart_recovery_followup(
                conn, lead_id=self.lead_id, user_id=USER_ID
            ),
        }
        for name, start in starts.items():
            with self.subTest(name):
                with get_connection() as conn:
                    result = start(conn)
                    conn.commit()
                self.assertEqual(result, {"started": False, "reason": "opted_out"})
                self.assertUntouched()

    def test_start_followup_route_answers_409(self):
        payload = StartFollowupPayload(
            lead_id=self.lead_id, agent_type="agent_1", meeting_or_session_happened="yes"
        )
        with self.assertRaises(HTTPException) as ctx:
            leads_routes.start_followup_transition(payload, current_user=_user())
        self.assertEqual(ctx.exception.status_code, 409)
        self.assertIn("pediu para não receber", ctx.exception.detail)
        self.assertUntouched()

    def test_resume_route_answers_409_even_with_the_bot_on(self):
        # Outro caminho (resultado de reunião, p. ex.) pode ter voltado a ligar o bot
        with get_connection() as conn:
            conn.execute(
                "UPDATE leads SET bot_disabled = 0, followup_status = 'paused', followup_contract = ? WHERE id = ?",
                ('{"followup_variant": "sdr_scheduler", "status": "paused", "attempts": 1, "max_attempts": 4}',
                 self.lead_id),
            )
            conn.commit()
        with mock.patch.object(leads_routes, "fetch_core_ai_profile", return_value={}):
            with self.assertRaises(HTTPException) as ctx:
                leads_routes.resume_followup(self.lead_id, current_user=_user())
        self.assertEqual(ctx.exception.status_code, 409)
        self.assertIn("pediu para não receber", ctx.exception.detail)
        self.assertEqual(self._lead()["followup_status"], "paused")


if __name__ == "__main__":
    unittest.main()
