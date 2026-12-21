"""
Timeouts e repetições da autenticação (item M16).

A entrada na app tem de sobreviver a um backend a acordar — mas sem nunca gastar
o código do utilizador nem mandar emails a dobrar. Por isso há duas metades:
o que repete, e o que em vez de repetir explica o que fazer a seguir.
"""
import os
import re
import sys
import unittest
from unittest.mock import MagicMock, patch

import requests

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import app.auth as auth  # noqa: E402
import app.http_client as http_client  # noqa: E402
from app.auth import AuthError  # noqa: E402


def _resp(json_data, status_code: int = 200) -> MagicMock:
    resp = MagicMock()
    resp.status_code = status_code
    resp.ok = status_code < 400
    resp.json.return_value = json_data
    return resp


_TIMEOUT = requests.exceptions.ReadTimeout("read timed out")


class _SemEspera(unittest.TestCase):
    """Base: não esperar de verdade entre tentativas."""

    def setUp(self):
        self._backoff = http_client.RETRY_BACKOFF
        http_client.RETRY_BACKOFF = (0.0, 0.0)

    def tearDown(self):
        http_client.RETRY_BACKOFF = self._backoff


class RepeteTest(_SemEspera):
    """Chamadas seguras de repetir sobrevivem a falhas passageiras."""

    @patch("app.auth.requests.post")
    def test_refresh_sobrevive_a_dois_timeouts(self, mock_post):
        mock_post.side_effect = [_TIMEOUT, _TIMEOUT, _resp({"access_token": "novo-token"})]
        self.assertEqual(auth.refresh_access_token("refresh-abc"), "novo-token")
        self.assertEqual(mock_post.call_count, 3)

    @patch("app.auth.requests.post")
    def test_refresh_desiste_com_mensagem_clara(self, mock_post):
        mock_post.side_effect = _TIMEOUT
        with self.assertRaises(AuthError) as ctx:
            auth.refresh_access_token("refresh-abc")
        self.assertIn("renovar a sessão a tempo", str(ctx.exception))
        self.assertEqual(mock_post.call_count, 3)

    @patch("app.auth._get_user_name", return_value="Daniel")
    @patch("app.auth.check_subscription", return_value={"subscription_status": "active"})
    @patch("app.auth.requests.post")
    def test_login_sobrevive_a_dois_timeouts(self, mock_post, _subs, _nome):
        mock_post.side_effect = [_TIMEOUT, _TIMEOUT, _resp({"access_token": "tok"})]
        resultado = auth.login("a@b.pt", "senha")
        self.assertEqual(resultado["access_token"], "tok")
        self.assertEqual(mock_post.call_count, 3)

    @patch("app.auth.requests.get")
    def test_check_subscription_repete(self, mock_get):
        mock_get.side_effect = [_TIMEOUT, _resp({"subscription_status": "active"})]
        self.assertEqual(auth.check_subscription("tok")["subscription_status"], "active")
        self.assertEqual(mock_get.call_count, 2)

    @patch("app.auth.requests.get")
    def test_get_smtp_status_repete(self, mock_get):
        mock_get.side_effect = [_TIMEOUT, _resp({"connected": True})]
        self.assertTrue(auth.get_smtp_status("tok")["connected"])
        self.assertEqual(mock_get.call_count, 2)

    @patch("app.auth.requests.delete")
    def test_disconnect_smtp_repete(self, mock_del):
        mock_del.side_effect = [_TIMEOUT, _resp({"ok": True})]
        auth.disconnect_smtp_account("tok")
        self.assertEqual(mock_del.call_count, 2)


class NaoRepeteTest(_SemEspera):
    """Onde repetir faria mal, a app explica em vez de insistir."""

    @patch("app.auth.requests.post")
    def test_verify_otp_nao_repete_e_pede_codigo_novo(self, mock_post):
        """O código é de uso único e cada falha conta para o bloqueio."""
        mock_post.side_effect = _TIMEOUT
        with self.assertRaises(AuthError) as ctx:
            auth.verify_otp("a@b.pt", "123456")
        self.assertEqual(mock_post.call_count, 1)
        self.assertIn("peça um código novo", str(ctx.exception).lower())

    @patch("app.auth.requests.post")
    def test_request_access_nao_repete_e_avisa_do_email(self, mock_post):
        """Cada pedido conta para o limite anti-spam de envio."""
        mock_post.side_effect = _TIMEOUT
        with self.assertRaises(AuthError) as ctx:
            auth.request_access("a@b.pt")
        self.assertEqual(mock_post.call_count, 1)
        self.assertIn("pode estar a caminho", str(ctx.exception).lower())

    @patch("app.auth.requests.post")
    def test_register_passwordless_nao_repete(self, mock_post):
        mock_post.side_effect = _TIMEOUT
        with self.assertRaises(AuthError) as ctx:
            auth.register_passwordless("Ana", "a@b.pt", "912345678", "estética")
        self.assertEqual(mock_post.call_count, 1)
        self.assertIn("veja o seu email", str(ctx.exception).lower())

    @patch("app.auth.requests.post")
    def test_register_nao_repete(self, mock_post):
        mock_post.side_effect = _TIMEOUT
        with self.assertRaises(AuthError) as ctx:
            auth.register("Ana", "a@b.pt", "senha", "912345678")
        self.assertEqual(mock_post.call_count, 1)
        self.assertIn("pode ter sido criada", str(ctx.exception).lower())

    @patch("app.auth.requests.put")
    def test_save_smtp_nao_repete(self, mock_put):
        mock_put.side_effect = _TIMEOUT
        with self.assertRaises(AuthError):
            auth.save_smtp_account("tok", "smtp.x.pt", 587, "u", "p")
        self.assertEqual(mock_put.call_count, 1)


class ErroHttpTest(_SemEspera):
    """Erro HTTP é resposta do servidor: não se repete e a mensagem mantém-se."""

    @patch("app.auth.requests.post")
    def test_login_401_nao_repete(self, mock_post):
        mock_post.return_value = _resp({}, status_code=401)
        with self.assertRaises(AuthError) as ctx:
            auth.login("a@b.pt", "errada")
        self.assertEqual(mock_post.call_count, 1)
        self.assertIn("Email ou senha incorretos", str(ctx.exception))

    @patch("app.auth.requests.post")
    def test_verify_otp_400_mantem_detalhe_do_backend(self, mock_post):
        mock_post.return_value = _resp({"detail": "Codigo invalido ou expirado."}, status_code=400)
        with self.assertRaises(AuthError) as ctx:
            auth.verify_otp("a@b.pt", "000000")
        self.assertEqual(mock_post.call_count, 1)
        self.assertIn("Codigo invalido", str(ctx.exception))

    @patch("app.auth.requests.post")
    def test_refresh_401_nao_repete(self, mock_post):
        mock_post.return_value = _resp({}, status_code=401)
        with self.assertRaises(AuthError) as ctx:
            auth.refresh_access_token("refresh-velho")
        self.assertEqual(mock_post.call_count, 1)
        self.assertIn("Sessão expirada", str(ctx.exception))


class TimeoutsDeclaradosTest(unittest.TestCase):
    """Nenhum número solto no módulo de autenticação."""

    def setUp(self):
        with open(auth.__file__, encoding="utf-8") as fh:
            self.src = fh.read()

    def test_sem_timeouts_numericos(self):
        self.assertEqual(re.findall(r"timeout=\d+", self.src), [])

    def test_todas_as_chamadas_tem_timeout(self):
        chamadas = re.findall(
            r"requests\.(?:get|post|put|delete)\((?:[^()]|\([^()]*\))*?\)", self.src, re.S
        )
        sem_timeout = [c for c in chamadas if "timeout=" not in c]
        self.assertEqual(sem_timeout, [], f"chamadas sem timeout: {sem_timeout}")
        self.assertGreaterEqual(len(chamadas), 10, "esperava ~11 chamadas em auth.py")


if __name__ == "__main__":
    unittest.main()
