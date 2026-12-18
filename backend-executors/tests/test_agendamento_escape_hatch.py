"""O travao "quando nao souber, nao invente" nas duas fases de agendamento.

Pre-agendamento (p3a) e Agendamento (p3b) carregam a Base de Conhecimento
(`_build_knowledge_reference_block`) mas nao tinham o `_ESCAPE_HATCH_BLOCK`: conhecimento
carregado sem regra de contencao e a combinacao que produz resposta inventada com aparencia
de certeza, no pior momento possivel -- o lead esta a aceitar um horario e faz a ultima
pergunta antes de confirmar.

O contrato de saida tem de declarar `handoff_requested`, senao a instrucao do travao
contradiz o schema pedido. E a ressalva da agenda tem de estar la, senao "fora do knowledge"
faz a Filha prometer confirmar horarios que tem a frente.

Ver docs/implementations/fix-escape-hatch-agendamento.md."""

from app.services import decision_engine
from app.services.orchestrator_models import MotherDecision


_HATCH_MARKER = "QUANDO NÃO SOUBER RESPONDER"
_HATCH_PROMISE = "Vou confirmar essa informação com a equipa e já te respondo."
_AGENDA_SCOPE_MARKER = "LIMITE DA REGRA SEGUINTE"


def _mother(route_to) -> MotherDecision:
    return MotherDecision(
        route_to=route_to,
        perceived_category=route_to,
        confidence=0.9,
        reason="teste",
    )


def _context(category):
    return {
        "lead": {"id": 1, "category": category},
        "ai_profile": {
            "agent_mode": "agenda",
            "template_key": "sdr_padrao",
            "timezone": "Europe/Lisbon",
        },
        "playbook": {"template_key": "sdr_padrao"},
        "history": [],
        "knowledge_items": {},
        "knowledge_media": {},
    }


def _pre_prompt(message="pode ser quinta às 15h"):
    return decision_engine._build_child_prompt_pre_agendamento(
        _context("pre-agendamento"), message, _mother("pre-agendamento")
    )


def _sched_prompt(message="pode ser quinta às 15h"):
    return decision_engine._build_child_prompt_agendamento(
        _context("agendamento"), message, _mother("agendamento")
    )


def test_pre_agendamento_tem_o_travao():
    prompt = _pre_prompt()
    assert _HATCH_MARKER in prompt
    assert _HATCH_PROMISE in prompt
    assert "signals_structured.handoff_requested = true" in prompt


def test_agendamento_tem_o_travao():
    prompt = _sched_prompt()
    assert _HATCH_MARKER in prompt
    assert _HATCH_PROMISE in prompt
    assert "signals_structured.handoff_requested = true" in prompt


def test_pre_agendamento_declara_handoff_requested_no_schema():
    # Sem isto o travao mandaria preencher um campo que o schema de saida nao lista.
    prompt = _pre_prompt()
    assert '"checkin_at_iso": "YYYY-MM-DDTHH:MM:SS", "handoff_requested": false' in prompt


def test_agendamento_declara_handoff_requested_no_schema():
    prompt = _sched_prompt()
    assert '"meeting_service": null, "handoff_requested": false' in prompt


def test_travao_vem_depois_do_conhecimento_em_ambas_as_fases():
    # Mesma posicao relativa que nas outras quatro Filhas: a regra fecha o bloco de
    # conhecimento a que se aplica.
    for prompt in (_pre_prompt(), _sched_prompt()):
        assert prompt.index(_AGENDA_SCOPE_MARKER) < prompt.index(_HATCH_MARKER)


def test_ressalva_da_agenda_presente_em_ambas_as_fases():
    for prompt in (_pre_prompt(), _sched_prompt()):
        assert _AGENDA_SCOPE_MARKER in prompt
        assert "tabela_de_dias" in prompt
        assert "sem prometer confirmar com a equipa" in prompt


def test_checkin_proactivo_nao_leva_o_travao():
    """O check-in e uma mensagem que o bot inicia: o lead nao perguntou nada, e o ramo
    manda explicitamente NAO preencher signals_structured."""
    prompt = _pre_prompt(message="preagendamento_checkin_trigger")
    assert _HATCH_MARKER not in prompt
    assert _AGENDA_SCOPE_MARKER not in prompt
    assert '"signals_structured": null' in prompt


def test_confirmacao_mantem_handoff_requested_no_bloco_de_sinais():
    """Quando a marcacao e gravada no mesmo turno, o bloco SINAIS DA MARCACAO substitui
    checkin_at_iso. Tem de continuar a admitir handoff_requested, senao o travao morre
    exactamente no turno em que o lead faz a ultima pergunta antes de confirmar."""
    context = _context("pre-agendamento")
    context["history"] = [
        {"model": "outbound", "body": "Consigo quinta às 15h. Fica assim?"},
        {"model": "inbound", "body": "sim, pode ser"},
    ]
    mother = MotherDecision(
        route_to="pre-agendamento",
        perceived_category="pre-agendamento",
        confidence=0.9,
        reason="meeting_scheduled",
        signals={"meeting_scheduled": True},
    )
    prompt = decision_engine._build_child_prompt_pre_agendamento(
        context, "sim, pode ser", mother
    )

    assert "SINAIS DA MARCAÇÃO" in prompt
    assert '"handoff_requested": false|true' in prompt
    assert _HATCH_MARKER in prompt
