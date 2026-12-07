import json
import os
import sqlite3
import sys
import tempfile
from datetime import datetime
import unittest
from unittest.mock import patch

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from fastapi import HTTPException

from models import StartFollowupPayload
from routes import leads as leads_routes
from routes.leads import (
    _map_lead_row,
    list_active_followups,
    resume_followup,
    start_followup_transition,
)
from security_core import CurrentUser


def _current_user() -> CurrentUser:
    # Espelha o que require_crm_access devolve: entitlements é sempre um dict.
    # "limits" vazio = follow-up incluído no plano (default de check_follow_up_enabled).
    return CurrentUser(
        id=11,
        email="x@example.com",
        token="t",
        entitlements={"products": [{"product_code": "crm", "status": "active"}], "limits": {}},
    )


def _create_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE leads (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            category TEXT,
            bot_disabled INTEGER DEFAULT 1,
            bot_disabled_reason TEXT,
            agent_type TEXT,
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

        CREATE TABLE lead_qualification_state (
            lead_id INTEGER PRIMARY KEY,
            user_id INTEGER NOT NULL,
            stage TEXT,
            agent_mode_normalized TEXT,
            playbook_key TEXT,
            playbook_version TEXT,
            data_json TEXT,
            confidence_json TEXT,
            last_questioned_field TEXT,
            attempts_json TEXT,
            asked_questions_json TEXT,
            last_question_text TEXT,
            qualification_total_score INTEGER NOT NULL DEFAULT 0,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        """
    )
    conn.commit()


def _create_legacy_schema_without_followup_mirror_columns(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE leads (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            category TEXT,
            bot_disabled INTEGER DEFAULT 1,
            bot_disabled_reason TEXT,
            agent_type TEXT,
            followup_contract TEXT,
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

        CREATE TABLE lead_qualification_state (
            lead_id INTEGER PRIMARY KEY,
            user_id INTEGER NOT NULL,
            stage TEXT,
            agent_mode_normalized TEXT,
            playbook_key TEXT,
            playbook_version TEXT,
            data_json TEXT,
            confidence_json TEXT,
            last_questioned_field TEXT,
            attempts_json TEXT,
            asked_questions_json TEXT,
            last_question_text TEXT,
            qualification_total_score INTEGER NOT NULL DEFAULT 0,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
        );
        """
    )
    conn.commit()


def _insert_complete_qualification_state(conn: sqlite3.Connection, *, lead_id: int, user_id: int, mode: str = "agenda") -> None:
    if mode == "consultivo":
        data_json = {
            "service_interest": "botox",
            "urgency": "alta",
            "decision_role": "owner",
            "constraints": "nenhuma",
            "availability_window": "amanhã 10h",
            "budget_or_price_acceptance": "ok",
        }
    else:
        data_json = {
            "service_interest": "botox",
            "availability_window": "amanhã 10h",
            "location_preference": "presencial",
            "price_acceptance": "yes",
        }
    conn.execute(
        """
        INSERT INTO lead_qualification_state (
            lead_id, user_id, stage, agent_mode_normalized, data_json, confidence_json, attempts_json, asked_questions_json
        ) VALUES (?, ?, 'qualification', ?, ?, '{}', '{}', '[]')
        """,
        (lead_id, user_id, mode, json.dumps(data_json, ensure_ascii=False)),
    )
    conn.commit()


class StartFollowupTransitionTest(unittest.TestCase):
    def setUp(self):
        fd, self.db_path = tempfile.mkstemp(suffix="_followup_transition.db")
        os.close(fd)
        self.conn = sqlite3.connect(self.db_path)
        self.conn.row_factory = sqlite3.Row
        self._extra_conns: list[sqlite3.Connection] = []
        _create_schema(self.conn)

        # A rota consulta o AI Profile no backend-core e enfileira um job de
        # pré-geração — aqui ficam substituídos para o teste não depender de
        # rede nem escrever no banco real.
        self.ai_profile: dict = {}
        for patcher in (
            patch(
                "services.qualification_guardrails._fetch_ai_profile",
                side_effect=lambda _user_id: dict(self.ai_profile),
            ),
            patch(
                "routes.leads.fetch_core_ai_profile",
                side_effect=lambda _token: dict(self.ai_profile),
            ),
            patch("routes.leads.create_job"),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)

    def tearDown(self):
        # No Windows o ficheiro não se apaga com uma conexão aberta.
        for conn in [self.conn, *self._extra_conns]:
            try:
                conn.close()
            except Exception:
                pass
        if os.path.exists(self.db_path):
            os.remove(self.db_path)

    def test_start_followup_for_agent_1_updates_contract_and_reactivates_bot(self):
        cur = self.conn.cursor()
        cur.execute(
            "INSERT INTO leads (user_id, category, bot_disabled, bot_disabled_reason, agent_type) VALUES (?, ?, 1, 'meeting_scheduled', ?)",
            (11, "apresentation", "agent_1"),
        )
        lead_id = int(cur.lastrowid)
        self.conn.commit()
        _insert_complete_qualification_state(self.conn, lead_id=lead_id, user_id=11, mode="agenda")

        payload = StartFollowupPayload(
            lead_id=lead_id,
            agent_type="agent_1",
            meeting_or_session_happened="yes",
            outcome="warm",
            followup_goal="nurture",
            proposal_sent=True,
            operator_note="quer validar com sócio",
        )

        with patch("routes.leads.get_connection", return_value=self.conn):
            result = start_followup_transition(
                payload,
                current_user=_current_user(),
            )

        self.assertEqual(result["status"], "ok")
        check_conn = sqlite3.connect(self.db_path)
        check_conn.row_factory = sqlite3.Row
        row = check_conn.execute(
            "SELECT category, bot_disabled, bot_disabled_reason, followup_contract, followup_status, next_followup_at FROM leads WHERE id = ?",
            (lead_id,),
        ).fetchone()
        self.assertEqual(row["category"], "follow-up")
        self.assertEqual(int(row["bot_disabled"] or 0), 0)
        self.assertIsNone(row["bot_disabled_reason"])
        contract = json.loads(row["followup_contract"])
        self.assertEqual(contract["version"], 1)
        self.assertEqual(contract["status"], "active")
        self.assertEqual(contract["attempts"], 0)
        self.assertIsNone(contract["last_followup_at"])
        self.assertIsNone(contract["stop_reason"])
        self.assertEqual(contract["followup_variant"], "sdr_scheduler")
        self.assertEqual(contract["max_attempts"], 4)
        self.assertIsNotNone(contract["next_followup_at"])
        created_at = datetime.fromisoformat(contract["created_at"])
        next_followup_at = datetime.fromisoformat(contract["next_followup_at"])
        self.assertEqual(int((next_followup_at - created_at).total_seconds()), 30 * 60)
        self.assertEqual(contract["followup_goal"], "nurture")
        self.assertEqual(row["followup_status"], "active")
        self.assertEqual(row["next_followup_at"], contract["next_followup_at"])
        check_conn.close()

    def test_start_followup_for_agent_3_no_show_uses_hybrid_defaults(self):
        cur = self.conn.cursor()
        cur.execute(
            "INSERT INTO leads (user_id, category, bot_disabled, bot_disabled_reason, agent_type) VALUES (?, ?, 1, 'meeting_scheduled', ?)",
            (11, "apresentation", "agent_3"),
        )
        lead_id = int(cur.lastrowid)
        self.conn.commit()
        _insert_complete_qualification_state(self.conn, lead_id=lead_id, user_id=11, mode="consultivo")

        payload = StartFollowupPayload(
            lead_id=lead_id,
            agent_type="agent_3",
            meeting_or_session_happened="no_show",
            outcome="warm",
            followup_goal="reschedule",
            proposal_sent=False,
        )

        with patch("routes.leads.get_connection", return_value=self.conn):
            start_followup_transition(
                payload,
                current_user=_current_user(),
            )

        check_conn = sqlite3.connect(self.db_path)
        check_conn.row_factory = sqlite3.Row
        row = check_conn.execute(
            "SELECT followup_contract FROM leads WHERE id = ?",
            (lead_id,),
        ).fetchone()
        contract = json.loads(row["followup_contract"])
        self.assertEqual(contract["followup_variant"], "hybrid_scheduler")
        self.assertEqual(contract["max_attempts"], 3)
        created_at = datetime.fromisoformat(contract["created_at"])
        next_followup_at = datetime.fromisoformat(contract["next_followup_at"])
        self.assertEqual(int((next_followup_at - created_at).total_seconds()), 30 * 60)
        check_conn.close()

    def test_start_followup_rejects_non_supported_agent(self):
        cur = self.conn.cursor()
        cur.execute(
            "INSERT INTO leads (user_id, category, agent_type) VALUES (?, ?, ?)",
            (11, "apresentation", "agent_2"),
        )
        lead_id = int(cur.lastrowid)
        self.conn.commit()

        payload = StartFollowupPayload(
            lead_id=lead_id,
            agent_type="agent_3",
            meeting_or_session_happened="no_show",
            outcome=None,
            followup_goal="register_only",
        )

        with patch("routes.leads.get_connection", return_value=self.conn):
            with self.assertRaises(HTTPException) as exc_ctx:
                start_followup_transition(
                    payload,
                    current_user=_current_user(),
                )

        self.assertEqual(exc_ctx.exception.status_code, 400)

    def test_start_followup_blocks_when_qualification_incomplete(self):
        # Campos obrigatórios vêm só do AI Profile (sem configuração = nenhum obrigatório).
        self.ai_profile = {
            "qualification_required_fields": [
                "service_interest",
                "availability_window",
                "location_preference",
                "price_acceptance",
            ]
        }
        cur = self.conn.cursor()
        cur.execute(
            "INSERT INTO leads (user_id, category, agent_type) VALUES (?, ?, ?)",
            (11, "apresentation", "agent_1"),
        )
        lead_id = int(cur.lastrowid)
        self.conn.execute(
            """
            INSERT INTO lead_qualification_state (lead_id, user_id, stage, agent_mode_normalized, data_json)
            VALUES (?, ?, 'qualification', 'agenda', ?)
            """,
            (lead_id, 11, json.dumps({"service_interest": "botox"}, ensure_ascii=False)),
        )
        self.conn.commit()

        payload = StartFollowupPayload(
            lead_id=lead_id,
            agent_type="agent_1",
            meeting_or_session_happened="yes",
        )

        with patch("routes.leads.get_connection", return_value=self.conn):
            with self.assertRaises(HTTPException) as exc_ctx:
                start_followup_transition(
                    payload,
                    current_user=_current_user(),
                )

        self.assertEqual(exc_ctx.exception.status_code, 400)
        self.assertEqual(exc_ctx.exception.detail.get("error"), "qualification_incomplete")
        self.assertIn("missing_fields", exc_ctx.exception.detail)

    def _start_from_followup_column(self, contract):
        cur = self.conn.execute(
            "INSERT INTO leads (user_id, category, agent_type, followup_contract) VALUES (11, 'follow-up', 'agent_1', ?)",
            (contract,),
        )
        self.conn.commit()
        payload = StartFollowupPayload(
            lead_id=int(cur.lastrowid), agent_type="agent_1", meeting_or_session_happened="no_show", followup_goal="reengage"
        )
        with patch("routes.leads.get_connection", return_value=self.conn):
            return start_followup_transition(payload, current_user=_current_user())

    def test_start_followup_accepts_lead_in_followup_without_contract(self):
        for contract in (None, "", "{}"):
            with self.subTest(contract=contract):
                self.conn.close()
                self.conn = sqlite3.connect(self.db_path)
                self.conn.row_factory = sqlite3.Row
                result = self._start_from_followup_column(contract)
                self.assertEqual(result["followup_contract"]["status"], "active")
                self.assertIsNotNone(result["followup_contract"]["next_followup_at"])

    def test_start_followup_rejects_lead_in_followup_with_contract(self):
        for status in ("active", "paused", "closed"):
            with self.subTest(status=status):
                self.conn.close()
                self.conn = sqlite3.connect(self.db_path)
                self.conn.row_factory = sqlite3.Row
                with self.assertRaises(HTTPException) as exc_ctx:
                    self._start_from_followup_column(json.dumps({"status": status}))
                self.assertEqual(exc_ctx.exception.status_code, 409)

    def _fresh_conn(self) -> sqlite3.Connection:
        # A rota fecha a conexão que recebe; cada chamada leva uma nova.
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        self._extra_conns.append(conn)
        return conn

    def _start(self, *, agent_type, meeting="yes", outcome=None, goal=None, proposal_sent=None):
        conn = self._fresh_conn()
        cur = conn.execute(
            "INSERT INTO leads (user_id, category, bot_disabled, bot_disabled_reason, agent_type) "
            "VALUES (11, 'apresentation', 1, 'meeting_scheduled', ?)",
            (agent_type,),
        )
        lead_id = int(cur.lastrowid)
        conn.commit()
        mode = "agenda" if agent_type == "agent_1" else "consultivo"
        _insert_complete_qualification_state(conn, lead_id=lead_id, user_id=11, mode=mode)
        payload = StartFollowupPayload(
            lead_id=lead_id,
            agent_type=agent_type,
            meeting_or_session_happened=meeting,
            outcome=outcome,
            followup_goal=goal,
            proposal_sent=proposal_sent,
        )
        with patch("routes.leads.get_connection", return_value=conn):
            result = start_followup_transition(payload, current_user=_current_user())
        row = self._fresh_conn().execute(
            "SELECT category, bot_disabled, followup_contract, followup_status, next_followup_at FROM leads WHERE id = ?",
            (lead_id,),
        ).fetchone()
        return lead_id, result, row

    def test_register_only_and_no_reschedule_start_without_sending(self):
        cases = [
            ("agent_1", "yes", "warm", "register_only", True),
            ("agent_1", "no_show", None, "register_only", None),
            ("agent_3", "canceled", None, "register_only", None),
            # "Precisa reagendar" + "O bot deve tentar remarcar automaticamente? Não"
            ("agent_3", "yes", "reschedule_needed", None, False),
        ]
        for agent_type, meeting, outcome, goal, proposal_sent in cases:
            with self.subTest(agent_type=agent_type, meeting=meeting, outcome=outcome, goal=goal):
                leads_routes.create_job.reset_mock()
                lead_id, result, row = self._start(
                    agent_type=agent_type, meeting=meeting, outcome=outcome, goal=goal, proposal_sent=proposal_sent
                )
                self.assertFalse(result["sends_messages"])
                contract = json.loads(row["followup_contract"])
                self.assertEqual(contract["status"], "manually_paused")
                self.assertEqual(contract["stop_reason"], "register_only")
                self.assertIsNone(contract["next_followup_at"])
                self.assertIsNotNone(contract["manually_paused_at"])
                self.assertEqual(row["followup_status"], "manually_paused")
                self.assertIsNone(row["next_followup_at"])
                self.assertEqual(row["category"], "follow-up")
                self.assertEqual(int(row["bot_disabled"]), 0)
                leads_routes.create_job.assert_not_called()
                action = self._fresh_conn().execute(
                    "SELECT action FROM prospection_logs WHERE lead_id = ?", (lead_id,)
                ).fetchone()["action"]
                self.assertEqual(action, "followup_registered_only")

    def test_other_choices_keep_sending(self):
        cases = [
            ("agent_3", "yes", "reschedule_needed", None, True),
            ("agent_3", "yes", "lost", None, None),
            ("agent_3", "yes", "converted", None, None),
            ("agent_3", "no_show", None, "recover_and_reschedule", None),
            ("agent_1", "yes", "lost", "nurture", False),
        ]
        for agent_type, meeting, outcome, goal, proposal_sent in cases:
            with self.subTest(agent_type=agent_type, meeting=meeting, outcome=outcome, goal=goal):
                leads_routes.create_job.reset_mock()
                _lead_id, result, row = self._start(
                    agent_type=agent_type, meeting=meeting, outcome=outcome, goal=goal, proposal_sent=proposal_sent
                )
                self.assertTrue(result["sends_messages"])
                contract = json.loads(row["followup_contract"])
                self.assertEqual(contract["status"], "active")
                self.assertIsNone(contract["stop_reason"])
                self.assertIsNotNone(row["next_followup_at"])
                leads_routes.create_job.assert_called_once()

    def test_register_only_can_start_sending_later(self):
        lead_id, _result, _row = self._start(agent_type="agent_1", outcome="warm", goal="register_only", proposal_sent=True)
        leads_routes.create_job.reset_mock()
        with patch("routes.leads.get_connection", return_value=self._fresh_conn()):
            result = resume_followup(lead_id, current_user=_current_user())
        self.assertEqual(result["reason"], "resumed")
        delta = datetime.fromisoformat(result["next_followup_at"]) - datetime.now().astimezone()
        self.assertAlmostEqual(delta.total_seconds() / 60, 30, delta=1)
        leads_routes.create_job.assert_called_once()
        row = self._fresh_conn().execute(
            "SELECT followup_contract, followup_status FROM leads WHERE id = ?", (lead_id,)
        ).fetchone()
        contract = json.loads(row["followup_contract"])
        self.assertEqual(row["followup_status"], "active")
        self.assertIsNone(contract["stop_reason"])
        self.assertIsNone(contract["manually_paused_at"])

    def _resume(self, *, bot_disabled=0, user=None):
        contract = {"status": "paused", "attempts": 0, "max_attempts": 4, "followup_variant": "hybrid_scheduler", "meeting_or_session_happened": "yes"}
        cur = self.conn.execute(
            "INSERT INTO leads (user_id, category, bot_disabled, agent_type, followup_contract, followup_status) VALUES (11, 'follow-up', ?, 'agent_3', ?, 'paused')",
            (bot_disabled, json.dumps(contract)),
        )
        lead_id = int(cur.lastrowid)
        self.conn.commit()
        with patch("routes.leads.get_connection", return_value=self.conn):
            return lead_id, resume_followup(lead_id, current_user=user or _current_user())

    def test_resume_route_enqueues_pregenerate_after_commit(self):
        def _check_committed(**_kwargs):
            conn = sqlite3.connect(self.db_path)
            try:
                self.assertEqual(conn.execute("SELECT followup_status FROM leads").fetchone()[0], "active")
            finally:
                conn.close()

        leads_routes.create_job.side_effect = _check_committed
        lead_id, result = self._resume()
        self.assertEqual(result["reason"], "resumed")
        leads_routes.create_job.assert_called_once()
        self.assertEqual(leads_routes.create_job.call_args.kwargs["payload"], {"lead_id": lead_id, "user_id": 11})
        delta = datetime.fromisoformat(result["next_followup_at"]) - datetime.now().astimezone()
        self.assertAlmostEqual(delta.total_seconds() / 60, 120, delta=1)

    def test_resume_route_rejects_bot_disabled_and_plan_without_followup(self):
        with self.assertRaises(HTTPException) as exc_ctx:
            self._resume(bot_disabled=1)
        self.assertEqual(exc_ctx.exception.status_code, 409)
        user = _current_user()
        user.entitlements = {"limits": {"follow_up_enabled": False}}
        self.conn.close()
        self.conn = sqlite3.connect(self.db_path)
        self.conn.row_factory = sqlite3.Row
        with self.assertRaises(HTTPException) as exc_ctx:
            self._resume(user=user)
        self.assertEqual(exc_ctx.exception.status_code, 403)
        leads_routes.create_job.assert_not_called()

    def test_active_list_handles_unstarted_and_legacy_leads(self):
        for col in ("companyName", "contactName", "phone", "createdAt", "is_playground"):
            self.conn.execute(f"ALTER TABLE leads ADD COLUMN {col}")
        for contract in (None, json.dumps({"status": "active"}), json.dumps({"status": "closed"})):
            self.conn.execute(
                "INSERT INTO leads (user_id, category, followup_contract) VALUES (11, 'follow-up', ?)", (contract,)
            )
        self.conn.commit()
        with patch("routes.leads.get_connection", return_value=self.conn):
            items = list_active_followups(current_user=_current_user())
        self.assertEqual([i["followup_status"] for i in items], [None, "active"])

    def test_map_lead_row_keeps_legacy_followup_contract_compatible(self):
        row = {
            "id": 1,
            "companyName": "ACME",
            "contactName": "John",
            "phone": "+55119999",
            "email": "john@example.com",
            "origin": "Manual",
            "category": "follow-up",
            "customMessage": None,
            "observations": None,
            "agent_type": "agent_1",
            "followup_contract": json.dumps({"phase": "follow-up", "followup_goal": "nurture"}),
            "createdAt": "2026-01-01 10:00:00",
            "lastMovement": "2026-01-01 10:00:00",
            "next_start_at": None,
            "next_description": None,
        }

        mapped = _map_lead_row(row)
        contract = mapped["followup_contract"]
        self.assertIsInstance(contract, dict)
        self.assertEqual(contract["followup_goal"], "nurture")
        self.assertEqual(contract["status"], "active")
        self.assertEqual(contract["attempts"], 0)
        self.assertEqual(contract["max_attempts"], 4)
        self.assertIn("next_followup_at", contract)
        self.assertIsNone(contract["next_followup_at"])
        self.assertEqual(mapped["followup_status"], "active")
        self.assertIsNone(mapped["next_followup_at"])

    def test_start_followup_works_with_legacy_schema_without_mirror_columns(self):
        fd, legacy_db_path = tempfile.mkstemp(suffix="_followup_transition_legacy.db")
        os.close(fd)
        legacy_conn = sqlite3.connect(legacy_db_path)
        legacy_conn.row_factory = sqlite3.Row
        _create_legacy_schema_without_followup_mirror_columns(legacy_conn)
        try:
            cur = legacy_conn.cursor()
            cur.execute(
                "INSERT INTO leads (user_id, category, bot_disabled, bot_disabled_reason, agent_type) VALUES (?, ?, 1, 'meeting_scheduled', ?)",
                (11, "apresentation", "agent_1"),
            )
            lead_id = int(cur.lastrowid)
            legacy_conn.commit()
            _insert_complete_qualification_state(legacy_conn, lead_id=lead_id, user_id=11, mode="agenda")

            payload = StartFollowupPayload(
                lead_id=lead_id,
                agent_type="agent_1",
                meeting_or_session_happened="yes",
            )

            with patch("routes.leads.get_connection", return_value=legacy_conn):
                result = start_followup_transition(
                    payload,
                    current_user=_current_user(),
                )
            self.assertEqual(result["status"], "ok")
        finally:
            legacy_conn.close()
            if os.path.exists(legacy_db_path):
                os.remove(legacy_db_path)


if __name__ == "__main__":
    unittest.main()
