"""
Guarda contra duplo-clique no botão "Enfileirar" do Kanban (item M2).

Testa os métodos REAIS de `MainScreen` — `_enqueue_selected_leads` (assinante) e
`_send_selected_local_leads` (local) — sem GUI: `customtkinter` é substituído por
um módulo falso em `sys.modules` antes do import, e `threading.Thread` do módulo
por um registador, para nenhuma thread chegar a correr.
"""
import os
import sys
import types
import unittest
from unittest.mock import MagicMock

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))


def _install_fake_ctk() -> None:
    """Injecta um `customtkinter` mínimo — o módulo só precisa dele no import
    para a classe base `CTkFrame`; nada aqui cria widgets."""
    if "customtkinter" in sys.modules:
        return
    fake = types.ModuleType("customtkinter")

    class _Widget:
        def __init__(self, *a, **kw):
            pass

        def __getattr__(self, name):
            return lambda *a, **kw: None

    for name in (
        "CTkFrame", "CTkLabel", "CTkButton", "CTkEntry", "CTkFont", "CTkToplevel",
        "CTkRadioButton", "CTkCheckBox", "CTkScrollableFrame", "CTkTextbox",
        "CTkProgressBar", "CTkComboBox", "CTkOptionMenu", "CTkSwitch", "CTkTabview",
        "CTkImage", "StringVar", "BooleanVar", "IntVar", "DoubleVar",
    ):
        setattr(fake, name, type(name, (_Widget,), {}))
    fake.set_appearance_mode = lambda *a, **kw: None
    fake.set_default_color_theme = lambda *a, **kw: None
    sys.modules["customtkinter"] = fake


_install_fake_ctk()

import app.ui.main_screen as ms  # noqa: E402
from app.ui.main_screen import MainScreen  # noqa: E402


class _FakeWidget:
    """Botão/campo simulado: regista o `state` e o texto configurados."""

    def __init__(self):
        self.state = "normal"
        self.text = MainScreen._BULK_ENQUEUE_LABEL
        self.deleted = False

    def configure(self, **kw):
        if "state" in kw:
            self.state = kw["state"]
        if "text" in kw:
            self.text = kw["text"]

    def get(self):
        return ""

    def delete(self, *a):
        self.deleted = True

    def winfo_exists(self):
        return 1


class _FakeScreen:
    """`self` mínimo para correr os handlers reais sem Tk."""

    _BULK_ENQUEUE_LABEL = MainScreen._BULK_ENQUEUE_LABEL
    _BULK_ENQUEUE_BUSY_LABEL = MainScreen._BULK_ENQUEUE_BUSY_LABEL
    _widget_alive = staticmethod(MainScreen._widget_alive)
    _set_bulk_enqueue_busy = MainScreen._set_bulk_enqueue_busy
    _enqueue_selected_leads = MainScreen._enqueue_selected_leads
    _send_selected_local_leads = MainScreen._send_selected_local_leads

    def __init__(self, lead_ids=("lead-1", "lead-2")):
        self._session = {"token": "x"}
        self._kanban_selected = {lid: {} for lid in lead_ids}
        self._bulk_enqueue_busy = False
        self._bulk_enqueue_btn = _FakeWidget()
        self._bulk_msg_entry = _FakeWidget()
        self._bulk_channel_var = MagicMock()
        self._bulk_channel_var.get.return_value = "whatsapp"
        self._after_calls = []
        self.toasts = []

    def _show_enqueue_toast(self, msg, ok=True):
        self.toasts.append((msg, ok))

    def after(self, delay, func=None, *a):
        self._after_calls.append(func)
        return "after-id"

    def run_after_calls(self):
        for fn in list(self._after_calls):
            if fn is not None:
                fn()
        self._after_calls.clear()


class _ThreadRecorder:
    """Substitui `threading.Thread`: regista sem nunca arrancar."""

    def __init__(self):
        self.created = []

    def __call__(self, target=None, daemon=None, **kw):
        self.created.append(target)
        rec = self

        class _T:
            def start(_self):
                rec.started = len(rec.created)

        return _T()


class EnqueueGuardTest(unittest.TestCase):
    def setUp(self):
        self.rec = _ThreadRecorder()
        self._orig_thread = ms.threading.Thread
        ms.threading.Thread = self.rec

    def tearDown(self):
        ms.threading.Thread = self._orig_thread

    # ── Assinante ─────────────────────────────────────────────────────────

    def test_duplo_clique_cria_apenas_um_lote(self):
        """O bug do M2: dois cliques seguidos criavam dois lotes de jobs."""
        screen = _FakeScreen()
        screen._enqueue_selected_leads()
        screen._enqueue_selected_leads()
        self.assertEqual(len(self.rec.created), 1, "o segundo clique não devia enfileirar nada")

    def test_primeiro_clique_marca_ocupado_e_bloqueia_botao(self):
        screen = _FakeScreen()
        screen._enqueue_selected_leads()
        self.assertTrue(screen._bulk_enqueue_busy)
        self.assertEqual(screen._bulk_enqueue_btn.state, "disabled")
        self.assertEqual(screen._bulk_enqueue_btn.text, MainScreen._BULK_ENQUEUE_BUSY_LABEL)
        self.assertEqual(screen._bulk_msg_entry.state, "disabled")

    def test_estado_devolvido_no_fim_permite_novo_clique(self):
        screen = _FakeScreen()
        screen._enqueue_selected_leads()
        screen._set_bulk_enqueue_busy(False)  # o que o `finally` da thread faz
        self.assertFalse(screen._bulk_enqueue_busy)
        self.assertEqual(screen._bulk_enqueue_btn.state, "normal")
        self.assertEqual(screen._bulk_enqueue_btn.text, MainScreen._BULK_ENQUEUE_LABEL)
        self.assertEqual(screen._bulk_msg_entry.state, "normal")

        screen._enqueue_selected_leads()
        self.assertEqual(len(self.rec.created), 2, "depois de devolvido, um novo lote é permitido")

    def test_finally_devolve_estado_mesmo_com_excepcao(self):
        """Com a thread a correr de verdade e a falhar, o estado não fica preso."""
        ms.threading.Thread = self._orig_thread
        screen = _FakeScreen()

        import app.crm_client as crm

        orig = crm.enqueue_whatsapp
        crm.enqueue_whatsapp = MagicMock(side_effect=RuntimeError("boom"))
        try:
            screen._enqueue_selected_leads()
            self.assertTrue(screen._bulk_enqueue_busy)
            # a thread é daemon; esperar pelo agendamento no loop Tk simulado
            for _ in range(200):
                if screen._after_calls:
                    break
                import time
                time.sleep(0.01)
            screen.run_after_calls()
        finally:
            crm.enqueue_whatsapp = orig

        self.assertFalse(screen._bulk_enqueue_busy)
        self.assertEqual(screen._bulk_enqueue_btn.state, "normal")

    def test_seleccao_vazia_nao_marca_ocupado(self):
        screen = _FakeScreen(lead_ids=())
        screen._enqueue_selected_leads()
        self.assertFalse(screen._bulk_enqueue_busy)
        self.assertEqual(len(self.rec.created), 0)

    # ── Conta local ───────────────────────────────────────────────────────

    def test_local_duplo_clique_cria_apenas_um_lote(self):
        screen = _FakeScreen()
        screen._send_selected_local_leads()
        screen._send_selected_local_leads()
        self.assertEqual(len(self.rec.created), 1, "o segundo clique não devia enviar nada")
        self.assertTrue(screen._bulk_enqueue_busy)
        self.assertEqual(screen._bulk_enqueue_btn.state, "disabled")

    def test_local_seleccao_vazia_nao_marca_ocupado(self):
        screen = _FakeScreen(lead_ids=())
        screen._send_selected_local_leads()
        self.assertFalse(screen._bulk_enqueue_busy)
        self.assertEqual(len(self.rec.created), 0)

    # ── Guarda partilhada entre os dois modos ─────────────────────────────

    def test_guarda_e_partilhada_entre_modos(self):
        screen = _FakeScreen()
        screen._enqueue_selected_leads()
        screen._send_selected_local_leads()
        self.assertEqual(len(self.rec.created), 1)


if __name__ == "__main__":
    unittest.main()
