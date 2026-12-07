from __future__ import annotations

import os
import sys
import types
from dataclasses import dataclass, field
from typing import Any, Dict, List

sys.path.append(os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

if "httpx" not in sys.modules:
    httpx_stub = types.ModuleType("httpx")

    class RequestError(Exception):
        pass

    class _Resp:
        status_code = 500
        text = ""

        def __init__(self, status_code: int = 500, text: str = "", json_data=None):
            self.status_code = status_code
            self.text = text
            self._json_data = json_data or {}

        @property
        def is_success(self) -> bool:
            return 200 <= self.status_code < 300

        def json(self):
            return self._json_data

    class Client:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def request(self, *args, **kwargs):
            return _Resp()

    httpx_stub.RequestError = RequestError
    httpx_stub.Client = Client
    httpx_stub.Response = _Resp
    sys.modules["httpx"] = httpx_stub

if "pydantic_settings" not in sys.modules:
    pydantic_settings_stub = types.ModuleType("pydantic_settings")

    class BaseSettings:
        def __init__(self, **kwargs):
            for key, value in kwargs.items():
                setattr(self, key, value)

    def SettingsConfigDict(**kwargs):
        return dict(**kwargs)

    pydantic_settings_stub.BaseSettings = BaseSettings
    pydantic_settings_stub.SettingsConfigDict = SettingsConfigDict
    sys.modules["pydantic_settings"] = pydantic_settings_stub

from app.clients import crm_client
from app.runners import whatsapp as runner


@dataclass
class _DummyDecision:
    next_action: str = "reply"
    reason: str = "ok"
    message_text: str = "Mensagem de follow-up"
    suggested_category: str | None = None
    category_reason: str | None = None
    outcome: str | None = None
    kanban_highlight: str | None = None
    signals: List[str] = field(default_factory=list)
    confidence: float = 0.9
    decision_trace: Dict[str, Any] = field(default_factory=dict)
    questions: List[str] = field(default_factory=list)
    # Fluxo de Venda (branching engine) passou a ler decision.system_actions
    # (app/runners/whatsapp.py) para separar envios de ações de estado.
    system_actions: List[Dict[str, Any]] = field(default_factory=list)

    def model_dump(self) -> Dict[str, Any]:
        return {
            "next_action": self.next_action,
            "reason": self.reason,
            "message_text": self.message_text,
            "suggested_category": self.suggested_category,
            "category_reason": self.category_reason,
            "outcome": self.outcome,
            "kanban_highlight": self.kanban_highlight,
            "signals": self.signals,
            "confidence": self.confidence,
            "decision_trace": self.decision_trace,
            "questions": self.questions,
        }


def test_followup_tick_job_uses_synthetic_in_reply_and_completes(monkeypatch):
    calls: Dict[str, Any] = {}

    def _claim_job(job_id: str, lease_owner: str, ttl_seconds: int):
        return {"job": {"id": int(job_id), "attempts": 1}, "normalized": {"attempts": 1}}

    def _get_job(job_id: str):
        return {
            "id": int(job_id),
            "type": "whatsapp.followup.tick",
            "status": "pending",
            "payload": {"lead_id": 10, "user_id": 99, "due_at": "2026-01-01T10:00:00Z"},
            "attempts": 1,
        }

    def _get_ctx(job_id: str):
        return {
            "job": {"id": int(job_id), "payload": {"lead_id": 10, "user_id": 99}},
            "lead": {
                "id": 10,
                "user_id": 99,
                "phone": "+5511999999999",
                "contactName": "Maria",
                "followup_contract": {
                    "followup_goal": "nurture_interest",
                    "outcome": "warm",
                    "followup_variant": "sdr_scheduler",
                    "attempts": 0,
                    "max_attempts": 4,
                    "meeting_happened": True,
                    "meeting_or_session_happened": "yes",
                    "proposal_sent": True,
                    "operator_note": "quer validar com sócio",
                    "status": "active",
                    "next_followup_at": "2026-01-01T10:00:00Z",
                },
            },
            "history": [],
            "ai_profile": {},
            "playbook": {},
            "metadata": {"provider": "uazapi", "instance_id": "inst-1"},
        }

    def _register_outbound(payload: Dict[str, Any]):
        calls["outbound_payload"] = payload
        return {
            "status": "already_sent",
            "outbound_event_status": "sent",
            "provider_message_id": "pmid-1",
            "outbound_event_id": 1,
            "message_id": 12,
        }

    monkeypatch.setattr(runner.crm_client, "claim_job", _claim_job)
    monkeypatch.setattr(runner.crm_client, "get_job", _get_job)
    monkeypatch.setattr(runner.crm_client, "get_whatsapp_execution_context", _get_ctx)
    def _decide(context, logger=None):
        calls["decision_context"] = context
        return _DummyDecision()

    monkeypatch.setattr(runner.decision_engine, "decide", _decide)
    monkeypatch.setattr(runner.meeting_scheduler, "handle_meeting_scheduled", lambda context, decision, logger=None: None)
    monkeypatch.setattr(runner.crm_client, "register_whatsapp_outbound", _register_outbound)
    monkeypatch.setattr(runner.crm_client, "complete_job", lambda job_id, result: {"ok": True})

    rc = runner.execute_job("123", runner.logging.getLogger("test"))
    assert rc == 0
    assert calls["outbound_payload"]["in_reply_to_message_id"] == "followup:123:2026-01-01T10:00:00Z"
    followup_ctx = (calls["decision_context"].get("metadata") or {}).get("followup_context") or {}
    assert followup_ctx.get("followup_goal") == "nurture_interest"
    assert followup_ctx.get("followup_variant") == "sdr_scheduler"
    assert (calls["decision_context"].get("metadata") or {}).get("inbound_message_text") == "followup_tick_auto_trigger"


def test_followup_tick_job_fail_reports_retryable(monkeypatch):
    fail_calls: Dict[str, Any] = {}

    monkeypatch.setattr(
        runner.crm_client,
        "claim_job",
        lambda job_id, lease_owner, ttl_seconds: {"job": {"id": int(job_id), "attempts": 1}, "normalized": {"attempts": 1}},
    )
    monkeypatch.setattr(
        runner.crm_client,
        "get_job",
        lambda job_id: {
            "id": int(job_id),
            "type": "whatsapp.followup.tick",
            "status": "pending",
            "payload": {"lead_id": 10, "user_id": 99, "due_at": "2026-01-01T10:00:00Z"},
            "attempts": 1,
        },
    )
    monkeypatch.setattr(
        runner.crm_client,
        "get_whatsapp_execution_context",
        lambda job_id: {
            "job": {"id": int(job_id), "payload": {"lead_id": 10, "user_id": 99}},
            "lead": {"id": 10, "user_id": 99, "phone": "+5511999999999"},
            "history": [],
            "ai_profile": {},
            "playbook": {},
            "metadata": {"provider": "uazapi", "instance_id": "inst-1"},
        },
    )
    monkeypatch.setattr(runner.decision_engine, "decide", lambda context, logger=None: _DummyDecision())
    monkeypatch.setattr(runner.meeting_scheduler, "handle_meeting_scheduled", lambda context, decision, logger=None: None)

    def _raise_reserve(payload: Dict[str, Any]):
        raise crm_client.CRMClientError("transient", status_code=503, error_type="network")

    monkeypatch.setattr(runner.crm_client, "register_whatsapp_outbound", _raise_reserve)

    def _fail_job(job_id: str, error: str, details: Dict[str, Any] | None = None):
        fail_calls["details"] = details
        return {"ok": True}

    monkeypatch.setattr(runner.crm_client, "fail_job", _fail_job)

    rc = runner.execute_job("123", runner.logging.getLogger("test"))
    assert rc == 1
    assert fail_calls["details"]["retryable"] is True


def test_meeting_persist_failure_reschedules_job_without_sending(monkeypatch):
    """Falha do CRM ao gravar a marcação não termina o worker nem envia "está marcado"."""
    fail_calls: Dict[str, Any] = {}
    sent: List[Dict[str, Any]] = []

    monkeypatch.setattr(
        runner.crm_client,
        "claim_job",
        lambda job_id, lease_owner, ttl_seconds: {"job": {"id": int(job_id), "attempts": 1}, "normalized": {"attempts": 1}},
    )
    monkeypatch.setattr(
        runner.crm_client,
        "get_job",
        lambda job_id: {
            "id": int(job_id),
            "type": "whatsapp.followup.tick",
            "status": "pending",
            "payload": {"lead_id": 10, "user_id": 99, "due_at": "2026-01-01T10:00:00Z"},
            "attempts": 1,
        },
    )
    monkeypatch.setattr(
        runner.crm_client,
        "get_whatsapp_execution_context",
        lambda job_id: {
            "job": {"id": int(job_id), "payload": {"lead_id": 10, "user_id": 99}},
            "lead": {"id": 10, "user_id": 99, "phone": "+5511999999999"},
            "history": [],
            "ai_profile": {},
            "playbook": {},
            "metadata": {"provider": "uazapi", "instance_id": "inst-1"},
        },
    )
    monkeypatch.setattr(runner.decision_engine, "decide", lambda context, logger=None: _DummyDecision())

    def _raise_persist(context, decision, logger=None):
        raise crm_client.CRMClientError("Erro do CRM (status=500)", status_code=500)

    monkeypatch.setattr(runner.meeting_scheduler, "handle_meeting_scheduled", _raise_persist)
    monkeypatch.setattr(runner.crm_client, "register_whatsapp_outbound", lambda payload: sent.append(payload))

    def _fail_job(job_id: str, error: str, details: Dict[str, Any] | None = None):
        fail_calls["details"] = details
        return {"ok": True}

    monkeypatch.setattr(runner.crm_client, "fail_job", _fail_job)

    rc = runner.execute_job("123", runner.logging.getLogger("test"))
    assert rc == 1
    assert fail_calls["details"]["retryable"] is True
    assert fail_calls["details"]["error_type"] == "meeting_persist_failure"
    assert sent == []


@dataclass
class _SendDecision(_DummyDecision):
    pre_send_media: Any = None


def _run_agent_reply(monkeypatch, message_text: str) -> Dict[str, Any]:
    """Corre uma resposta normal do agente até ao fim e devolve o que o CRM e o WhatsApp receberam."""
    import time

    seen: Dict[str, Any] = {"whatsapp": []}
    # A 2.ª bolha só sai com autorização do CRM (opt-out)
    monkeypatch.setattr(runner.crm_client, "check_send_permission", lambda **kwargs: True)
    monkeypatch.setattr(
        runner.crm_client,
        "claim_job",
        lambda job_id, lease_owner, ttl_seconds: {"job": {"id": int(job_id), "attempts": 1}, "normalized": {"attempts": 1}},
    )
    monkeypatch.setattr(
        runner.crm_client,
        "get_job",
        lambda job_id: {
            "id": int(job_id),
            "type": "whatsapp.inbound.n8n",
            "status": "pending",
            "payload": {"lead_id": 10, "user_id": 99},
            "attempts": 1,
        },
    )
    monkeypatch.setattr(
        runner.crm_client,
        "get_whatsapp_execution_context",
        lambda job_id: {
            "job": {"id": int(job_id), "payload": {"lead_id": 10, "user_id": 99}},
            "lead": {"id": 10, "user_id": 99, "phone": "+5511999999999", "contactName": "Ana"},
            "history": [],
            "ai_profile": {},
            "playbook": {},
            "metadata": {"provider": "uazapi", "instance_id": "inst-1", "message_id": "wamid-1"},
        },
    )
    monkeypatch.setattr(runner.decision_engine, "decide", lambda context, logger=None: _SendDecision(message_text=message_text))
    monkeypatch.setattr(runner.meeting_scheduler, "handle_meeting_scheduled", lambda context, decision, logger=None: None)

    def _reserve(payload: Dict[str, Any]):
        seen["stored"] = payload["body"]
        return {"status": "reserved", "outbound_event_status": "reserved", "outbound_event_id": 7, "message_id": 12}

    def _send(payload: Dict[str, Any]):
        seen["whatsapp"].append(payload["text"])
        return {"provider_message_id": "pmid-1"}

    def _mark_sent(outbound_event_id: int, payload: Dict[str, Any]):
        seen["mark_sent"] = payload
        return {"status": "sent"}

    monkeypatch.setattr(runner.crm_client, "register_whatsapp_outbound", _reserve)
    monkeypatch.setattr(runner.core_client, "send_whatsapp_message", _send)
    monkeypatch.setattr(runner.crm_client, "attach_whatsapp_outbound_provider", lambda event_id, payload: {"provider_message_id": "pmid-1"})
    monkeypatch.setattr(runner.crm_client, "mark_whatsapp_outbound_sent", _mark_sent)
    monkeypatch.setattr(runner.crm_client, "complete_job", lambda job_id, result: {"ok": True})
    monkeypatch.setattr(time, "sleep", lambda seconds: None)  # pausa entre as partes da mensagem

    assert runner.execute_job("123", runner.logging.getLogger("test")) == 0
    return seen


def test_link_in_its_own_paragraph_reaches_crm_as_has_link(monkeypatch):
    """O CRM guarda só a primeira parte; é `has_link` que lhe diz que o link saiu (carrinho do Agente 02)."""
    link = "https://pay.hotmart.com/X123"
    seen = _run_agent_reply(monkeypatch, f"Perfeito, Ana! Vou te mandar o acesso agora.\n\n{link}")
    assert "http" not in seen["stored"]
    assert seen["whatsapp"] == ["Perfeito, Ana! Vou te mandar o acesso agora.", link]
    assert seen["mark_sent"]["has_link"] is True


def test_reply_without_link_reaches_crm_without_has_link(monkeypatch):
    seen = _run_agent_reply(monkeypatch, "Perfeito, Ana! Qual é o melhor horário para você?\n\nFico à espera.")
    assert seen["mark_sent"]["has_link"] is False


def _tick_with_saved_message(monkeypatch, saved: str) -> str:
    """Corre um tick com uma mensagem guardada no painel e devolve o texto que ia sair."""
    reserved: Dict[str, Any] = {}
    monkeypatch.setattr(
        runner.crm_client,
        "claim_job",
        lambda job_id, lease_owner, ttl_seconds: {"job": {"id": int(job_id), "attempts": 1}, "normalized": {"attempts": 1}},
    )
    monkeypatch.setattr(
        runner.crm_client,
        "get_job",
        lambda job_id: {
            "id": int(job_id),
            "type": "whatsapp.followup.tick",
            "status": "pending",
            "payload": {"lead_id": 10, "user_id": 99, "due_at": "2026-01-01T10:00:00Z"},
            "attempts": 1,
        },
    )
    monkeypatch.setattr(
        runner.crm_client,
        "get_whatsapp_execution_context",
        lambda job_id: {
            "job": {"id": int(job_id), "payload": {"lead_id": 10, "user_id": 99}},
            "lead": {
                "id": 10,
                "user_id": 99,
                "phone": "+5511999999999",
                "contactName": "Maria",
                "followup_contract": {
                    "followup_variant": "sdr_scheduler",
                    "status": "active",
                    "attempts": 1,
                    "max_attempts": 4,
                    "scheduled_message": {"content": saved, "edited_by_user": True},
                },
            },
            "history": [],
            "ai_profile": {},
            "playbook": {},
            "metadata": {"provider": "uazapi", "instance_id": "inst-1"},
        },
    )
    monkeypatch.setattr(
        runner.decision_engine,
        "decide",
        lambda context, logger=None: _DummyDecision(message_text="Oi Maria, conseguiu ver a proposta?"),
    )
    monkeypatch.setattr(runner.meeting_scheduler, "handle_meeting_scheduled", lambda context, decision, logger=None: None)

    def _reserve(payload: Dict[str, Any]):
        reserved["body"] = payload["body"]
        return {"status": "already_sent", "outbound_event_status": "sent", "provider_message_id": "pmid-1", "outbound_event_id": 1, "message_id": 12}

    monkeypatch.setattr(runner.crm_client, "register_whatsapp_outbound", _reserve)
    monkeypatch.setattr(runner.crm_client, "complete_job", lambda job_id, result: {"ok": True})
    assert runner.execute_job("123", runner.logging.getLogger("test")) == 0
    return reserved["body"]


def test_saved_message_with_placeholders_is_replaced_by_the_agent_message(monkeypatch):
    assert _tick_with_saved_message(monkeypatch, "Oi {{nome_lead}}, conseguiu ver a proposta?") == "Oi Maria, conseguiu ver a proposta?"


def test_saved_message_without_placeholders_is_sent_as_saved(monkeypatch):
    saved = "Oi Maria, aqui vai o resumo que combinamos."
    assert _tick_with_saved_message(monkeypatch, saved) == saved
