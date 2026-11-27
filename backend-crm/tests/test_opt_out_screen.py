"""O que o dono vê no ecrã: avisos no cartão e reativação de quem pediu para parar."""

import os
import sys
import tempfile
import unittest

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, PROJECT_ROOT)

from fastapi import HTTPException

import database
from database import get_connection, init_db
from models import BotDisabledUpdate
from routes import executor, leads, notifications
from security_core import CurrentUser
from services.opt_out import can_send_automatically
from services.opt_out_actions import apply_opt_out

USER_ID = 123
OTHER_USER_ID = 456
PHONE = "+351912345678"


class OptOutScreenTest(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        database.DB_PATH = os.path.join(self.temp_dir.name, "crm-test.db")
        init_db()
        self.lead_id = self._execute(
            "INSERT INTO leads (user_id, companyName, contactName, phone) VALUES (?, 'x', 'Contacto', ?)",
            (USER_ID, PHONE),
        )
        self.user = CurrentUser(id=USER_ID, email="dono@example.test", token="t", entitlements={})

    def tearDown(self):
        self.temp_dir.cleanup()

    def _execute(self, sql, params=()):
        with get_connection() as conn:
            cur = conn.execute(sql, params)
            conn.commit()
            return cur.lastrowid

    def _rows(self, sql, params=()):
        with get_connection() as conn:
            return [dict(r) for r in conn.execute(sql, params).fetchall()]

    def _lead(self):
        return self._rows("SELECT * FROM leads WHERE id = ?", (self.lead_id,))[0]

    def _opt_out(self, text="PARAR"):
        with get_connection() as conn:
            applied = apply_opt_out(
                conn, user_id=USER_ID, lead_id=self.lead_id, phone=PHONE, source="rule", message_text=text
            )
            conn.commit()
        return applied

    def _can_send(self):
        with get_connection() as conn:
            return can_send_automatically(conn, USER_ID, PHONE, lead_id=self.lead_id)

    def _handoff(self, reason="keyword_handoff", user_id=USER_ID):
        executor.log_handoff_requested(
            executor.HandoffRequestedLog(
                user_id=user_id,
                lead_id=self.lead_id,
                job_id=1,
                reason=reason,
                policy="keep_active_notify",
                identity_mode="human_agent",
            ),
            _="token",
        )

    def _set_bot(self, disabled, **extra):
        return leads.update_lead_bot_disabled(
            self.lead_id, BotDisabledUpdate(disabled=disabled, **extra), current_user=self.user
        )

    def _unread(self):
        return notifications.get_unread_notifications(user=self.user)

    def test_handoff_notifies_once_with_the_last_message(self):
        self._execute(
            "INSERT INTO messages (lead_id, channel, body, model) VALUES (?, 'whatsapp', 'Quero uma pessoa', 'inbound')",
            (self.lead_id,),
        )

        self._handoff()
        self._handoff()

        unread = self._unread()
        self.assertEqual([n["type"] for n in unread], ["handoff_requested"])
        self.assertEqual(unread[0]["body"], "Pediu para falar com uma pessoa: «Quero uma pessoa»")

    def test_handoff_not_asked_by_the_contact_is_not_labelled_as_a_request(self):
        self._handoff(reason="llm_failure")

        unread = self._unread()
        self.assertEqual([n["type"] for n in unread], ["handoff_other"])
        self.assertEqual(unread[0]["body"], "A IA não conseguiu responder")

    def test_handoff_of_a_lead_from_another_account_creates_no_notification(self):
        self._handoff(user_id=OTHER_USER_ID)

        self.assertEqual(self._rows("SELECT * FROM notifications"), [])

    def test_status_follows_the_record_even_with_the_bot_back_on(self):
        self.assertEqual(
            leads.get_lead_opt_out(self.lead_id, current_user=self.user), {"opted_out": False, "since": None}
        )
        self._opt_out()
        # Follow-ups e resultados de reunião voltam a ligar o bot sem apagar o pedido
        self._execute("UPDATE leads SET bot_disabled = 0, bot_disabled_reason = NULL")

        status = leads.get_lead_opt_out(self.lead_id, current_user=self.user)

        self.assertTrue(status["opted_out"])
        self.assertTrue(status["since"])

    def test_reactivating_without_confirmation_changes_nothing(self):
        self._opt_out()

        with self.assertRaises(HTTPException) as raised:
            self._set_bot(False, reason="manual_reactivate")

        self.assertEqual(raised.exception.status_code, 409)
        self.assertEqual((self._lead()["bot_disabled"], self._lead()["bot_disabled_reason"]), (1, "opt_out"))
        self.assertFalse(self._can_send())

    def test_confirmed_reactivation_revokes_and_clears_the_alerts(self):
        self._opt_out()

        self._set_bot(False, reason="manual_reactivate", revoke_opt_out=True)

        self.assertEqual(self._lead()["bot_disabled"], 0)
        self.assertTrue(self._can_send())
        self.assertEqual(self._unread(), [])

    def test_new_request_after_reactivation_shows_the_alert_again(self):
        self._opt_out()
        self._set_bot(False, revoke_opt_out=True)

        self.assertTrue(self._opt_out("stop"))

        unread = self._unread()
        self.assertEqual([n["type"] for n in unread], ["opt_out"])
        self.assertIn("«stop»", unread[0]["body"])
        self.assertEqual(len(self._rows("SELECT * FROM notifications")), 1)

    def test_only_the_card_button_revokes(self):
        self._opt_out()

        executor.set_lead_bot_disabled(self.lead_id, executor.BotDisabledRequest(disabled=False), _="token")
        self._set_bot(True, reason="manual_disable")

        self.assertFalse(self._can_send())

    def test_reactivating_a_normal_contact_needs_no_confirmation(self):
        self._set_bot(True, reason="manual_disable")

        self._set_bot(False, reason="manual_reactivate")

        self.assertEqual(self._lead()["bot_disabled"], 0)

    def test_lead_of_another_account_is_not_found(self):
        stranger = CurrentUser(id=OTHER_USER_ID, email="outro@example.test", token="t", entitlements={})

        for call in (
            lambda: leads.get_lead_opt_out(self.lead_id, current_user=stranger),
            lambda: leads.update_lead_bot_disabled(
                self.lead_id, BotDisabledUpdate(disabled=False), current_user=stranger
            ),
        ):
            with self.assertRaises(HTTPException) as raised:
                call()
            self.assertEqual(raised.exception.status_code, 404)


if __name__ == "__main__":
    unittest.main()
