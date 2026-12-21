"""`customtkinter` falso para testar o ecrã sem GUI.

`customtkinter` não está instalado em todas as máquinas de desenvolvimento, e
mesmo instalado abrir janelas num teste é lento e frágil. Este módulo injecta um
substituto em `sys.modules` **antes** de importar `app.ui.main_screen`: o módulo
só precisa do `CTkFrame` como classe base no import; os widgets criados em tempo
de execução passam a ser objectos que registam o que lhes foi configurado.

Para o teste na janela verdadeira (com CustomTkinter a sério), ver os guiões de
`docs/` — este módulo é só para os testes automatizados.
"""
from __future__ import annotations

import sys
import types

#: Todos os widgets criados desde o último `reset()`, pela ordem de criação.
created: list = []


class FakeWidget:
    """Widget que regista texto, estado e chamadas a `configure`."""

    def __init__(self, *args, **kwargs):
        self.kwargs = dict(kwargs)
        self.text = kwargs.get("text", "")
        self.state = kwargs.get("state", "normal")
        self.configure_calls: list = []
        self.destroyed = False
        created.append(self)

    # ── API usada pelo main_screen ────────────────────────────────────────
    def configure(self, **kwargs):
        self.configure_calls.append(dict(kwargs))
        if "text" in kwargs:
            self.text = kwargs["text"]
        if "state" in kwargs:
            self.state = kwargs["state"]

    def cget(self, key):
        return {"text": self.text, "state": self.state}.get(key, self.kwargs.get(key))

    def get(self):
        return ""

    def delete(self, *args):
        return None

    def destroy(self):
        self.destroyed = True

    def winfo_exists(self):
        return 0 if self.destroyed else 1

    def winfo_children(self):
        return []

    def __getattr__(self, name):
        # pack/grid/title/geometry/grab_set/resizable/bind/after_cancel/...
        return lambda *a, **kw: None


_WIDGET_NAMES = (
    "CTkFrame", "CTkLabel", "CTkButton", "CTkEntry", "CTkFont", "CTkToplevel",
    "CTkRadioButton", "CTkCheckBox", "CTkScrollableFrame", "CTkTextbox",
    "CTkProgressBar", "CTkComboBox", "CTkOptionMenu", "CTkSwitch", "CTkTabview",
    "CTkImage", "CTkSegmentedButton", "CTk",
)


class FakeVar:
    def __init__(self, value=None, **kwargs):
        self._value = value

    def get(self):
        return self._value

    def set(self, value):
        self._value = value


def install() -> types.ModuleType:
    """Põe o `customtkinter` falso em `sys.modules` (idempotente)."""
    existente = sys.modules.get("customtkinter")
    if isinstance(existente, types.ModuleType) and getattr(existente, "_is_fake", False):
        return existente

    fake = types.ModuleType("customtkinter")
    fake._is_fake = True
    for name in _WIDGET_NAMES:
        setattr(fake, name, type(name, (FakeWidget,), {}))
    for name in ("StringVar", "BooleanVar", "IntVar", "DoubleVar"):
        setattr(fake, name, type(name, (FakeVar,), {}))
    fake.set_appearance_mode = lambda *a, **kw: None
    fake.set_default_color_theme = lambda *a, **kw: None
    sys.modules["customtkinter"] = fake
    return fake


def reset() -> None:
    """Esquece os widgets criados até agora."""
    created.clear()


def labels_com(texto: str) -> list:
    """Widgets cujo texto actual contém `texto`."""
    return [w for w in created if texto.lower() in (w.text or "").lower()]
