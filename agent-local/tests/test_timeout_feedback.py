"""
O que o utilizador vê quando o servidor não responde a tempo (item M1).

Antes, um timeout aparecia como "✗ N erros" — mesmo quando o servidor tinha
concluído a operação. Agora tem de aparecer como "sem resposta a tempo", e no
Kanban o ecrã vai buscar a verdade ao servidor em vez de afirmar que falhou.
"""
import os
import sys
import unittest
from unittest.mock import MagicMock

import requests

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import fake_ctk  # noqa: E402  (vizinho deste ficheiro, em tests/)

fake_ctk.install()

import app.crm_client as crm  # noqa: E402
import app.ui.main_screen as ms  # noqa: E402
from app.ui.main_screen import MainScreen  # noqa: E402


class _ThreadSincrona:
    """Substitui `threading.Thread`: corre o alvo já, na mesma thread."""

    def __init__(self, target=None, daemon=None, **kwargs):
        self._target = target

    def start(self):
        if self._target:
            self._target()


class _FakeScreen:
    """`self` mínimo para correr os handlers reais sem Tk."""

    _BULK_ENQUEUE_LABEL = MainScreen._BULK_ENQUEUE_LABEL
    _BULK_ENQUEUE_BUSY_LABEL = MainScreen._BULK_ENQUEUE_BUSY_LABEL
    _widget_alive = staticmethod(MainScreen._widget_alive)
    _SAVE_ALL_LABEL = MainScreen._SAVE_ALL_LABEL
    _SAVE_ALL_BUSY_LABEL = MainScreen._SAVE_ALL_BUSY_LABEL
    _set_bulk_enqueue_busy = MainScreen._set_bulk_enqueue_busy
    _set_save_all_busy = MainScreen._set_save_all_busy
    _save_all_to_crm = MainScreen._save_all_to_crm
    _enqueue_selected_leads = MainScreen._enqueue_selected_leads

    def __init__(self, results=(), lead_ids=("l1", "l2")):
        self._session = {"access_token": "x"}
        self._results = list(results)
        self._kanban_selected = {lid: lid for lid in lead_ids}
        self._bulk_enqueue_busy = False
        self._bulk_enqueue_btn = fake_ctk.FakeWidget(text=MainScreen._BULK_ENQUEUE_LABEL)
        self._bulk_msg_entry = fake_ctk.FakeWidget()
        self._bulk_channel_var = MagicMock()
        self._bulk_channel_var.get.return_value = "whatsapp"
        self._kanban_content = fake_ctk.FakeWidget()
        self._save_all_busy = False
        self._save_all_btn = fake_ctk.FakeWidget(text=MainScreen._SAVE_ALL_LABEL)
        self.toasts: list = []
        self.reloads = 0
        self._after_calls: list = []

    # ── peças do ecrã que os handlers tocam ───────────────────────────────
    def _show_enqueue_toast(self, msg, ok=True):
        self.toasts.append((msg, ok))

    def _refresh_bulk_bar(self):
        return None

    def _reload_kanban(self, container, subscriber):
        self.reloads += 1

    def after(self, delay, func=None, *args):
        self._after_calls.append(func)
        return "after-id"

    def run_after_calls(self):
        for fn in list(self._after_calls):
            if fn is not None:
                fn()
        self._after_calls.clear()


class GuardarTodosNoCrmTest(unittest.TestCase):
    """O popup de "Guardar todos no CRM" conta a verdade."""

    def setUp(self):
        fake_ctk.reset()
        self._thread = ms.threading.Thread
        ms.threading.Thread = _ThreadSincrona
        self._create_lead = crm.create_lead

    def tearDown(self):
        ms.threading.Thread = self._thread
        crm.create_lead = self._create_lead

    def _correr(self, side_effect, n=1):
        crm.create_lead = MagicMock(side_effect=side_effect)
        leads = [{"name": f"Lead {i}", "phone": f"35191111111{i}"} for i in range(n)]
        screen = _FakeScreen(results=leads)
        screen._save_all_to_crm()
        screen.run_after_calls()
        return screen

    def _resumo(self) -> str:
        textos = [w.text for w in fake_ctk.created if w.text]
        finais = [t for t in textos if "guardado" in t.lower() or "erro" in t.lower()
                  or "sem resposta" in t.lower() or "já existia" in t.lower()]
        self.assertTrue(finais, f"nenhum resumo encontrado em {textos}")
        return finais[-1]

    def test_timeout_nao_e_reportado_como_erro(self):
        self._correr(requests.exceptions.ReadTimeout("read timed out"))
        resumo = self._resumo()
        self.assertIn("sem resposta a tempo", resumo.lower())
        self.assertNotIn("✗", resumo)

    def test_timeout_diz_que_pode_ter_sido_guardado(self):
        self._correr(requests.exceptions.ReadTimeout("read timed out"))
        self.assertIn("pode", self._resumo().lower())

    def test_erro_http_continua_a_ser_erro_com_motivo(self):
        self._correr(requests.HTTPError("HTTP 400 telefone inválido"))
        resumo = self._resumo()
        self.assertIn("✗", resumo)
        self.assertIn("1 erro", resumo)
        self.assertIn("400", resumo)

    def test_lote_misto_separa_as_tres_contagens(self):
        screen = self._correr(
            [
                {"id": 1},                                        # guardado
                {"id": 2, "status": "exists"},                    # já existia
                requests.exceptions.ReadTimeout("read timed out"),  # indeterminado
            ],
            n=3,
        )
        resumo = self._resumo()
        self.assertIn("1 guardado", resumo)
        self.assertIn("1 já existia", resumo)
        self.assertIn("1 sem resposta", resumo)
        self.assertEqual(crm.create_lead.call_count, 3)
        self.assertEqual(screen._results[0]["name"], "Lead 0")

    def test_sucesso_total_nao_fala_de_erros(self):
        self._correr([{"id": 1}], n=1)
        resumo = self._resumo()
        self.assertIn("1 guardado", resumo)
        self.assertNotIn("erro", resumo.lower())
        self.assertNotIn("sem resposta", resumo.lower())


class EnfileirarTest(unittest.TestCase):
    """No Kanban, um timeout avisa e vai verificar — não grita erro."""

    def setUp(self):
        fake_ctk.reset()
        self._thread = ms.threading.Thread
        ms.threading.Thread = _ThreadSincrona
        self._enqueue = crm.enqueue_whatsapp

    def tearDown(self):
        ms.threading.Thread = self._thread
        crm.enqueue_whatsapp = self._enqueue

    def _correr(self, exc):
        crm.enqueue_whatsapp = MagicMock(side_effect=exc)
        screen = _FakeScreen()
        screen._enqueue_selected_leads()
        screen.run_after_calls()
        return screen

    def test_timeout_avisa_em_vez_de_erro(self):
        screen = self._correr(requests.exceptions.ReadTimeout("read timed out"))
        msg, ok = screen.toasts[0]
        self.assertIn("sem resposta a tempo", msg.lower())
        self.assertIn("pode ter sido enfileirado", msg.lower())
        self.assertNotIn("✗ Erro", msg)
        self.assertFalse(ok)

    def test_timeout_recarrega_o_kanban(self):
        screen = self._correr(requests.exceptions.ReadTimeout("read timed out"))
        self.assertEqual(screen.reloads, 1, "tem de ir buscar o estado real ao servidor")

    def test_timeout_nao_repete_o_enfileiramento(self):
        self._correr(requests.exceptions.ReadTimeout("read timed out"))
        self.assertEqual(crm.enqueue_whatsapp.call_count, 1)

    def test_erro_real_continua_a_ser_erro(self):
        screen = self._correr(requests.HTTPError("HTTP 500"))
        msg, ok = screen.toasts[0]
        self.assertIn("✗ Erro", msg)
        self.assertFalse(ok)
        self.assertEqual(screen.reloads, 0)

    def test_estado_devolvido_em_qualquer_dos_casos(self):
        for exc in (requests.exceptions.ReadTimeout("t"), requests.HTTPError("HTTP 500")):
            screen = self._correr(exc)
            self.assertFalse(screen._bulk_enqueue_busy)
            self.assertEqual(screen._bulk_enqueue_btn.state, "normal")


if __name__ == "__main__":
    unittest.main()
