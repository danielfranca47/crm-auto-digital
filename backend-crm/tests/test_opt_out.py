import os
import sqlite3
import sys
import unittest

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from database import ensure_contact_opt_outs_table
from services import opt_out

REQUESTS = [
    "PARAR",
    "parar",
    "Pare!",
    "STOP!",
    "stop, obrigado",
    "Parar por favor",
    "Sair",
    "Descadastrar",
    "Não quero receber mais mensagens. PARAR",
    "Não quero receber mais mensagens",
    "não quero mais mensagens",
    "Olá. Parem de me enviar mensagens.",
    "para de me mandar mensagens",
    "Não me mandem mais nada",
    "Podem remover o meu número?",
    "retirem o meu contacto",
    "Não me contactem",
    "não me contatem mais",
    "[Áudio]: parar",
]

NORMAL_MESSAGES = [
    "",
    "posso cancelar a marcação?",
    "não quero a relaxante",
    "não quero cancelar",
    "vou sair agora, falamos depois",
    "quero sair daí às 15h",
    "pare de me mandar áudio",
    "não quero receber mais mensagens de promoção, só o lembrete",
    "para quando é possível?",
    "para",
    "quero parar de ter dores nas costas",
    "Durante a massagem posso desligar o som?",
    "não me contactem antes das 10h",
    "não quero receber a tabela",
    "o meu número mudou",
]


class DetectOptOutTest(unittest.TestCase):
    def test_requests_are_detected(self):
        missed = [m for m in REQUESTS if not opt_out.detect_opt_out(m)]

        self.assertEqual(missed, [])

    def test_normal_messages_are_not_opt_out(self):
        wrong = [m for m in NORMAL_MESSAGES if opt_out.detect_opt_out(m)]

        self.assertEqual(wrong, [])


class OptOutRegistryTest(unittest.TestCase):
    def setUp(self):
        self.conn = sqlite3.connect(":memory:")
        self.conn.row_factory = sqlite3.Row
        ensure_contact_opt_outs_table(self.conn)

    def tearDown(self):
        self.conn.close()

    def _register(self, phone="+351912345678", user_id=1):
        return opt_out.register_opt_out(self.conn, user_id=user_id, phone=phone, source="rule")

    def test_registered_number_cannot_receive(self):
        self.assertTrue(self._register())

        self.assertFalse(opt_out.can_send_automatically(self.conn, 1, "+351912345678"))

    def test_same_number_in_other_formats_is_blocked(self):
        self._register()

        for phone in ("351912345678", "+351 912 345 678", "912345678"):
            self.assertTrue(opt_out.is_opted_out(self.conn, 1, phone), phone)

    def test_other_number_and_other_account_are_not_blocked(self):
        self._register()

        self.assertTrue(opt_out.can_send_automatically(self.conn, 1, "+351912345679"))
        self.assertTrue(opt_out.can_send_automatically(self.conn, 2, "+351912345678"))

    def test_second_request_does_not_duplicate(self):
        self._register()

        self.assertFalse(self._register(phone="912345678"))
        count = self.conn.execute("SELECT COUNT(*) FROM contact_opt_outs").fetchone()[0]
        self.assertEqual(count, 1)

    def test_revoke_allows_sending_and_a_new_request_blocks_again(self):
        self._register()

        self.assertEqual(opt_out.revoke_opt_out(self.conn, user_id=1, phone="+351912345678"), 1)
        self.assertTrue(opt_out.can_send_automatically(self.conn, 1, "+351912345678"))
        self.assertTrue(self._register())
        self.assertTrue(opt_out.is_opted_out(self.conn, 1, "+351912345678"))

    def test_empty_phone_registers_nothing(self):
        self.assertFalse(self._register(phone=""))
        self.assertTrue(opt_out.can_send_automatically(self.conn, 1, None))


if __name__ == "__main__":
    unittest.main()
