import os
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import patch

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

from fastapi import HTTPException
from services.followup_channel_context import resolve_followup_tick_channel_context


def _create_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE jobs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER,
            type TEXT,
            payload TEXT,
            status TEXT
        );
        CREATE TABLE leads (
            id INTEGER PRIMARY KEY,
            user_id INTEGER,
            phone TEXT
        );
        INSERT INTO leads (id, user_id, phone) VALUES (77, 11, '+351912000000');
        """
    )
    conn.commit()


class FollowupChannelContextTest(unittest.TestCase):
    def setUp(self):
        fd, self.db_path = tempfile.mkstemp(suffix="_followup_channel_context.db")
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

    def test_resolves_from_active_core_connection_by_user(self):
        with patch(
            "core_client.fetch_core_whatsapp_connection_by_user",
            return_value={
                "instance_id": "inst-core-active",
                "provider": "uazapi",
                "connection_status": "active",
                "phone_e164": "+55118888",
            },
        ):
            ctx = resolve_followup_tick_channel_context(self.conn, lead_id=77, user_id=11)

        self.assertEqual(ctx["instance_id"], "inst-core-active")
        self.assertEqual(ctx["provider"], "uazapi")
        # O phone_e164 da ligação é o número do negócio: o destino é o contato.
        self.assertEqual(ctx["phone"], "+351912000000")

    def test_never_returns_phone_of_lead_from_another_user(self):
        with patch(
            "core_client.fetch_core_whatsapp_connection_by_user",
            return_value={
                "instance_id": "inst-other",
                "provider": "uazapi",
                "connection_status": "active",
                "phone_e164": "+55118888",
            },
        ):
            ctx = resolve_followup_tick_channel_context(self.conn, lead_id=77, user_id=12)

        self.assertIsNone(ctx["phone"])

    def test_falls_back_to_latest_inbound_when_core_connection_not_found(self):
        self.conn.execute(
            """
            INSERT INTO jobs (user_id, type, payload, status)
            VALUES (11, 'whatsapp.inbound.n8n', '{"lead_id": 77, "instance_id": "inst-1", "provider": "uazapi", "phone": "+55119999"}', 'completed')
            """
        )
        self.conn.commit()

        with patch(
            "core_client.fetch_core_whatsapp_connection_by_user",
            side_effect=HTTPException(status_code=404, detail="Connection not found"),
        ):
            ctx = resolve_followup_tick_channel_context(self.conn, lead_id=77, user_id=11)
        self.assertEqual(ctx["instance_id"], "inst-1")
        self.assertEqual(ctx["provider"], "uazapi")

    def test_raises_early_when_core_connection_is_inactive(self):
        with patch(
            "core_client.fetch_core_whatsapp_connection_by_user",
            return_value={
                "instance_id": "inst-inactive",
                "provider": "uazapi",
                "connection_status": "inactive",
            },
        ):
            with self.assertRaises(HTTPException) as ctx:
                resolve_followup_tick_channel_context(self.conn, lead_id=77, user_id=11)
        self.assertEqual(ctx.exception.status_code, 400)

    def test_raises_when_no_valid_inbound_context(self):
        self.conn.execute(
            """
            INSERT INTO jobs (user_id, type, payload, status)
            VALUES (11, 'whatsapp.inbound.n8n', '{"lead_id": 77}', 'completed')
            """
        )
        self.conn.commit()

        with patch(
            "core_client.fetch_core_whatsapp_connection_by_user",
            side_effect=HTTPException(status_code=404, detail="Connection not found"),
        ):
            with self.assertRaises(HTTPException) as ctx:
                resolve_followup_tick_channel_context(self.conn, lead_id=77, user_id=11)
        self.assertEqual(ctx.exception.status_code, 400)


if __name__ == "__main__":
    unittest.main()
