import importlib.util
import json
import os
import sys
import tempfile
import unittest
from datetime import datetime, timedelta
from unittest import mock

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, PROJECT_ROOT)

import database
from database import get_connection, init_db

HANDLER_PATH = os.path.join(PROJECT_ROOT, "services", "whatsapp_inbound", "inbound_handler.py")
spec = importlib.util.spec_from_file_location("inbound_handler_opt_out", HANDLER_PATH)
inbound_handler = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = inbound_handler
spec.loader.exec_module(inbound_handler)

from models import BotResumeModePayload
from routes import bot_pause, playground
from security_core import CurrentUser
from services.opt_out import CONFIRMATION_TEXT, is_opted_out, register_opt_out, revoke_opt_out

USER_ID = 123
PHONE = "+351912345678"


class DummyBundle:
    ai_profile = {"template_key": "hybrid_scheduler"}
    playbook = {"template_key": "hybrid_scheduler"}
    metadata = {"ai_profile_status": "ok"}


class OptOutInboundTest(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        os.environ["CRM_WHATSAPP_STUB"] = "1"
        os.environ["CRM_STUB_USER_ID"] = str(USER_ID)
        database.DB_PATH = os.path.join(self.temp_dir.name, "crm-test.db")
        init_db()
        inbound_handler.build_context_bundle_from_inbound = lambda _event: DummyBundle()
        self.ai_profile = {"meeting_management_enabled": True}
        patches = [
            mock.patch.object(inbound_handler, "send_whatsapp_direct", return_value=True),
            mock.patch.object(inbound_handler, "fetch_core_ai_profile_resolve", side_effect=lambda _uid: self.ai_profile),
        ]
        self.send, _ = [p.start() for p in patches]
        self.addCleanup(mock.patch.stopall)
        self._count = 0

    def tearDown(self):
        self.temp_dir.cleanup()
        for key in ("CRM_WHATSAPP_STUB", "CRM_STUB_USER_ID"):
            os.environ.pop(key, None)

    def _inbound(self, text, message_id=None, **extra):
        self._count += 1
        return inbound_handler.handle_inbound(
            {
                "instance_id": "inst-1",
                "from": PHONE,
                "message_text": text,
                "message_id": message_id or f"msg-{self._count}",
                "timestamp": "2026-01-01T10:00:00",
                "provider": "uazapi",
                **extra,
            }
        )

    def _rows(self, sql, params=()):
        with get_connection() as conn:
            return [dict(r) for r in conn.execute(sql, params).fetchall()]

    def _execute(self, sql, params=()):
        with get_connection() as conn:
            conn.execute(sql, params)
            conn.commit()

    def _lead(self):
        return self._rows("SELECT * FROM leads WHERE user_id = ?", (USER_ID,))[0]

    def _notifications(self):
        return self._rows("SELECT type, body FROM notifications ORDER BY id")

    def _pending_jobs(self):
        return self._rows("SELECT type FROM jobs WHERE status = 'pending'")

    def _add_lead(self, phone, *, reason=None, category="qualification"):
        with get_connection() as conn:
            cur = conn.execute(
                "INSERT INTO leads (user_id, companyName, contactName, phone, category, bot_disabled, bot_disabled_reason) "
                "VALUES (?, 'x', 'Outro', ?, ?, ?, ?)",
                (USER_ID, phone, category, 1 if reason else 0, reason),
            )
            conn.commit()
            return cur.lastrowid

    def _bot(self, lead_id):
        row = self._rows("SELECT bot_disabled, bot_disabled_reason FROM leads WHERE id = ?", (lead_id,))[0]
        return row["bot_disabled"], row["bot_disabled_reason"]

    def _user(self):
        return CurrentUser(id=USER_ID, email="dono@example.test", token="t", entitlements={})

    def _pause(self):
        bot_pause.pause_all_bots(current_user=self._user())

    def _resume(self, mode):
        result = bot_pause.resume_all_bots(BotResumeModePayload(mode=mode), current_user=self._user())
        return result["resumed_count"], result["skipped_opt_out_count"]

    def test_resume_all_leaves_out_who_asked_to_stop(self):
        self._inbound("PARAR")
        opted_out = self._lead()["id"]
        manual = self._add_lead("+351911111111", reason="manual_disable")

        self.assertEqual(self._resume("all"), (1, 1))
        self.assertEqual(self._bot(opted_out), (1, "opt_out"))
        self.assertEqual(self._bot(manual), (0, None))

    def test_resume_counts_a_request_made_during_the_pause(self):
        self._inbound("Olá")
        opted_out = self._lead()["id"]
        other = self._add_lead("+351911111111")
        self._pause()
        self._inbound("parar")

        self.assertEqual(self._resume("previously_paused"), (1, 1))
        self.assertEqual(self._bot(opted_out), (1, "opt_out"))
        self.assertEqual(self._bot(other), (0, None))

    def test_resume_checks_the_number_and_not_the_reason(self):
        self._inbound("PARAR")
        # Mesmo número noutro cartão, sem indicativo, parado só pela pausa geral
        same_number = self._add_lead("912345678")
        self._pause()

        self.assertEqual(self._resume("previously_paused"), (0, 2))
        self.assertEqual(self._bot(same_number), (1, "global_pause"))

    def test_contact_stays_silent_after_resume_all(self):
        self._inbound("PARAR")
        self._resume("all")
        self.send.reset_mock()

        result = self._inbound("Qual é o horário?")

        self.assertEqual(result["reason"], "opted_out")
        self.send.assert_not_called()
        self.assertEqual(self._pending_jobs(), [])
        self.assertEqual(self._notifications()[-1]["type"], "opt_out_reply")

    def test_resume_turns_on_a_revoked_request_and_ignores_inactive_or_foreign_ones(self):
        self._inbound("PARAR")
        revoked = self._lead()["id"]
        client = self._add_lead("+351922222222", reason="opt_out", category="client-list")
        foreign = self._add_lead("+351933333333", reason="manual_disable")
        with get_connection() as conn:
            revoke_opt_out(conn, user_id=USER_ID, phone=PHONE)
            register_opt_out(conn, user_id=USER_ID, phone="+351922222222", source="rule")
            register_opt_out(conn, user_id=USER_ID + 1, phone="+351933333333", source="rule")
            conn.commit()

        self.assertEqual(self._resume("all"), (2, 0))
        self.assertEqual([self._bot(i)[0] for i in (revoked, foreign, client)], [0, 0, 1])

    def test_playground_route_stays_silent_after_the_request(self):
        mock.patch.object(playground, "fetch_core_ai_profile_by_id", return_value={"agent_mode": "consultivo"}).start()
        mock.patch("services.plan_gates.check_playground_limit").start()
        first = playground.playground_chat(
            playground.PlaygroundChatRequest(ai_profile_id=1, message="PARAR", reset=True), current_user=self._user()
        )
        self.assertEqual((first.message_to_send, first.next_action), (CONFIRMATION_TEXT, "reply"))

        for text in ("Qual é o horário?", "PARAR"):
            later = playground.playground_chat(
                playground.PlaygroundChatRequest(ai_profile_id=1, message=text, lead_id=first.lead_id),
                current_user=self._user(),
            )
            self.assertEqual((later.message_to_send, later.next_action), ("", "none"))

    def test_request_blocks_confirms_once_and_notifies(self):
        result = self._inbound("Não quero receber mais mensagens. PARAR")

        self.assertEqual(result["status"], "opted_out")
        self.send.assert_called_once_with("inst-1", PHONE, CONFIRMATION_TEXT)
        lead = self._lead()
        self.assertEqual((lead["bot_disabled"], lead["bot_disabled_reason"]), (1, "opt_out"))
        with get_connection() as conn:
            self.assertTrue(is_opted_out(conn, USER_ID, PHONE))
        self.assertEqual([n["type"] for n in self._notifications()], ["opt_out"])
        self.assertEqual(self._pending_jobs(), [])
        models = [r["model"] for r in self._rows("SELECT model FROM messages ORDER BY id")]
        self.assertEqual(models, ["inbound", "outbound"])

    def test_later_message_gets_no_reply_and_one_notification(self):
        self._inbound("PARAR")
        self._inbound("ok")
        result = self._inbound("PARAR")

        self.assertEqual(result["reason"], "opted_out")
        self.assertEqual(self.send.call_count, 1)
        self.assertEqual(self._pending_jobs(), [])
        self.assertEqual([n["type"] for n in self._notifications()], ["opt_out", "opt_out_reply"])

    def test_repeated_webhook_does_nothing_again(self):
        self._inbound("PARAR", message_id="same")
        result = self._inbound("PARAR", message_id="same")

        self.assertEqual(result["status"], "duplicate")
        self.assertEqual(self.send.call_count, 1)

    def test_pending_jobs_and_followup_are_cancelled(self):
        self._inbound("Olá")
        self.assertEqual(len(self._pending_jobs()), 1)
        lead_id = self._lead()["id"]
        self._execute(
            "INSERT INTO jobs (user_id, type, payload, status) VALUES (?, 'whatsapp.appointment.briefing', ?, 'pending')",
            (USER_ID, json.dumps({"lead_id": lead_id})),
        )
        self._execute(
            "UPDATE leads SET followup_contract = ?, followup_status = 'active' WHERE id = ?",
            (json.dumps({"followup_variant": "hybrid_scheduler", "status": "active"}), lead_id),
        )

        self._inbound("parar")

        self.assertEqual([j["type"] for j in self._pending_jobs()], ["whatsapp.appointment.briefing"])
        self.assertEqual(self._lead()["followup_status"], "closed")

    def test_upcoming_meeting_is_mentioned_to_the_owner(self):
        self._inbound("Olá")
        lead_id = self._lead()["id"]
        start = (datetime.utcnow() + timedelta(days=3)).replace(microsecond=0)
        self._execute(
            "INSERT INTO appointments (lead_id, title, start_at, end_at) VALUES (?, 'Sessão', ?, ?)",
            (lead_id, start.isoformat(), (start + timedelta(hours=1)).isoformat()),
        )
        self._execute(
            "UPDATE leads SET bot_disabled = 1, bot_disabled_reason = 'meeting_scheduled' WHERE id = ?", (lead_id,)
        )

        result = self._inbound("parar")

        self.assertTrue(result["confirmed"])
        self.assertIn(f"Tem marcação em {start:%d/%m}", self._notifications()[-1]["body"])

    def test_bot_off_records_and_notifies_without_confirming(self):
        self._inbound("Olá")
        self._execute("UPDATE leads SET bot_disabled = 1, bot_disabled_reason = 'handoff_requested'")

        result = self._inbound("parar")

        self.assertFalse(result["confirmed"])
        self.send.assert_not_called()
        self.assertEqual(self._lead()["bot_disabled_reason"], "opt_out")
        self.assertEqual([n["type"] for n in self._notifications()], ["opt_out"])

    def test_global_pause_records_without_confirming(self):
        self._execute(
            "INSERT INTO bot_global_pause_state (user_id, is_paused) VALUES (?, 1)", (USER_ID,)
        )

        result = self._inbound("parar")

        self.assertEqual(result["status"], "opted_out")
        self.assertFalse(result["confirmed"])
        self.send.assert_not_called()

    def test_normal_message_follows_the_usual_path(self):
        result = self._inbound("Qual é o vosso horário de atendimento?")

        self.assertNotEqual(result["status"], "opted_out")
        self.assertEqual(len(self._pending_jobs()), 1)

    def test_media_from_opted_out_contact_gets_no_fallback(self):
        self._inbound("parar")
        self.send.reset_mock()
        self.ai_profile = {"media_fallback": "continuar", "offer_pack": {"media_fallback_msg": "Não abre", "media_fallback": "continuar"}}

        result = self._inbound("", message_type="image")

        self.assertEqual(result["reason"], "opted_out")
        self.send.assert_not_called()

    def test_playground_mirrors_the_rule(self):
        self._execute(
            "INSERT INTO leads (user_id, companyName, contactName, phone) VALUES (?, 'x', 'Teste', '000')", (USER_ID,)
        )
        lead_id = self._lead()["id"]

        self.assertIsNone(playground._simulate_opt_out(lead_id, USER_ID, "qual o horário?"))
        reply, _ = playground._simulate_opt_out(lead_id, USER_ID, "PARAR")
        self.assertEqual(reply, CONFIRMATION_TEXT)
        reply, _ = playground._simulate_opt_out(lead_id, USER_ID, "ok?")
        self.assertIsNone(reply)
        playground._reset_sandbox_lead(lead_id, USER_ID)
        self.assertIsNone(playground._simulate_opt_out(lead_id, USER_ID, "olá"))


if __name__ == "__main__":
    unittest.main()
