import json
import os
import sqlite3
import sys
import tempfile
import unittest
from datetime import datetime, timezone

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from services.followup_state import (
    STOP_INBOUND_REPLY,
    STOP_MAX_ATTEMPTS_REACHED,
    pause_followup_manually,
    progress_followup_after_auto_send,
    resume_followup_manually,
    stop_followup_on_handoff,
    stop_followup_on_inbound_reply,
)


def _create_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE leads (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            category TEXT,
            bot_disabled INTEGER DEFAULT 0,
            followup_contract TEXT,
            followup_status TEXT,
            next_followup_at DATETIME,
            lastMovement DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE contact_opt_outs (id INTEGER PRIMARY KEY, user_id INTEGER, phone_digits TEXT, revoked_at DATETIME);

        CREATE TABLE prospection_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            lead_id INTEGER NOT NULL,
            channel TEXT,
            message_id INTEGER,
            action TEXT,
            notes TEXT,
            user_id INTEGER
        );

        -- CHECK igual ao real (backend-crm/database.py::ensure_jobs_tables) --
        -- de propósito, para que um status fora do enum quebre o teste com
        -- IntegrityError, do mesmo jeito que quebrava em produção.
        CREATE TABLE jobs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            type TEXT NOT NULL,
            payload TEXT,
            status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','completed','failed')),
            result TEXT,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE followup_reconcile_guard (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            lead_id INTEGER NOT NULL,
            due_at DATETIME NOT NULL,
            job_id INTEGER,
            status TEXT NOT NULL DEFAULT 'enqueued'
        );
        """
    )
    conn.commit()


class FollowupStateTest(unittest.TestCase):
    def setUp(self):
        fd, self.db_path = tempfile.mkstemp(suffix="_followup_state.db")
        os.close(fd)
        self.conn = sqlite3.connect(self.db_path)
        self.conn.row_factory = sqlite3.Row
        _create_schema(self.conn)

    def tearDown(self):
        try:
            self.conn.close()
        except Exception:
            pass
        if os.path.exists(self.db_path):
            os.remove(self.db_path)

    def test_inbound_reply_pauses_followup_and_sets_stop_reason(self):
        contract = {
            "phase": "follow-up",
            "status": "active",
            "attempts": 0,
            "max_attempts": 4,
            "next_followup_at": "2026-01-01T10:00:00Z",
            "stop_reason": None,
            "followup_variant": "sdr_scheduler",
        }
        self.conn.execute(
            "INSERT INTO leads (user_id, category, bot_disabled, followup_contract, followup_status, next_followup_at) VALUES (11, 'follow-up', 0, ?, 'active', ?)",
            (json.dumps(contract), contract["next_followup_at"]),
        )
        lead_id = int(self.conn.execute("SELECT id FROM leads").fetchone()["id"])

        changed = stop_followup_on_inbound_reply(
            self.conn,
            lead_id=lead_id,
            user_id=11,
            inbound_message_id="msg-1",
        )
        self.conn.commit()

        self.assertTrue(changed)
        row = self.conn.execute(
            "SELECT followup_contract, followup_status, next_followup_at FROM leads WHERE id = ?",
            (lead_id,),
        ).fetchone()
        saved = json.loads(row["followup_contract"])
        self.assertEqual(saved["status"], "paused")
        self.assertEqual(saved["stop_reason"], STOP_INBOUND_REPLY)
        self.assertIsNone(saved["next_followup_at"])
        self.assertEqual(row["followup_status"], "paused")
        self.assertIsNone(row["next_followup_at"])

    def test_auto_send_progresses_attempts_and_closes_on_max_attempts(self):
        contract = {
            "phase": "follow-up",
            "status": "active",
            "attempts": 1,
            "max_attempts": 2,
            "next_followup_at": "2026-01-01T10:00:00Z",
            "last_followup_at": None,
            "stop_reason": None,
            "followup_variant": "hybrid_scheduler",
        }
        self.conn.execute(
            "INSERT INTO leads (user_id, category, bot_disabled, followup_contract, followup_status, next_followup_at) VALUES (11, 'follow-up', 0, ?, 'active', ?)",
            (json.dumps(contract), contract["next_followup_at"]),
        )
        lead_id = int(self.conn.execute("SELECT id FROM leads").fetchone()["id"])

        result = progress_followup_after_auto_send(
            self.conn,
            lead_id=lead_id,
            user_id=11,
            source_job_id=99,
        )
        self.conn.commit()

        self.assertTrue(result["updated"])
        self.assertEqual(result["reason"], "max_attempts_reached")
        row = self.conn.execute(
            "SELECT followup_contract, followup_status, next_followup_at FROM leads WHERE id = ?",
            (lead_id,),
        ).fetchone()
        saved = json.loads(row["followup_contract"])
        self.assertEqual(saved["attempts"], 2)
        self.assertEqual(saved["status"], "closed")
        self.assertEqual(saved["stop_reason"], STOP_MAX_ATTEMPTS_REACHED)
        self.assertIsNone(saved["next_followup_at"])
        self.assertEqual(row["followup_status"], "closed")
        self.assertIsNone(row["next_followup_at"])

    def test_auto_send_progresses_without_reaching_max_attempts(self):
        """Branch "progride sem fechar" -- o único que chamava create_job()
        internamente antes da correção (o branch max_attempts_reached, testado
        acima, retorna antes de chegar lá). O schema deste teste não tem
        tabela `jobs` de propósito: se a função ainda tentasse abrir conexão
        e criar o job aqui dentro, este teste quebraria com "no such table:
        jobs" em vez de passar."""
        contract = {
            "phase": "follow-up",
            "status": "active",
            "attempts": 0,
            "max_attempts": 3,
            "next_followup_at": "2026-01-01T10:00:00Z",
            "last_followup_at": None,
            "stop_reason": None,
            "followup_variant": "sdr_scheduler",
        }
        self.conn.execute(
            "INSERT INTO leads (user_id, category, bot_disabled, followup_contract, followup_status, next_followup_at) VALUES (11, 'follow-up', 0, ?, 'active', ?)",
            (json.dumps(contract), contract["next_followup_at"]),
        )
        lead_id = int(self.conn.execute("SELECT id FROM leads").fetchone()["id"])

        result = progress_followup_after_auto_send(
            self.conn,
            lead_id=lead_id,
            user_id=11,
            source_job_id=99,
        )
        self.conn.commit()

        self.assertTrue(result["updated"])
        self.assertEqual(result["reason"], "progressed")
        self.assertEqual(result["attempts"], 1)
        row = self.conn.execute(
            "SELECT followup_contract, followup_status, next_followup_at FROM leads WHERE id = ?",
            (lead_id,),
        ).fetchone()
        saved = json.loads(row["followup_contract"])
        self.assertEqual(saved["attempts"], 1)
        self.assertEqual(saved["status"], "active")
        self.assertIsNotNone(row["next_followup_at"])

    def test_handoff_pauses_followup(self):
        contract = {
            "phase": "follow-up",
            "status": "active",
            "attempts": 0,
            "max_attempts": 3,
            "next_followup_at": "2026-01-01T10:00:00Z",
            "stop_reason": None,
            "followup_variant": "hybrid_scheduler",
        }
        self.conn.execute(
            "INSERT INTO leads (user_id, category, bot_disabled, followup_contract, followup_status, next_followup_at) VALUES (11, 'follow-up', 1, ?, 'active', ?)",
            (json.dumps(contract), contract["next_followup_at"]),
        )
        lead_id = int(self.conn.execute("SELECT id FROM leads").fetchone()["id"])

        changed = stop_followup_on_handoff(self.conn, lead_id=lead_id, user_id=11, reason="manual")
        self.conn.commit()
        self.assertTrue(changed)

        row = self.conn.execute("SELECT followup_contract, followup_status FROM leads WHERE id = ?", (lead_id,)).fetchone()
        saved = json.loads(row["followup_contract"])
        self.assertEqual(saved["status"], "paused")
        self.assertEqual(saved["stop_reason"], "handoff_human")
        self.assertEqual(row["followup_status"], "paused")

    def test_pause_with_pending_job_completes_job_instead_of_integrity_error(self):
        """Antes desta correção, UPDATE jobs SET status='cancelled' violava o
        CHECK constraint (só aceita pending/in_progress/completed/failed) --
        IntegrityError derrubava a transação inteira, e pausar o follow-up
        pela UI falhava sempre que havia job pendente."""
        contract = {
            "phase": "follow-up",
            "status": "active",
            "attempts": 1,
            "max_attempts": 3,
            "next_followup_at": "2026-01-01T10:00:00Z",
            "stop_reason": None,
            "followup_variant": "sdr_scheduler",
        }
        self.conn.execute(
            "INSERT INTO leads (user_id, category, bot_disabled, followup_contract, followup_status, next_followup_at) VALUES (11, 'follow-up', 0, ?, 'active', ?)",
            (json.dumps(contract), contract["next_followup_at"]),
        )
        lead_id = int(self.conn.execute("SELECT id FROM leads").fetchone()["id"])
        self.conn.execute(
            "INSERT INTO jobs (id, user_id, type, payload, status) VALUES (501, 11, 'whatsapp.followup.pregenerate', '{}', 'pending')"
        )
        self.conn.execute(
            "INSERT INTO followup_reconcile_guard (lead_id, due_at, job_id) VALUES (?, ?, 501)",
            (lead_id, contract["next_followup_at"]),
        )

        result = pause_followup_manually(self.conn, lead_id=lead_id, user_id=11)
        self.conn.commit()

        self.assertTrue(result["updated"])
        self.assertEqual(result["reason"], "paused")
        job_row = self.conn.execute("SELECT status, result FROM jobs WHERE id = 501").fetchone()
        self.assertEqual(job_row["status"], "completed")
        self.assertEqual(json.loads(job_row["result"]), {"skipped": True, "reason": "followup_paused_or_cancelled"})
        self.assertIsNone(self.conn.execute("SELECT 1 FROM followup_reconcile_guard WHERE job_id = 501").fetchone())

    def _lead(self, *, status, attempts=1, max_attempts=4, variant="sdr_scheduler", bot_disabled=0, **extra) -> int:
        contract = {
            "phase": "follow-up",
            "status": status,
            "attempts": attempts,
            "max_attempts": max_attempts,
            "next_followup_at": None,
            "stop_reason": None,
            "followup_variant": variant,
            **extra,
        }
        cur = self.conn.execute(
            "INSERT INTO leads (user_id, category, bot_disabled, followup_contract, followup_status) VALUES (11, 'follow-up', ?, ?, ?)",
            (bot_disabled, json.dumps(contract), status),
        )
        return int(cur.lastrowid)

    def _saved(self, lead_id):
        row = self.conn.execute("SELECT * FROM leads WHERE id = ?", (lead_id,)).fetchone()
        return row, json.loads(row["followup_contract"])

    def _hours_until(self, iso):
        return round((datetime.fromisoformat(iso) - datetime.now(timezone.utc)).total_seconds() / 3600, 1)

    def test_resume_uses_interval_of_attempts_already_sent(self):
        for attempts, hours in ((1, 24), (2, 72), (3, 168)):
            with self.subTest(attempts=attempts):
                lead_id = self._lead(status="manually_paused", attempts=attempts)
                result = resume_followup_manually(self.conn, lead_id=lead_id, user_id=11)
                self.assertTrue(result["updated"])
                row, saved = self._saved(lead_id)
                self.assertEqual(row["followup_status"], "active")
                self.assertEqual(row["next_followup_at"], saved["next_followup_at"])
                self.assertEqual(self._hours_until(row["next_followup_at"]), hours)

    def test_resume_without_sends_uses_first_offset(self):
        lead_id = self._lead(status="manually_paused", attempts=0)
        resume_followup_manually(self.conn, lead_id=lead_id, user_id=11, first_offset_minutes=120)
        self.assertEqual(self._hours_until(self._saved(lead_id)[0]["next_followup_at"]), 2)

    def test_resume_with_cadence_shorter_than_max_attempts_repeats_last_interval(self):
        lead_id = self._lead(status="manually_paused", attempts=3, max_attempts=6)
        resume_followup_manually(
            self.conn, lead_id=lead_id, user_id=11, ai_profile={"followup_cadence": [60, 180]}
        )
        self.assertEqual(self._hours_until(self._saved(lead_id)[0]["next_followup_at"]), 3)

    def test_resume_always_sets_next_date_for_every_variant_and_attempt(self):
        for variant, max_attempts in (("sdr_scheduler", 10), ("hybrid_scheduler", 10), ("cart_recovery", 3), ("client_checkin", 2), ("", 5)):
            for attempts in range(max_attempts):
                with self.subTest(variant=variant, attempts=attempts):
                    lead_id = self._lead(status="paused", attempts=attempts, max_attempts=max_attempts, variant=variant)
                    self.assertTrue(resume_followup_manually(self.conn, lead_id=lead_id, user_id=11)["updated"])
                    self.assertIsNotNone(self._saved(lead_id)[0]["next_followup_at"])

    def test_resume_after_reply_discards_message_written_before_it(self):
        lead_id = self._lead(
            status="active", scheduled_message={"content": "antiga", "edited_by_user": True}
        )
        stop_followup_on_inbound_reply(self.conn, lead_id=lead_id, user_id=11)
        result = resume_followup_manually(self.conn, lead_id=lead_id, user_id=11)
        self.assertTrue(result["updated"])
        self.assertTrue(result["needs_pregenerate"])
        _, saved = self._saved(lead_id)
        self.assertEqual(saved["status"], "active")
        self.assertIsNone(saved["stop_reason"])
        self.assertNotIn("scheduled_message", saved)

    def test_resume_after_manual_pause_keeps_message(self):
        lead_id = self._lead(status="manually_paused", scheduled_message={"content": "minha", "edited_by_user": True})
        result = resume_followup_manually(self.conn, lead_id=lead_id, user_id=11)
        self.assertFalse(result["needs_pregenerate"])
        self.assertEqual(self._saved(lead_id)[1]["scheduled_message"]["content"], "minha")

    def test_reply_during_manual_pause_keeps_pause_but_discards_message(self):
        lead_id = self._lead(status="manually_paused", scheduled_message={"content": "antiga"})
        self.assertFalse(stop_followup_on_inbound_reply(self.conn, lead_id=lead_id, user_id=11))
        row, saved = self._saved(lead_id)
        self.assertEqual(row["followup_status"], "manually_paused")
        self.assertEqual(saved["status"], "manually_paused")
        self.assertNotIn("scheduled_message", saved)

    def test_resume_refuses_when_bot_disabled(self):
        for status in ("paused", "manually_paused"):
            lead_id = self._lead(status=status, bot_disabled=1)
            result = resume_followup_manually(self.conn, lead_id=lead_id, user_id=11)
            self.assertEqual((result["updated"], result["reason"]), (False, "bot_disabled"))
            row, _ = self._saved(lead_id)
            self.assertEqual((row["bot_disabled"], row["followup_status"]), (1, status))

    def test_resume_refuses_active_and_closed(self):
        for status in ("active", "closed"):
            lead_id = self._lead(status=status)
            self.assertEqual(resume_followup_manually(self.conn, lead_id=lead_id, user_id=11)["reason"], "not_paused")

    def test_closed_followup_is_not_reopened_by_reply_or_handoff(self):
        lead_id = self._lead(status="closed", stop_reason="manual_cancel")
        self.assertFalse(stop_followup_on_inbound_reply(self.conn, lead_id=lead_id, user_id=11))
        self.assertFalse(stop_followup_on_handoff(self.conn, lead_id=lead_id, user_id=11))
        row, saved = self._saved(lead_id)
        self.assertEqual(row["followup_status"], "closed")
        self.assertEqual(saved["stop_reason"], "manual_cancel")


if __name__ == "__main__":
    unittest.main()
