"""Opt-out no executor: nenhum envio sai sem a reserva do CRM ou a verificação de permissão."""

from __future__ import annotations

import os
import sys
from dataclasses import dataclass, field
from typing import Any, Dict, List

import pytest

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.clients import crm_client
from app.runners import whatsapp as runner

PHONE = "+351912345678"
ACTIONS = [
    {"type": "send_message", "content": "Mensagem do fluxo"},
    {"type": "send_media", "media_url": "https://exemplo.test/foto.jpg"},
]


@dataclass
class _Decision:
    next_action: str = "reply"
    reason: str = "ok"
    message_text: str = "Primeira frase da resposta. Segunda frase da resposta."
    suggested_category: str | None = None
    category_reason: str | None = None
    outcome: str | None = None
    kanban_highlight: str | None = None
    signals: List[str] = field(default_factory=list)
    confidence: float = 0.9
    decision_trace: Dict[str, Any] = field(default_factory=dict)
    questions: List[str] = field(default_factory=list)
    system_actions: List[Dict[str, Any]] = field(default_factory=list)
    suppress_llm_response: bool = False
    pre_send_media: Any = None

    def model_dump(self) -> Dict[str, Any]:
        return {"next_action": self.next_action, "reason": self.reason}


class _World:
    """CRM e Core falsos: regista o que sai para o contacto."""

    def __init__(self, monkeypatch):
        self.sent: List[str] = []
        self.completed: Dict[str, Any] = {}
        self.permission_checks: List[Dict[str, Any]] = []
        self.allowed = True
        self.reserve_status = "reserved"
        self.decision = _Decision()
        self.conflict_message = None

        def _permission(**kwargs):
            self.permission_checks.append(kwargs)
            return self.allowed

        def _register(payload):
            if self.reserve_status == "opted_out":
                return {"status": "opted_out"}
            return {"status": "reserved", "outbound_event_id": 1, "message_id": 2}

        def _send_text(payload):
            self.sent.append(payload["text"])
            return {"provider_message_id": "pmid"}

        def _send_media(payload):
            self.sent.append(payload["media_url"])
            return {"provider_message_id": "pmid-media"}

        context = {
            "lead": {"id": 10, "user_id": 99, "phone": PHONE},
            "history": [],
            "ai_profile": {},
            "playbook": {},
            "metadata": {"provider": "uazapi", "instance_id": "inst-1", "message_id": "m-1", "phone": PHONE},
        }
        job = {"id": 123, "type": "whatsapp.inbound.n8n", "status": "pending", "payload": {"lead_id": 10}}

        patch = monkeypatch.setattr
        patch(runner.crm_client, "claim_job", lambda *a, **k: {"normalized": {"attempts": 1}})
        patch(runner.crm_client, "get_job", lambda job_id: job)
        patch(runner.crm_client, "get_whatsapp_execution_context", lambda job_id: context)
        patch(runner.crm_client, "check_send_permission", _permission)
        patch(runner.crm_client, "register_whatsapp_outbound", _register)
        patch(runner.crm_client, "attach_whatsapp_outbound_provider", lambda *a: {})
        patch(runner.crm_client, "mark_whatsapp_outbound_sent", lambda *a: {"status": "sent"})
        patch(runner.crm_client, "complete_job", lambda job_id, result: self.completed.update(result))
        patch(runner.core_client, "send_whatsapp_message", _send_text)
        patch(runner.core_client, "send_whatsapp_media", _send_media)
        patch(runner.decision_engine, "decide", lambda context, logger=None: self.decision)
        patch(runner.meeting_scheduler, "handle_meeting_scheduled", lambda *a, **k: self.conflict_message)
        patch(runner.meeting_scheduler, "handle_meeting_cancel_or_reschedule", lambda *a, **k: None)
        patch("time.sleep", lambda seconds: None)

    def run(self) -> int:
        return runner.execute_job("123", runner.logging.getLogger("test"))


@pytest.fixture
def world(monkeypatch):
    return _World(monkeypatch)


def test_allowed_contact_receives_everything(world):
    world.decision.system_actions = ACTIONS
    world.decision.pre_send_media = [{"media_url": "https://exemplo.test/video.mp4", "media_type": "video"}]

    assert world.run() == 0
    assert len(world.sent) == 5
    assert world.permission_checks[0] == {"user_id": 99, "lead_id": 10, "phone": PHONE}


@pytest.mark.parametrize("phase_trigger", [False, True])
def test_refused_reservation_sends_nothing(world, phase_trigger):
    world.allowed = False
    world.reserve_status = "opted_out"
    world.decision.system_actions = ACTIONS + ([{"type": "mark_phase_triggered"}] if phase_trigger else [])
    world.decision.pre_send_media = [{"media_url": "https://exemplo.test/video.mp4"}]

    assert world.run() == 0
    assert world.sent == []
    assert world.completed["outbound_status"] == "opted_out"
    assert "system_actions" not in world.completed


def test_sales_flow_without_llm_reply_is_blocked(world):
    world.allowed = False
    world.decision = _Decision(next_action="ignore", suppress_llm_response=True, system_actions=ACTIONS)

    assert world.run() == 0
    assert world.sent == []
    assert world.completed["outbound_status"] == "skipped_suppress_llm"


def test_meeting_conflict_correction_is_blocked(world):
    world.allowed = False
    world.reserve_status = "opted_out"
    world.conflict_message = "Esse horário já não está livre."

    assert world.run() == 0
    assert world.sent == []


def test_stop_between_bubbles_cuts_the_rest(world):
    """O "parar" chega depois da primeira bolha: media, segunda bolha e fluxo já não saem."""
    world.allowed = False
    world.decision.system_actions = ACTIONS
    world.decision.pre_send_media = [{"media_url": "https://exemplo.test/video.mp4"}]

    assert world.run() == 0
    assert world.sent == ["Primeira frase da resposta."]


def test_no_answer_from_crm_means_no_send(world, monkeypatch):
    def _unreachable(**kwargs):
        raise crm_client.CRMClientError("Erro de rede do CRM", error_type="network")

    monkeypatch.setattr(runner.crm_client, "check_send_permission", _unreachable)
    world.decision = _Decision(next_action="ignore", suppress_llm_response=True, system_actions=ACTIONS)

    assert world.run() == 0
    assert world.sent == []


@pytest.mark.parametrize("answer, expected", [({"allowed": True}, True), ({"allowed": False}, False), ({}, False)])
def test_client_only_allows_an_explicit_yes(monkeypatch, answer, expected):
    calls = []

    class _Response:
        status_code = 200
        is_success = True

        def json(self):
            return answer

    def _send_request(method, url, **kwargs):
        calls.append((method, url, kwargs.get("json")))
        return _Response()

    monkeypatch.setattr(crm_client, "_send_request", _send_request)

    assert crm_client.check_send_permission(user_id=99, lead_id=10, phone=PHONE) is expected
    method, url, body = calls[0]
    assert method == "POST" and url.endswith("/api/internal/contacts/send-permission")
    assert PHONE not in url and body["phone"] == PHONE
