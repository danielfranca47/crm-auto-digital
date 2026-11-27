"""Nada automático sai para quem pediu para parar: fila, reserva de envio e prospeção."""

import json
import os
import sys
import tempfile
import unittest
from datetime import datetime, timedelta

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, PROJECT_ROOT)

import database
from database import get_connection, init_db
from routes import executor
from services import jobs_service
from services.opt_out import register_opt_out, revoke_opt_out

USER_ID = 123
OTHER_USER_ID = 456
PHONE = "+351912345678"
OTHER_PHONE = "+351933333333"
OPERATOR_PHONE = "+351966666666"
BUSINESS_PHONE = "+351277000000"

# (tipo, payload extra) das tarefas que acabam numa mensagem automática
AUTOMATIC_JOBS = [
    ("whatsapp.inbound.n8n", {"phone": PHONE}),
    ("whatsapp.followup.tick", {}),
    ("whatsapp.followup.pregenerate", {}),
    ("whatsapp.appointment.reminder", {"appointment_id": 1}),
    ("whatsapp.preagendamento.checkin", {}),
    ("whatsapp.send.local", {"phone": "351912345678"}),
    ("whatsapp.send.local", {"phone": PHONE, "source": "sales_flow_message"}),
    ("whatsapp_send", {"phone": PHONE, "source": "sales_flow_media"}),
    ("whatsapp.onboarding", {}),
    ("whatsapp.upsell", {}),
    ("whatsapp.nps", {}),
]

# O que passa: dossiê para o operador e envios manuais do dono
ALLOWED_JOBS = [
    ("whatsapp.send.local", {"phone": OPERATOR_PHONE, "briefing": True}),
    ("whatsapp.send.local", {"phone": PHONE, "source": "followup_send_now"}),
    ("whatsapp.send.local", {"phone": PHONE, "source": "manual"}),
]


class _OptOutDbTest(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory(ignore_cleanup_errors=True)
        database.DB_PATH = os.path.join(self.temp_dir.name, "crm-test.db")
        init_db()
        self.lead_id = self._insert_lead(USER_ID, PHONE)
        self.other_lead_id = self._insert_lead(USER_ID, OTHER_PHONE)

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

    def _insert_lead(self, user_id, phone):
        return self._execute(
            "INSERT INTO leads (user_id, companyName, phone, category, customMessage) "
            "VALUES (?, 'Contacto', ?, 'qualification', 'Olá, tudo bem?')",
            (user_id, phone),
        )

    def _opt_out(self, user_id=USER_ID, phone=PHONE):
        with get_connection() as conn:
            register_opt_out(conn, user_id=user_id, phone=phone, source="rule")
            conn.commit()

    def _job(self, job_type, payload=None, *, lead_id=None, user_id=USER_ID, scheduled_at=None):
        body = {"lead_id": lead_id or self.lead_id, "user_id": user_id, **(payload or {})}
        return self._execute(
            "INSERT INTO jobs (user_id, type, payload, status, scheduled_at) "
            "VALUES (?, ?, ?, 'pending', COALESCE(?, datetime('now', '-1 minute')))",
            (user_id, job_type, json.dumps(body), scheduled_at),
        )

    def _job_row(self, job_id):
        row = self._rows("SELECT status, result FROM jobs WHERE id = ?", (job_id,))[0]
        return row["status"], json.loads(row["result"] or "null")

    def assertSkipped(self, job_id):
        self.assertEqual(self._job_row(job_id), ("completed", {"skipped": True, "reason": "opt_out"}))

    def assertPending(self, job_id):
        self.assertEqual(self._job_row(job_id), ("pending", None))


class ExecutorDeliveryTest(_OptOutDbTest):
    def _next(self, types):
        return executor.get_next_job_internal(types=",".join(types), limit=1, _="token")

    def test_every_automatic_job_is_closed_instead_of_delivered(self):
        self._opt_out()
        for job_type, payload in AUTOMATIC_JOBS:
            with self.subTest(job_type=job_type, payload=payload):
                job_id = self._job(job_type, payload)

                response = self._next([job_type])

                self.assertEqual(response.status_code, 204)
                self.assertSkipped(job_id)

    def test_delivers_the_next_contact(self):
        self._opt_out()
        blocked = self._job("whatsapp.followup.tick")
        allowed = self._job("whatsapp.followup.tick", lead_id=self.other_lead_id)

        response = self._next(["whatsapp.followup.tick"])

        self.assertEqual(response["job"]["id"], allowed)
        self.assertSkipped(blocked)

    def test_operator_briefing_and_owner_messages_are_delivered(self):
        self._opt_out()
        for job_type, payload in ALLOWED_JOBS:
            with self.subTest(payload=payload):
                job_id = self._job(job_type, payload)

                response = self._next([job_type])

                self.assertEqual(response["job"]["id"], job_id)
                self._execute("DELETE FROM jobs")

    def test_blocks_by_destination_phone_without_a_lead(self):
        self._opt_out()
        job_id = self._job("whatsapp.send.local", {"lead_id": None, "phone": PHONE})
        self._execute(
            "UPDATE jobs SET payload = ? WHERE id = ?", (json.dumps({"phone": PHONE}), job_id)
        )

        self.assertEqual(self._next(["whatsapp.send.local"]).status_code, 204)
        self.assertSkipped(job_id)

    def test_job_scheduled_for_later_waits_and_goes_out_if_revoked(self):
        self._opt_out()
        later = (datetime.utcnow() + timedelta(days=2)).isoformat()
        job_id = self._job("whatsapp.appointment.reminder", scheduled_at=later)

        self._next(["whatsapp.appointment.reminder"])
        self.assertPending(job_id)

        with get_connection() as conn:
            revoke_opt_out(conn, user_id=USER_ID, phone=PHONE)
            conn.commit()
        self._execute("UPDATE jobs SET scheduled_at = datetime('now', '-1 minute') WHERE id = ?", (job_id,))

        self.assertEqual(self._next(["whatsapp.appointment.reminder"])["job"]["id"], job_id)

    def test_opt_out_of_another_account_does_not_block(self):
        self._opt_out(user_id=OTHER_USER_ID)
        job_id = self._job("whatsapp.followup.tick")

        self.assertEqual(self._next(["whatsapp.followup.tick"])["job"]["id"], job_id)


class AgentDeliveryTest(_OptOutDbTest):
    def setUp(self):
        super().setUp()
        self.agent = jobs_service.provision_agent(user_id=USER_ID, name="teste")

    def _next(self):
        return jobs_service.fetch_next_job(
            agent_id=self.agent["agent_id"],
            token=self.agent["agent_token"],
            accepted_types=["whatsapp.send.local"],
        )

    def test_closes_blocked_job_and_delivers_the_next(self):
        self._opt_out()
        blocked = self._job("whatsapp.send.local", {"phone": PHONE})
        allowed = self._job("whatsapp.send.local", {"phone": OTHER_PHONE}, lead_id=self.other_lead_id)

        job = self._next()

        self.assertEqual(job["id"], allowed)
        self.assertSkipped(blocked)

    def test_owner_message_is_delivered(self):
        self._opt_out()
        job_id = self._job("whatsapp.send.local", {"phone": PHONE, "source": "followup_send_now"})

        self.assertEqual(self._next()["id"], job_id)

    def test_nothing_left_still_saves_the_skip(self):
        self._opt_out()
        blocked = self._job("whatsapp.send.local", {"phone": PHONE})

        self.assertIsNone(self._next())
        self.assertSkipped(blocked)


class RegisterOutboundTest(_OptOutDbTest):
    def _register(self, job_id, *, phone=PHONE, lead_id=None):
        return executor.register_outbound(
            executor.OutboundMessage(
                job_id=job_id,
                lead_id=lead_id or self.lead_id,
                user_id=USER_ID,
                phone=phone,
                body="Mensagem automática",
                in_reply_to_message_id=f"msg-{job_id}",
            ),
            _="token",
        )

    def _outbound_count(self):
        events = self._rows("SELECT COUNT(*) AS n FROM outbound_events")[0]["n"]
        messages = self._rows("SELECT COUNT(*) AS n FROM messages")[0]["n"]
        return events, messages

    def test_refuses_to_reserve(self):
        job_id = self._job("whatsapp.inbound.n8n", {"phone": PHONE})
        self._opt_out()

        self.assertEqual(self._register(job_id), {"status": "opted_out"})
        self.assertEqual(self._outbound_count(), (0, 0))

    def test_refuses_by_lead_phone_when_the_job_phone_is_another_number(self):
        job_id = self._job("whatsapp.followup.tick")
        self._opt_out()

        self.assertEqual(self._register(job_id, phone=BUSINESS_PHONE)["status"], "opted_out")

    def test_retry_of_a_reserved_message_is_refused_too(self):
        job_id = self._job("whatsapp.inbound.n8n", {"phone": PHONE})
        self.assertEqual(self._register(job_id)["status"], "reserved")
        self._opt_out()

        self.assertEqual(self._register(job_id)["status"], "opted_out")

    def test_other_contact_is_reserved(self):
        self._opt_out()
        job_id = self._job("whatsapp.inbound.n8n", lead_id=self.other_lead_id)

        result = self._register(job_id, phone=OTHER_PHONE, lead_id=self.other_lead_id)

        self.assertEqual(result["status"], "reserved")

    def test_owner_message_is_reserved(self):
        self._opt_out()
        job_id = self._job("whatsapp.send.local", {"source": "manual"})

        self.assertEqual(self._register(job_id)["status"], "reserved")


class SendPermissionTest(_OptOutDbTest):
    def _allowed(self, **kwargs):
        request = executor.SendPermissionRequest(user_id=USER_ID, **kwargs)
        return executor.check_send_permission(request, _="token")["allowed"]

    def test_answers_by_phone_and_by_lead(self):
        self.assertTrue(self._allowed(lead_id=self.lead_id, phone=PHONE))
        self._opt_out()

        self.assertFalse(self._allowed(phone=PHONE))
        self.assertFalse(self._allowed(lead_id=self.lead_id, phone=BUSINESS_PHONE))
        self.assertTrue(self._allowed(lead_id=self.other_lead_id, phone=OTHER_PHONE))


class ProspectingTest(_OptOutDbTest):
    def test_skips_the_contact_and_says_why(self):
        self._opt_out()

        result = jobs_service.enqueue_whatsapp_jobs(
            [self.lead_id, self.other_lead_id], message="Olá, posso apresentar?", user_id=USER_ID
        )

        self.assertEqual(result["skipped"], [{"lead_id": self.lead_id, "reason": "opt_out"}])
        self.assertEqual([q["lead_id"] for q in result["queued"]], [self.other_lead_id])
        self.assertEqual(self._rows("SELECT lead_id FROM messages"), [{"lead_id": self.other_lead_id}])
        self.assertEqual(len(self._rows("SELECT id FROM jobs")), 1)

    def test_lead_imported_again_stays_blocked(self):
        self._opt_out()
        again = self._insert_lead(USER_ID, "912345678")

        result = jobs_service.enqueue_whatsapp_jobs([again], user_id=USER_ID)

        self.assertEqual(result["skipped"], [{"lead_id": again, "reason": "opt_out"}])


if __name__ == "__main__":
    unittest.main()
