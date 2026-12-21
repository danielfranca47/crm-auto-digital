"""
Sinal de vida enquanto o servidor acorda (item M16, fase 2).

Pedir e confirmar o código não podem ser repetidos, por isso a espera nos ecrãs
de entrada pode chegar aos 45 s. Estes testes garantem que o utilizador vê que a
app está viva — e que o aviso nunca tapa nem pinta de errado uma mensagem real.
"""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import fake_ctk  # noqa: E402

fake_ctk.install()

from app.ui.server_wakeup_notice import (  # noqa: E402
    AVISO_APOS_MS,
    AVISO_TEXTO,
    AvisoArranqueMixin,
)


class _EcraFalso(AvisoArranqueMixin):
    """Ecrã mínimo: um label de erro e um `after` que não espera de verdade."""

    def __init__(self):
        self._error = fake_ctk.FakeWidget(text="")
        self.agendado: list = []   # (ms, callback)
        self.cancelado: list = []
        self._proximo_id = 0

    def after(self, ms, callback=None):
        self._proximo_id += 1
        self.agendado.append((ms, callback))
        return f"after#{self._proximo_id}"

    def after_cancel(self, ident):
        self.cancelado.append(ident)

    # ── ajudas de teste ───────────────────────────────────────────────────
    def passar_o_tempo(self):
        """Corre o último callback agendado, como faria o Tk ao fim do prazo."""
        _, callback = self.agendado[-1]
        callback()

    @property
    def cores(self):
        return [c["text_color"] for c in self._error.configure_calls if "text_color" in c]


class AvisoArranqueTest(unittest.TestCase):
    def setUp(self):
        self.ecra = _EcraFalso()

    def test_aparece_ao_fim_do_prazo(self):
        self.ecra._agendar_aviso_arranque()
        self.assertEqual(self.ecra.agendado[-1][0], AVISO_APOS_MS)
        self.assertEqual(self.ecra._error.text, "")  # nada antes do prazo
        self.ecra.passar_o_tempo()
        self.assertEqual(self.ecra._error.text, AVISO_TEXTO)
        self.assertEqual(self.ecra.cores[-1], "#F59E0B")  # âmbar: espera, não falha

    def test_resposta_rapida_cancela_sem_mostrar_nada(self):
        self.ecra._agendar_aviso_arranque()
        ident = self.ecra._aviso_arranque_id
        self.ecra._cancelar_aviso_arranque()
        self.assertEqual(self.ecra.cancelado, [ident])
        self.assertEqual(self.ecra._error.text, "")
        self.assertEqual(self.ecra.cores, [])  # nem sequer tocou na cor

    def test_aviso_e_limpo_quando_a_espera_acaba(self):
        self.ecra._agendar_aviso_arranque()
        self.ecra.passar_o_tempo()
        self.ecra._cancelar_aviso_arranque()
        self.assertEqual(self.ecra._error.text, "")
        self.assertEqual(self.ecra.cores[-1], "#EF4444")  # label volta ao vermelho

    def test_erro_depois_do_aviso_fica_vermelho(self):
        """Ordem real: o worker escreve o erro e só depois corre o `finally`."""
        self.ecra._agendar_aviso_arranque()
        self.ecra.passar_o_tempo()
        self.ecra._error.configure(text="Não deu para confirmar o código a tempo.")
        self.ecra._cancelar_aviso_arranque()
        self.assertIn("a tempo", self.ecra._error.text)  # mensagem preservada
        self.assertEqual(self.ecra.cores[-1], "#EF4444")

    def test_nao_tapa_mensagem_que_ja_estava_no_ecra(self):
        self.ecra._error.configure(text="Novo código enviado!", text_color="#10B981")
        self.ecra._agendar_aviso_arranque()
        self.ecra.passar_o_tempo()
        self.assertEqual(self.ecra._error.text, "Novo código enviado!")
        self.ecra._cancelar_aviso_arranque()
        # Nunca apareceu: a cor da mensagem de sucesso não é mexida.
        self.assertEqual(self.ecra.cores, ["#10B981"])

    def test_agendar_duas_vezes_nao_deixa_relogio_orfao(self):
        self.ecra._agendar_aviso_arranque()
        primeiro = self.ecra._aviso_arranque_id
        self.ecra._agendar_aviso_arranque()
        self.assertEqual(self.ecra.cancelado, [primeiro])
        self.assertNotEqual(self.ecra._aviso_arranque_id, primeiro)

    def test_widget_destruido_nao_rebenta(self):
        self.ecra._agendar_aviso_arranque()
        self.ecra._error.destroy()
        self.ecra.passar_o_tempo()          # não deve levantar
        self.ecra._cancelar_aviso_arranque()  # nem este


class EcrasUsamOAvisoTest(unittest.TestCase):
    """Os dois ecrãs de entrada ligam mesmo o aviso ao seu `_set_loading`."""

    def _ecra(self, modulo):
        import importlib
        return importlib.import_module(modulo)

    def test_login_e_otp_herdam_e_chamam(self):
        for modulo, classe in (
            ("app.ui.login_screen", "LoginScreen"),
            ("app.ui.otp_screen", "OtpScreen"),
        ):
            with self.subTest(modulo=modulo):
                cls = getattr(self._ecra(modulo), classe)
                self.assertTrue(issubclass(cls, AvisoArranqueMixin))
                import inspect
                fonte = inspect.getsource(cls._set_loading)
                self.assertIn("_agendar_aviso_arranque", fonte)
                self.assertIn("_cancelar_aviso_arranque", fonte)


if __name__ == "__main__":
    unittest.main()
