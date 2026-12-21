"""Aviso de "o servidor está a acordar" para os ecrãs de entrada.

Porquê: pedir o código e confirmar o código **não podem ser repetidos** (o código
é de uso único e cada pedido conta para o limite anti-spam de envio), por isso ali
o arranque a frio do backend só é absorvido pela espera — que pode chegar aos 45 s
(`http_client.T_WRITE`). Sem sinal de vida, o utilizador fecha a app a pensar que
encravou.

Usa o label de erro que cada ecrã já tem, em âmbar: não há widget novo nem thread
nova, só um `after` agendado e cancelado com a espera.
"""
from __future__ import annotations

#: Tempo até o aviso aparecer. Curto o suficiente para apanhar um arranque a
#: frio, longo o suficiente para nunca aparecer numa resposta normal.
AVISO_APOS_MS = 8000

AVISO_TEXTO = "O servidor está a acordar — isto pode demorar até um minuto…"

_COR_AVISO = "#F59E0B"  # âmbar: é espera, não é falha
_COR_ERRO = "#EF4444"   # vermelho dos labels de erro dos ecrãs


class AvisoArranqueMixin:
    """Dá a um ecrã com `self._error` o aviso de servidor a acordar.

    O ecrã chama `_agendar_aviso_arranque()` quando começa a esperar e
    `_cancelar_aviso_arranque()` quando acaba (normalmente dentro do
    `_set_loading`).
    """

    _aviso_arranque_id = None
    #: Só mexemos na cor do label se o aviso chegou mesmo a aparecer: senão
    #: pintávamos de vermelho mensagens de outra cor (ex.: "Novo código enviado!").
    _aviso_arranque_visivel = False

    def _agendar_aviso_arranque(self) -> None:
        self._cancelar_aviso_arranque()
        try:
            self._aviso_arranque_id = self.after(AVISO_APOS_MS, self._mostrar_aviso_arranque)
        except Exception:
            self._aviso_arranque_id = None

    def _mostrar_aviso_arranque(self) -> None:
        self._aviso_arranque_id = None
        try:
            label = getattr(self, "_error", None)
            if label is None or not label.winfo_exists():
                return
            # Não pisar uma mensagem de erro que já esteja no ecrã.
            if (label.cget("text") or "").strip():
                return
            label.configure(text=AVISO_TEXTO, text_color=_COR_AVISO)
            self._aviso_arranque_visivel = True
        except Exception:
            pass

    def _cancelar_aviso_arranque(self) -> None:
        if self._aviso_arranque_id is not None:
            try:
                self.after_cancel(self._aviso_arranque_id)
            except Exception:
                pass
            self._aviso_arranque_id = None
        if not self._aviso_arranque_visivel:
            return
        self._aviso_arranque_visivel = False
        try:
            label = getattr(self, "_error", None)
            if label is None or not label.winfo_exists():
                return
            if (label.cget("text") or "") == AVISO_TEXTO:
                label.configure(text="", text_color=_COR_ERRO)
            else:
                # Houve mensagem de erro entretanto: devolve-lhe o vermelho, que
                # o aviso pode ter trocado por âmbar.
                label.configure(text_color=_COR_ERRO)
        except Exception:
            pass
