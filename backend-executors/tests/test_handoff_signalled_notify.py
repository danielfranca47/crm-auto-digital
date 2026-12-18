"""Garante que a promessa do escape hatch tem dono.

Quando a Filha nao sabe responder, o `_ESCAPE_HATCH_BLOCK` manda-a dizer "vou confirmar
essa informacao com a equipa" e marcar `signals_structured.handoff_requested = true`. Esse
campo nunca alterou `next_action`, por isso `handoff_policy.apply()` nao o via: o lead ouvia
a promessa e ninguem na equipa era avisado.

`notify_signalled_handoff()` fecha essa lacuna sem tocar na mensagem ja composta --
ao contrario de `apply()`, que troca `message_text` pelo texto generico de handoff.

Ver docs/implementations/fix-escape-hatch-agendamento.md."""

from app.schemas.decision import DecisionOutput
from app.services import handoff_policy


def _decision(
    *,
    next_action="reply",
    handoff_requested=True,
    meeting_scheduled=False,
):
    trace = {
        "child_signals_structured": {"handoff_requested": handoff_requested},
        "mother_signals": {"meeting_scheduled": meeting_scheduled},
    }
    return DecisionOutput(
        next_action=next_action,
        message_text="Vou confirmar essa informacao com a equipa e ja te respondo.",
        questions=[],
        reason="child_reply",
        decision_trace=trace,
    )


def _context(policy="keep_active_notify"):
    return {
        "lead": {"id": 7, "user_id": 3},
        "job": {"id": 11},
        "ai_profile": {"handoff_policy": policy, "identity_mode": "human_agent"},
        "metadata": {"message_id": "wamid.ABC"},
    }


def _spy(monkeypatch, *, notify_raises=False, disable_raises=False):
    calls = []

    def _set_lead_bot_disabled(*args, **kwargs):
        calls.append(("set_lead_bot_disabled", args, kwargs))
        if disable_raises:
            raise RuntimeError("crm down")

    def _log_handoff_requested(*args, **kwargs):
        calls.append(("log_handoff_requested", args, kwargs))
        if notify_raises:
            raise RuntimeError("crm down")

    monkeypatch.setattr(
        handoff_policy.crm_client, "set_lead_bot_disabled", _set_lead_bot_disabled
    )
    monkeypatch.setattr(
        handoff_policy.crm_client, "log_handoff_requested", _log_handoff_requested
    )
    return calls


def _names(calls):
    return [name for name, _args, _kwargs in calls]


def test_keep_active_notify_avisa_sem_desligar_o_bot(monkeypatch):
    calls = _spy(monkeypatch)
    decision = _decision()

    fired = handoff_policy.notify_signalled_handoff(_context(), decision, logger=None)

    assert fired is True
    assert _names(calls) == ["log_handoff_requested"]
    kwargs = calls[0][2]
    assert kwargs["user_id"] == 3
    assert kwargs["lead_id"] == 7
    assert kwargs["job_id"] == 11
    assert kwargs["message_id"] == "wamid.ABC"
    # `reason` escolhe o texto do aviso em backend-crm/services/owner_notifications.py:
    # sem "ai_unsure" o dono leria "Pediu para falar com uma pessoa", que e falso aqui.
    assert kwargs["reason"] == "ai_unsure"
    assert kwargs["policy"] == "keep_active_notify"


def test_nao_toca_na_resposta_da_filha(monkeypatch):
    _spy(monkeypatch)
    decision = _decision()
    texto_antes = decision.message_text

    handoff_policy.notify_signalled_handoff(_context(), decision, logger=None)

    assert decision.message_text == texto_antes
    assert decision.next_action == "reply"
    assert decision.questions == []


def test_nao_duplica_quando_a_rota_ja_e_handoff(monkeypatch):
    calls = _spy(monkeypatch)
    decision = _decision(next_action="handoff")

    fired = handoff_policy.notify_signalled_handoff(_context(), decision, logger=None)

    assert fired is False
    assert calls == []


def test_sem_sinal_nao_avisa(monkeypatch):
    calls = _spy(monkeypatch)
    decision = _decision(handoff_requested=False)

    fired = handoff_policy.notify_signalled_handoff(_context(), decision, logger=None)

    assert fired is False
    assert calls == []


def test_sem_trace_nao_rebenta(monkeypatch):
    calls = _spy(monkeypatch)
    decision = DecisionOutput(next_action="reply", message_text="Ola", reason="x")

    fired = handoff_policy.notify_signalled_handoff(_context(), decision, logger=None)

    assert fired is False
    assert calls == []


def test_disable_bot_desliga_e_avisa(monkeypatch):
    calls = _spy(monkeypatch)
    decision = _decision()

    fired = handoff_policy.notify_signalled_handoff(
        _context(policy="disable_bot"), decision, logger=None
    )

    assert fired is True
    assert _names(calls) == ["set_lead_bot_disabled", "log_handoff_requested"]
    assert calls[0][1] == (7, True)
    assert calls[0][2] == {"reason": "handoff_requested"}


def test_disable_bot_nao_desliga_no_turno_que_gravou_a_marcacao(monkeypatch):
    calls = _spy(monkeypatch)
    decision = _decision(meeting_scheduled=True)

    fired = handoff_policy.notify_signalled_handoff(
        _context(policy="disable_bot"), decision, logger=None
    )

    # O aviso tem de sair na mesma; o bot e que nao pode morrer logo apos marcar.
    assert fired is True
    assert _names(calls) == ["log_handoff_requested"]


def test_politica_de_ignorar_nao_avisa(monkeypatch):
    calls = _spy(monkeypatch)
    decision = _decision()

    fired = handoff_policy.notify_signalled_handoff(
        _context(policy="ignore_override"), decision, logger=None
    )

    assert fired is False
    assert calls == []


def test_falha_do_crm_nao_rebenta(monkeypatch):
    _spy(monkeypatch, notify_raises=True)
    decision = _decision()

    fired = handoff_policy.notify_signalled_handoff(_context(), decision, logger=None)

    assert fired is False


def test_falha_a_desligar_o_bot_nao_impede_o_aviso(monkeypatch):
    calls = _spy(monkeypatch, disable_raises=True)
    decision = _decision()

    fired = handoff_policy.notify_signalled_handoff(
        _context(policy="disable_bot"), decision, logger=None
    )

    assert fired is True
    assert _names(calls) == ["set_lead_bot_disabled", "log_handoff_requested"]
