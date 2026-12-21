"""
Guarda de duplo-clique nos botões de lote que faltavam (item M15).

Cobre os métodos REAIS de `MainScreen`:

- `_save_all_to_crm` — o popup é modal, mas o "Fechar" dele solta o `grab` com a
  thread ainda a correr; sem guarda dava para arrancar um segundo lote.
- `_prospect_selected` — não lança thread, abre o `BulkProspectDialog`; aqui o
  risco é dois diálogos empilhados sobre os mesmos leads.

Sem GUI: `customtkinter` é substituído pelo falso de `fake_ctk`, e
`threading.Thread` do módulo por um registador.
"""
import os
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import fake_ctk  # noqa: E402

fake_ctk.install()

import app.ui.main_screen as ms  # noqa: E402
from app.ui.main_screen import MainScreen  # noqa: E402


class _ThreadRecorder:
    """Substitui `threading.Thread`: regista o alvo sem nunca arrancar."""

    def __init__(self):
        self.created = []

    def __call__(self, target=None, daemon=None, **kw):
        self.created.append(target)

        class _T:
            def start(_self):
                return None

        return _T()


class _EcraFalso:
    """`self` mínimo para correr os handlers reais sem Tk."""

    _SAVE_ALL_LABEL = MainScreen._SAVE_ALL_LABEL
    _SAVE_ALL_BUSY_LABEL = MainScreen._SAVE_ALL_BUSY_LABEL
    _widget_alive = staticmethod(MainScreen._widget_alive)
    _set_save_all_busy = MainScreen._set_save_all_busy
    _save_all_to_crm = MainScreen._save_all_to_crm

    def __init__(self, resultados=2):
        self._session = {"token": "x"}
        self._results = [
            {"name": f"Lead {i}", "phone": "", "website": "", "address": ""}
            for i in range(resultados)
        ]
        self._save_all_busy = False
        self._save_all_btn = fake_ctk.FakeWidget(text=self._SAVE_ALL_LABEL)
        self._after_calls = []

    def after(self, delay, func=None, *a):
        self._after_calls.append(func)
        return "after-id"

    def run_after_calls(self):
        for fn in list(self._after_calls):
            if fn is not None:
                fn()
        self._after_calls.clear()


class GuardarTodosTest(unittest.TestCase):
    def setUp(self):
        fake_ctk.reset()
        self.rec = _ThreadRecorder()
        self._orig = ms.threading.Thread
        ms.threading.Thread = self.rec

    def tearDown(self):
        ms.threading.Thread = self._orig

    def test_duplo_clique_cria_apenas_um_lote(self):
        ecra = _EcraFalso()
        ecra._save_all_to_crm()
        ecra._save_all_to_crm()
        self.assertEqual(len(self.rec.created), 1)

    def test_primeiro_clique_trava_o_botao(self):
        ecra = _EcraFalso()
        ecra._save_all_to_crm()
        self.assertTrue(ecra._save_all_busy)
        self.assertEqual(ecra._save_all_btn.state, "disabled")
        self.assertEqual(ecra._save_all_btn.text, MainScreen._SAVE_ALL_BUSY_LABEL)

    def test_estado_devolvido_no_fim_permite_novo_clique(self):
        ecra = _EcraFalso()
        ecra._save_all_to_crm()
        with patch("app.crm_client.create_lead", return_value={"status": "created"}):
            self.rec.created[0]()          # corre o que a thread teria corrido
        ecra.run_after_calls()
        self.assertFalse(ecra._save_all_busy)
        self.assertEqual(ecra._save_all_btn.state, "normal")
        self.assertEqual(ecra._save_all_btn.text, MainScreen._SAVE_ALL_LABEL)
        ecra._save_all_to_crm()
        self.assertEqual(len(self.rec.created), 2)

    def test_finally_devolve_estado_mesmo_com_excepcao(self):
        ecra = _EcraFalso()
        ecra._save_all_to_crm()
        with patch("app.crm_client.create_lead", side_effect=RuntimeError("boom")):
            # `create_lead` é apanhado lead a lead; forçamos o rebentamento mais
            # acima, no próprio `enumerate`, para exercitar o `finally`.
            ecra._results = None
            with self.assertRaises(TypeError):
                self.rec.created[0]()
        ecra.run_after_calls()
        self.assertFalse(ecra._save_all_busy)
        self.assertEqual(ecra._save_all_btn.state, "normal")

    def test_popup_fechado_a_meio_nao_rebenta(self):
        ecra = _EcraFalso()
        ecra._save_all_to_crm()
        with patch("app.crm_client.create_lead", return_value={"status": "created"}):
            self.rec.created[0]()
        # O utilizador fechou o popup: o label já não existe.
        for w in fake_ctk.created:
            w.destroy()
        ecra.run_after_calls()   # não deve levantar nada

    def test_botao_continua_travado_depois_de_fechar_o_popup(self):
        """Fechar o popup solta o `grab`, mas o botão tem de continuar travado."""
        ecra = _EcraFalso()
        ecra._save_all_to_crm()
        for w in fake_ctk.created:
            w.destroy()          # popup fechado, thread ainda a correr
        ecra._save_all_to_crm()  # segundo clique no botão do header
        self.assertEqual(len(self.rec.created), 1)

    def test_sem_resultados_nao_marca_ocupado(self):
        ecra = _EcraFalso(resultados=0)
        ecra._save_all_to_crm()
        self.assertEqual(len(self.rec.created), 0)
        self.assertFalse(ecra._save_all_busy)
        self.assertEqual(ecra._save_all_btn.state, "normal")

    def test_header_reconstruido_a_meio_nasce_travado(self):
        """Pesquisa nova durante o lote: o botão novo já nasce desactivado."""
        ecra = _EcraFalso()
        ecra._save_all_to_crm()
        ecra._save_all_btn = fake_ctk.FakeWidget(text=MainScreen._SAVE_ALL_LABEL)
        ecra._set_save_all_busy(ecra._save_all_busy)   # o que o header faz
        self.assertEqual(ecra._save_all_btn.state, "disabled")

    def test_botao_destruido_nao_rebenta(self):
        ecra = _EcraFalso()
        ecra._save_all_btn.destroy()
        ecra._save_all_to_crm()
        self.assertTrue(ecra._save_all_busy)   # guarda funciona na mesma


class _EcraProspeccao:
    """`self` mínimo para `_prospect_selected`."""

    _widget_alive = staticmethod(MainScreen._widget_alive)
    _prospect_selected = MainScreen._prospect_selected

    def __init__(self, leads=2):
        self._session = {"token": "x"}
        self._selected_leads = {f"l{i}": {"name": f"Lead {i}"} for i in range(leads)}
        self._bulk_prospect_dialog = None


class _DialogoFalso(fake_ctk.FakeWidget):
    """Conta `lift`/`focus`, que é o que o segundo clique deve fazer."""

    criados: list = []

    def __init__(self, master=None, leads=None, session=None):
        super().__init__()
        self.leads = list(leads or [])
        self.lifts = 0
        self.focuses = 0
        _DialogoFalso.criados.append(self)

    def lift(self):
        self.lifts += 1

    def focus(self):
        self.focuses += 1


class ProspectarTest(unittest.TestCase):
    """O risco aqui não é lote a dobrar: é diálogo empilhado sobre os mesmos leads."""

    def setUp(self):
        _DialogoFalso.criados = []
        self._patch = patch(
            "app.ui.bulk_prospect_dialog.BulkProspectDialog", _DialogoFalso
        )
        self._patch.start()

    def tearDown(self):
        self._patch.stop()

    def test_duplo_clique_abre_apenas_um_dialogo(self):
        ecra = _EcraProspeccao()
        ecra._prospect_selected()
        ecra._prospect_selected()
        self.assertEqual(len(_DialogoFalso.criados), 1)

    def test_segundo_clique_traz_o_dialogo_a_frente(self):
        ecra = _EcraProspeccao()
        ecra._prospect_selected()
        ecra._prospect_selected()
        dialogo = _DialogoFalso.criados[0]
        self.assertEqual((dialogo.lifts, dialogo.focuses), (1, 1))

    def test_dialogo_fechado_deixa_abrir_outro(self):
        ecra = _EcraProspeccao()
        ecra._prospect_selected()
        _DialogoFalso.criados[0].destroy()
        ecra._prospect_selected()
        self.assertEqual(len(_DialogoFalso.criados), 2)

    def test_dialogo_recebe_os_leads_seleccionados(self):
        ecra = _EcraProspeccao(leads=3)
        ecra._prospect_selected()
        self.assertEqual(len(_DialogoFalso.criados[0].leads), 3)

    def test_sem_leads_nao_abre_nada(self):
        ecra = _EcraProspeccao(leads=0)
        ecra._prospect_selected()
        self.assertEqual(len(_DialogoFalso.criados), 0)


if __name__ == "__main__":
    unittest.main()
