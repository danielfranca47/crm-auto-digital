import json
import os
import sqlite3
import sys
import unittest
from unittest.mock import patch

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from services.jobs_service import (
    JOB_STATUS_COMPLETED,
    JOB_STATUS_FAILED,
    JOB_STATUS_IN_PROGRESS,
    JOB_STATUS_PENDING,
    TYPE_EMAIL_SEND_COLD,
    TYPE_WHATSAPP_SEND,
)
from services.prospection_history import get_prospection_summary, list_prospection_history


def _create_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE jobs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            type TEXT NOT NULL,
            payload TEXT,
            status TEXT NOT NULL DEFAULT 'pending',
            user_id INTEGER
        );
        CREATE TABLE leads (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            companyName TEXT,
            contactName TEXT,
            phone TEXT,
            email TEXT
        );
        CREATE TABLE prospection_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            lead_id INTEGER NOT NULL,
            channel TEXT NULL,
            message_id INTEGER NULL,
            action TEXT NOT NULL,
            notes TEXT,
            email TEXT,
            createdAt DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        """
    )
    conn.commit()


class ProspectionHistoryTest(unittest.TestCase):
    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.row_factory = sqlite3.Row
        _create_schema(self.conn)
        self._lead(1, company="Padaria Central", phone="+5511999990000", email="oi@padaria.com")
        self._lead(2, contact="Ana Souza", phone="+5511988880000")
        self.patcher = patch("services.prospection_history.get_connection", return_value=self.conn)
        self.patcher.start()

    def tearDown(self):
        self.patcher.stop()
        self.conn.close()

    def _lead(self, lead_id, *, company=None, contact=None, phone=None, email=None, user_id=1):
        self.conn.execute(
            "INSERT INTO leads (id, user_id, companyName, contactName, phone, email) VALUES (?, ?, ?, ?, ?, ?)",
            (lead_id, user_id, company, contact, phone, email),
        )

    def _job(self, *, job_type=TYPE_WHATSAPP_SEND, status=JOB_STATUS_PENDING, user_id=1, payload=None, **fields):
        raw = payload if payload is not None else json.dumps(fields)
        self.conn.execute(
            "INSERT INTO jobs (type, payload, status, user_id) VALUES (?, ?, ?, ?)",
            (job_type, raw, status, user_id),
        )

    def _log(
        self,
        action,
        *,
        channel="whatsapp",
        lead_id=1,
        message_id=10,
        notes=None,
        email=None,
        user_id=1,
        at="2026-12-01 12:00:00",
    ):
        self.conn.execute(
            """
            INSERT INTO prospection_logs (user_id, lead_id, channel, message_id, action, notes, email, createdAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (user_id, lead_id, channel, message_id, action, notes, email, at),
        )

    def _history(self, **kwargs):
        return list_prospection_history(**{"user_id": 1, "limit": 200, **kwargs})

    def _actions(self, **kwargs):
        return [entry["action"] for entry in self._history(**kwargs)]

    # ── o que entra ──

    def test_internal_events_stay_out(self):
        for action in (
            "ai_decided", "inbound_received", "outbound_reserved", "outbound_sent", "moved_stage",
            "bot_disabled_changed", "followup_job_enqueued", "appointment_outcome", "copied",
        ):
            self._log(action)
        self._log("sent")

        self.assertEqual(self._actions(), ["sent"])
        self.assertEqual(get_prospection_summary(user_id=1), {"sent": 1, "failed": 0, "queued": 0})

    def test_bot_messages_stay_out(self):
        # Fluxo de Venda e follow-up manual usam o mesmo tipo de job, sem message_id.
        self._job(lead_id=1, body="Olá", source="sales_flow_message")
        self._log("sent", message_id=None)
        self._log("failed", message_id=None)

        self.assertEqual(self._history(), [])
        self.assertEqual(get_prospection_summary(user_id=1), {"sent": 0, "failed": 0, "queued": 0})

    def test_manual_outbound_counts_as_sent(self):
        self._log("manual_outbound", channel=None, message_id=None, notes="Oi, tudo bem?")

        self.assertEqual(self._actions(), ["manual_outbound"])
        self.assertEqual(self._actions(status="sent"), ["manual_outbound"])
        self.assertEqual(get_prospection_summary(user_id=1)["sent"], 1)

    def test_other_users_stay_out(self):
        self._job(lead_id=1, message_id=10, user_id=2)
        self._log("queued", user_id=2)
        self._log("sent", message_id=11, user_id=2)
        self._log("failed", message_id=12, user_id=2)
        self._log("manual_outbound", channel=None, message_id=None, user_id=2)

        self.assertEqual(self._history(), [])
        self.assertEqual(get_prospection_summary(user_id=1), {"sent": 0, "failed": 0, "queued": 0})
        self.assertEqual(get_prospection_summary(user_id=2), {"sent": 2, "failed": 1, "queued": 1})

    def test_job_of_another_user_does_not_keep_mine_in_queue(self):
        self._job(lead_id=1, message_id=10, user_id=2)
        self._log("queued")

        self.assertEqual(self._history(), [])
        self.assertEqual(get_prospection_summary(user_id=1)["queued"], 0)

    def test_lead_of_another_user_is_not_exposed(self):
        self._lead(3, company="Empresa alheia", phone="+5511977770000", user_id=2)
        self._log("sent", lead_id=3)

        entry = self._history()[0]

        self.assertEqual((entry["lead_name"], entry["phone"]), ("Lead", ""))

    # ── na fila ──

    def test_resolved_message_shows_once(self):
        self._job(status=JOB_STATUS_COMPLETED, lead_id=1, message_id=10)
        self._log("queued")
        self._log("sent")

        self.assertEqual(self._actions(), ["sent"])
        self.assertEqual(get_prospection_summary(user_id=1), {"sent": 1, "failed": 0, "queued": 0})

    def test_waiting_and_running_jobs_are_queued(self):
        self._job(lead_id=1, message_id=10)
        self._job(status=JOB_STATUS_IN_PROGRESS, lead_id=2, message_id=11)
        self._log("queued")
        self._log("queued", lead_id=2, message_id=11)

        self.assertEqual(self._actions(), ["queued", "queued"])
        self.assertEqual(get_prospection_summary(user_id=1)["queued"], 2)

    def test_queued_without_open_job_stays_out(self):
        # Registro antigo cujo resultado nunca foi gravado: já não há nada à espera de envio.
        self._job(status=JOB_STATUS_COMPLETED, lead_id=1, message_id=10)
        self._log("queued")

        self.assertEqual(self._history(), [])
        self.assertEqual(get_prospection_summary(user_id=1)["queued"], 0)

    def test_failed_attempts_of_one_send_show_once(self):
        # O Agente Local grava um `failed` por tentativa.
        self._job(status=JOB_STATUS_FAILED, lead_id=1, message_id=10)
        self._log("queued", at="2026-12-01 10:00:00")
        for minute in (1, 2, 3):
            self._log("failed", at=f"2026-12-01 10:0{minute}:00", notes=f"tentativa {minute}")

        self.assertEqual([(e["action"], e["notes"]) for e in self._history()], [("failed", "tentativa 3")])
        self.assertEqual(get_prospection_summary(user_id=1), {"sent": 0, "failed": 1, "queued": 0})

    def test_failed_attempt_waiting_for_retry_is_queued(self):
        self._job(status=JOB_STATUS_PENDING, lead_id=1, message_id=10)
        self._log("queued")
        self._log("failed")
        self._log("failed")

        self.assertEqual(self._actions(), ["queued"])
        self.assertEqual(self._actions(status="failed"), [])
        self.assertEqual(get_prospection_summary(user_id=1), {"sent": 0, "failed": 0, "queued": 1})

    def test_failed_attempt_then_sent_shows_only_sent(self):
        self._job(status=JOB_STATUS_COMPLETED, lead_id=1, message_id=10)
        for action in ("queued", "failed", "sent"):
            self._log(action)

        self.assertEqual(self._actions(), ["sent"])
        self.assertEqual(get_prospection_summary(user_id=1), {"sent": 1, "failed": 0, "queued": 0})

    def test_sending_the_same_message_again_keeps_both_results(self):
        for action in ("queued", "failed", "failed", "queued", "sent", "queued", "sent", "sent"):
            self._log(action)

        self.assertEqual(self._actions(), ["sent", "sent", "sent", "failed"])
        self.assertEqual(get_prospection_summary(user_id=1), {"sent": 3, "failed": 1, "queued": 0})

    def test_open_job_of_another_message_does_not_hide_a_failure(self):
        self._job(lead_id=1, message_id=99)
        self._log("queued")
        self._log("failed")
        self._log("queued", message_id=99)

        self.assertEqual(self._actions(), ["queued", "failed"])

    def test_requeued_after_failure_shows_the_failure_and_one_queued(self):
        self._job(status=JOB_STATUS_FAILED, lead_id=1, message_id=10)
        self._job(lead_id=1, message_id=10)
        self._log("queued", at="2026-12-01 10:00:00")
        self._log("failed", at="2026-12-01 10:05:00", notes="invalid_number")
        self._log("queued", at="2026-12-01 11:00:00")

        self.assertEqual(self._actions(), ["queued", "failed"])
        self.assertEqual(get_prospection_summary(user_id=1), {"sent": 0, "failed": 1, "queued": 1})

    def test_same_lead_on_two_channels_does_not_mix(self):
        self._job(job_type=TYPE_EMAIL_SEND_COLD, lead_id=1, message_id=12)
        self._log("sent")
        self._log("queued", channel="email", message_id=12)

        self.assertEqual(sorted(self._actions()), ["queued", "sent"])
        self.assertEqual(self._actions(channel="email"), ["queued"])
        self.assertEqual(get_prospection_summary(user_id=1, channel="whatsapp"), {"sent": 1, "failed": 0, "queued": 0})

    def test_unreadable_job_payloads_are_ignored(self):
        self._job(payload="{")
        self._job(payload="[]")
        self._job(payload="")
        self._job(lead_id="x", message_id=10)
        self._log("queued")

        self.assertEqual(self._history(), [])

    def test_legacy_job_type_is_recognised(self):
        self._job(job_type="whatsapp_send", lead_id=1, message_id=10)
        self._log("queued")

        self.assertEqual(self._actions(), ["queued"])

    # ── filtros, ordem e formato ──

    def test_status_filter_and_summary_agree(self):
        self._job(lead_id=2, message_id=20)
        for index in range(3):
            self._log("sent", message_id=30 + index)
        self._log("manual_outbound", channel=None, message_id=None)
        self._log("failed", message_id=40)
        self._log("queued", lead_id=2, message_id=20)
        self._log("ai_decided")

        for channel in (None, "whatsapp", "email"):
            summary = get_prospection_summary(user_id=1, channel=channel)
            listed = {status: len(self._history(status=status, channel=channel)) for status in summary}
            self.assertEqual(listed, summary)
            self.assertEqual(len(self._history(channel=channel)), sum(summary.values()))

    def test_channel_filter_leaves_out_entries_without_channel(self):
        self._log("manual_outbound", channel=None, message_id=None)
        self._log("sent")

        self.assertEqual(self._actions(channel="whatsapp"), ["sent"])
        self.assertEqual(get_prospection_summary(user_id=1, channel="whatsapp")["sent"], 1)

    def test_newest_first_and_pages_do_not_overlap(self):
        for index in range(5):
            self._log("sent", message_id=50 + index)
        self._log("failed", message_id=60, at="2026-12-01 13:00:00")

        pages = [self._history(limit=2, offset=offset) for offset in (0, 2, 4)]
        ids = [entry["id"] for page in pages for entry in page]

        self.assertEqual(pages[0][0]["action"], "failed")
        self.assertEqual(ids, [entry["id"] for entry in self._history()])
        self.assertEqual(len(set(ids)), 6)

    def test_entry_shape(self):
        self._log("sent", channel="email", email="compras@padaria.com", notes=None)
        self._log("sent", lead_id=2, message_id=11)

        by_lead = {entry["lead_id"]: entry for entry in self._history()}

        self.assertEqual(
            set(by_lead[1]),
            {"id", "lead_id", "lead_name", "phone", "email", "channel", "action", "notes", "created_at"},
        )
        self.assertEqual(by_lead[1]["email"], "compras@padaria.com")
        self.assertEqual(by_lead[1]["created_at"], "2026-12-01T12:00:00")
        self.assertEqual(by_lead[2]["lead_name"], "Ana Souza")
        self.assertEqual(by_lead[2]["email"], "")

    def test_blank_company_falls_back_to_contact(self):
        self._lead(4, company="  ", contact="João Lima")
        self._log("sent", lead_id=4)

        self.assertEqual(self._history()[0]["lead_name"], "João Lima")


if __name__ == "__main__":
    unittest.main()
