"""
Timeouts e repetições do crm_client (item M1).

Garante que:
  - chamadas idempotentes sobrevivem a falhas de rede passageiras;
  - o enfileiramento de WhatsApp/Email NUNCA é repetido (criaria job a dobrar);
  - erros HTTP não são repetidos;
  - nenhuma chamada fica sem timeout, e as escritas usam o timeout de escrita.
"""
import os
import re
import sys
import unittest
from unittest.mock import MagicMock, patch

import requests

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import app.crm_client as crm  # noqa: E402

SESSION = {"access_token": "test-jwt-token"}


def _resp(json_data: dict, status_code: int = 200) -> MagicMock:
    resp = MagicMock()
    resp.status_code = status_code
    resp.ok = status_code < 400
    resp.json.return_value = json_data
    if status_code >= 400:
        resp.raise_for_status.side_effect = requests.HTTPError(f"HTTP {status_code}")
    else:
        resp.raise_for_status.return_value = None
    return resp


class RetryIdempotenteTest(unittest.TestCase):
    """O que é seguro repetir, repete-se — e o utilizador não vê erro nenhum."""

    def setUp(self):
        # não esperar de verdade entre tentativas
        self._backoff = crm._RETRY_BACKOFF
        crm._RETRY_BACKOFF = (0.0, 0.0)

    def tearDown(self):
        crm._RETRY_BACKOFF = self._backoff

    @patch("app.crm_client.requests.request")
    def test_create_lead_sobrevive_a_dois_timeouts(self, mock_req):
        mock_req.side_effect = [
            requests.exceptions.ReadTimeout("read timed out"),
            requests.exceptions.ReadTimeout("read timed out"),
            _resp({"id": 42, "status": "exists"}),
        ]
        result = crm.create_lead(SESSION, name="ACME", phone="351912345678")
        self.assertEqual(result["id"], 42)
        self.assertEqual(mock_req.call_count, 3)

    @patch("app.crm_client.requests.request")
    def test_create_lead_sobrevive_a_ligacao_caida(self, mock_req):
        mock_req.side_effect = [
            requests.exceptions.ConnectionError("conn reset"),
            _resp({"id": 7}),
        ]
        self.assertEqual(crm.create_lead(SESSION, name="ACME", phone="351912345678")["id"], 7)
        self.assertEqual(mock_req.call_count, 2)

    @patch("app.crm_client.requests.request")
    def test_create_lead_desiste_depois_de_tres_tentativas(self, mock_req):
        mock_req.side_effect = requests.exceptions.ReadTimeout("read timed out")
        with self.assertRaises(requests.exceptions.ReadTimeout):
            crm.create_lead(SESSION, name="ACME", phone="351912345678")
        self.assertEqual(mock_req.call_count, 3)

    @patch("app.crm_client.requests.request")
    def test_create_lead_sem_telefone_nao_repete(self, mock_req):
        """Sem telefone não há deduplicação no backend — repetir criaria duplicado."""
        mock_req.side_effect = requests.exceptions.ReadTimeout("read timed out")
        with self.assertRaises(requests.exceptions.ReadTimeout):
            crm.create_lead(SESSION, name="ACME", phone="")
        self.assertEqual(mock_req.call_count, 1)

    @patch("app.crm_client.requests.request")
    def test_erro_http_nao_e_repetido(self, mock_req):
        mock_req.return_value = _resp({"detail": "telefone inválido"}, status_code=400)
        with self.assertRaises(requests.HTTPError):
            crm.create_lead(SESSION, name="ACME", phone="351912345678")
        self.assertEqual(mock_req.call_count, 1)

    @patch("app.crm_client.requests.request")
    def test_move_lead_category_repete(self, mock_req):
        mock_req.side_effect = [
            requests.exceptions.ReadTimeout("read timed out"),
            _resp({"ok": True}),
        ]
        crm.move_lead_category(SESSION, 101, "in-progress")
        self.assertEqual(mock_req.call_count, 2)

    @patch("app.crm_client.requests.request")
    def test_get_leads_kanban_repete(self, mock_req):
        mock_req.side_effect = [
            requests.exceptions.ReadTimeout("read timed out"),
            _resp([{"id": 1, "category": "to-prospect"}]),
        ]
        self.assertEqual(len(crm.get_leads_kanban(SESSION)), 1)
        self.assertEqual(mock_req.call_count, 2)


class NaoRepetirTest(unittest.TestCase):
    """O enfileiramento não pode ser repetido: criaria jobs duplicados."""

    def setUp(self):
        self._backoff = crm._RETRY_BACKOFF
        crm._RETRY_BACKOFF = (0.0, 0.0)

    def tearDown(self):
        crm._RETRY_BACKOFF = self._backoff

    @patch("app.crm_client.requests.request")
    def test_enqueue_whatsapp_nao_repete(self, mock_req):
        mock_req.side_effect = requests.exceptions.ReadTimeout("read timed out")
        with self.assertRaises(requests.exceptions.ReadTimeout):
            crm.enqueue_whatsapp(SESSION, [1, 2], message="olá")
        self.assertEqual(mock_req.call_count, 1)

    @patch("app.crm_client.requests.request")
    def test_enqueue_email_nao_repete(self, mock_req):
        mock_req.side_effect = requests.exceptions.ReadTimeout("read timed out")
        with self.assertRaises(requests.exceptions.ReadTimeout):
            crm.enqueue_email(SESSION, [1, 2], message="olá")
        self.assertEqual(mock_req.call_count, 1)

    @patch("app.crm_client.requests.request")
    def test_polling_nao_repete(self, mock_req):
        """O próximo tick do polling já é a repetição — não empilhar tentativas."""
        mock_req.side_effect = requests.exceptions.ReadTimeout("read timed out")
        with self.assertRaises(requests.exceptions.ReadTimeout):
            crm.get_whatsapp_recent(SESSION)
        self.assertEqual(mock_req.call_count, 1)


class TimeoutsDeclaradosTest(unittest.TestCase):
    """Nenhuma chamada sem timeout, nenhum número solto no módulo."""

    def setUp(self):
        with open(crm.__file__, encoding="utf-8") as fh:
            self.src = fh.read()

    def test_sem_timeouts_numericos_soltos(self):
        soltos = re.findall(r"timeout=\d+", self.src)
        self.assertEqual(soltos, [], f"timeouts por nomear: {soltos}")

    def test_todas_as_chamadas_tem_timeout(self):
        """Cada chamada a _request/_request_idempotent passa um timeout nomeado."""
        chamadas = re.findall(
            r"_request(?:_idempotent)?\((?:[^()]|\([^()]*\))*?\)", self.src, re.S
        )
        # tira as definições dos helpers e o reencaminhamento interno
        # (`_request(method, url, session, **kwargs)` dentro de
        # `_request_idempotent`, onde o timeout vem nos kwargs de quem chamou)
        chamadas = [c for c in chamadas if "method: str" not in c and "**kwargs" not in c]
        sem_timeout = [c for c in chamadas if "timeout=" not in c]
        self.assertEqual(sem_timeout, [], f"chamadas sem timeout: {sem_timeout}")

    def test_constantes_sao_tuplos_connect_read(self):
        for nome in ("_T_READ", "_T_WRITE", "_T_HEAVY"):
            valor = getattr(crm, nome)
            self.assertIsInstance(valor, tuple, f"{nome} devia ser (connect, read)")
            self.assertEqual(len(valor), 2)
            self.assertGreaterEqual(valor[1], 30, f"{nome}: read curto demais")

    def test_escrita_usa_timeout_de_escrita(self):
        self.assertGreaterEqual(crm._T_WRITE[1], crm._T_READ[1])
        self.assertGreaterEqual(crm._T_HEAVY[1], crm._T_WRITE[1])


if __name__ == "__main__":
    unittest.main()
