"""Autenticação contra o backend-core: login, registo, verificação de assinatura."""
from __future__ import annotations

import os
from pathlib import Path
from typing import Optional

import requests

from app.http_client import T_HEAVY, T_READ, T_WRITE, repetir_em_falha_de_rede


class AuthError(Exception):
    pass


def _get_core_url() -> str:
    """URL do backend-core. Pode ser sobrescrito via CORE_BASE_URL ou config.json."""
    if url := os.environ.get("CORE_BASE_URL"):
        return url.rstrip("/")

    config_file = Path(__file__).parent.parent / "config.json"
    if config_file.exists():
        import json
        try:
            cfg = json.loads(config_file.read_text(encoding="utf-8"))
            if cfg.get("core_base_url"):
                return cfg["core_base_url"].rstrip("/")
        except Exception:
            pass

    return "https://backend-core-production-863b.up.railway.app"


def login(email: str, password: str) -> dict:
    """Autentica com email+senha. Retorna dict com access_token, subscription_status, name, email."""
    base = _get_core_url()
    try:
        resp = repetir_em_falha_de_rede(
            lambda: requests.post(
                f"{base}/auth/login",
                json={"email": email, "password": password},
                timeout=T_WRITE,
            ),
            descricao="login",
        )
    except requests.ConnectionError:
        raise AuthError("Não foi possível conectar ao servidor. Verifique a sua ligação à internet.")
    except requests.Timeout:
        raise AuthError("O servidor demorou demasiado a responder, mesmo depois de tentar outra vez. Aguarde um instante e tente de novo.")

    if resp.status_code == 401:
        raise AuthError("Email ou senha incorretos.")
    if resp.status_code == 400:
        detail = resp.json().get("detail", "Dados inválidos.")
        raise AuthError(detail)
    if not resp.ok:
        raise AuthError(f"Erro do servidor ({resp.status_code}). Tente mais tarde.")

    token = resp.json()["access_token"]
    entitlements = check_subscription(token)

    name = _get_user_name(token, base) or email.split("@")[0]

    return {
        "access_token": token,
        "subscription_status": entitlements["subscription_status"],
        "name": name,
        "email": email,
    }


def register(name: str, email: str, password: str, whatsapp: str) -> dict:
    """Cria conta no backend-core. Retorna dict com access_token, subscription_status, name, email."""
    base = _get_core_url()
    try:
        # Não repetir: uma 2.ª chamada pode criar conta a dobrar ou enviar
        # outro email de boas-vindas.
        resp = requests.post(
            f"{base}/auth/register",
            json={"name": name, "email": email, "password": password},
            timeout=T_WRITE,
        )
    except requests.ConnectionError:
        raise AuthError("Não foi possível conectar ao servidor. Verifique a sua ligação à internet.")
    except requests.Timeout:
        raise AuthError("Não houve resposta a tempo — a conta pode ter sido criada. "
                        "Tente entrar com o seu email antes de registar outra vez.")

    if resp.status_code == 400:
        detail = resp.json().get("detail", "Dados inválidos.")
        if "already registered" in detail.lower():
            raise AuthError("Este email já está registado. Faça login.")
        raise AuthError(detail)
    if not resp.ok:
        raise AuthError(f"Erro ao criar conta ({resp.status_code}). Tente mais tarde.")

    token_data = login(email, password)
    token_data["whatsapp"] = whatsapp
    return token_data


def check_subscription(token: str) -> dict:
    """Verifica entitlements. Retorna {'subscription_status': 'active'|'inactive'|'expired'}."""
    base = _get_core_url()
    try:
        resp = repetir_em_falha_de_rede(
            lambda: requests.get(
                f"{base}/me/entitlements",
                headers={"Authorization": f"Bearer {token}"},
                timeout=T_READ,
            ),
            descricao="verificar assinatura",
        )
    except requests.ConnectionError:
        raise AuthError("Sem ligação ao servidor.")
    except requests.Timeout:
        raise AuthError("Não foi possível verificar a assinatura a tempo. Tente de novo dentro de instantes.")

    if resp.status_code == 401:
        raise AuthError("Sessão expirada. Faça login novamente.")
    if not resp.ok:
        raise AuthError(f"Erro ao verificar assinatura ({resp.status_code}).")

    data = resp.json()
    return {"subscription_status": data.get("subscription_status", "inactive")}


# ── Passwordless (OTP) ────────────────────────────────────────────────────────

def request_access(email: str) -> dict:
    """Verifica se email existe. Retorna {'status': 'existing_user'|'new_user'}."""
    base = _get_core_url()
    try:
        # Não repetir: cada pedido conta para o limite anti-spam de envio de
        # códigos no backend-core (`_register_otp_send`).
        resp = requests.post(
            f"{base}/auth/request-access",
            json={"email": email},
            timeout=T_WRITE,
        )
    except requests.ConnectionError:
        raise AuthError("Sem ligação ao servidor. Verifique a internet.")
    except requests.Timeout:
        raise AuthError("Não houve resposta a tempo — o código pode estar a caminho. "
                        "Veja o seu email antes de pedir outro.")

    if not resp.ok:
        detail = resp.json().get("detail", "Erro do servidor.")
        raise AuthError(detail)

    return resp.json()


def register_passwordless(name: str, email: str, whatsapp: str, sector: str) -> dict:
    """Cria conta sem senha e solicita envio de OTP. Retorna {'status': 'ok'}."""
    base = _get_core_url()
    try:
        # Não repetir: além de criar a conta, envia um código e conta para o
        # limite anti-spam de envio.
        resp = requests.post(
            f"{base}/auth/register-passwordless",
            json={"name": name, "email": email, "whatsapp": whatsapp or None, "sector": sector or None},
            timeout=T_WRITE,
        )
    except requests.ConnectionError:
        raise AuthError("Sem ligação ao servidor.")
    except requests.Timeout:
        raise AuthError("Não houve resposta a tempo — a conta pode ter sido criada e o código "
                        "pode estar a caminho. Veja o seu email antes de tentar de novo.")

    if not resp.ok:
        detail = resp.json().get("detail", "Erro ao criar conta.")
        raise AuthError(detail)

    return resp.json()


def verify_otp(email: str, code: str) -> dict:
    """Valida OTP e retorna sessão completa (access_token, subscription_status, name, email)."""
    base = _get_core_url()
    try:
        # Não repetir: o backend marca o código como usado e conta cada falha
        # para o bloqueio por tentativas — repetir daria "código inválido" e
        # gastaria uma tentativa.
        resp = requests.post(
            f"{base}/auth/verify-otp",
            json={"email": email, "code": code},
            timeout=T_WRITE,
        )
    except requests.ConnectionError:
        raise AuthError("Sem ligação ao servidor.")
    except requests.Timeout:
        raise AuthError("Não deu para confirmar o código a tempo. Peça um código novo e tente outra vez.")

    if resp.status_code == 400:
        raise AuthError(resp.json().get("detail", "Código inválido ou expirado."))
    if not resp.ok:
        raise AuthError(f"Erro do servidor ({resp.status_code}).")

    body = resp.json()
    token = body["access_token"]
    entitlements = check_subscription(token)
    name = _get_user_name(token, base) or email.split("@")[0]

    result = {
        "access_token": token,
        "subscription_status": entitlements["subscription_status"],
        "name": name,
        "email": email,
    }
    if body.get("refresh_token"):
        result["refresh_token"] = body["refresh_token"]
    return result


def refresh_access_token(refresh_token: str) -> str:
    """Troca um refresh token (30d) por um novo access token (24h). Silencioso."""
    base = _get_core_url()
    try:
        resp = repetir_em_falha_de_rede(
            lambda: requests.post(
                f"{base}/auth/token/refresh",
                json={"refresh_token": refresh_token},
                timeout=T_WRITE,
            ),
            descricao="renovar sessão",
        )
    except requests.ConnectionError:
        raise AuthError("Sem ligação ao servidor.")
    except requests.Timeout:
        raise AuthError("Não foi possível renovar a sessão a tempo. Tente de novo dentro de instantes.")

    if resp.status_code == 401:
        raise AuthError("Sessão expirada. Faça login novamente.")
    if not resp.ok:
        raise AuthError(f"Erro ao renovar sessão ({resp.status_code}).")

    return resp.json()["access_token"]


# ── Conta de email (SMTP) ─────────────────────────────────────────────────────

def get_smtp_status(access_token: str) -> dict:
    """Consulta o estado da conta SMTP do usuário. Retorna dict com 'connected' e, se
    conectado, host/port/username/from_name/verified_at."""
    base = _get_core_url()
    try:
        resp = repetir_em_falha_de_rede(
            lambda: requests.get(
                f"{base}/users/me/smtp/status",
                headers={"Authorization": f"Bearer {access_token}"},
                timeout=T_READ,
            ),
            descricao="estado da conta de email",
        )
    except requests.ConnectionError:
        raise AuthError("Sem ligação ao servidor.")
    except requests.Timeout:
        raise AuthError("Não foi possível consultar a conta de email a tempo. Tente de novo.")

    if resp.status_code == 401:
        raise AuthError("Sessão expirada. Faça login novamente.")
    if not resp.ok:
        raise AuthError(f"Erro ao consultar a conta de email ({resp.status_code}).")

    return resp.json()


def save_smtp_account(
    access_token: str, host: str, port: int, username: str, password: str,
    from_name: Optional[str] = None,
) -> dict:
    """Testa a credencial SMTP e, se válida, guarda-a. Levanta AuthError com a mensagem
    amigável do backend (ex.: dica de senha de app do Gmail) em caso de falha."""
    base = _get_core_url()
    try:
        # Não repetir: testa a ligação SMTP a sério, é lento por natureza.
        resp = requests.put(
            f"{base}/users/me/smtp",
            json={"host": host, "port": port, "username": username, "password": password,
                  "from_name": from_name or None},
            headers={"Authorization": f"Bearer {access_token}"},
            timeout=T_HEAVY,
        )
    except requests.ConnectionError:
        raise AuthError("Sem ligação ao servidor.")
    except requests.Timeout:
        raise AuthError("O servidor demorou a responder ao testar a conexão SMTP. "
                        "A conta pode ter ficado guardada — reabra esta janela para confirmar.")

    if resp.status_code == 401:
        raise AuthError("Sessão expirada. Faça login novamente.")
    if resp.status_code == 400:
        raise AuthError(resp.json().get("detail", "Não foi possível conectar com estas credenciais."))
    if not resp.ok:
        raise AuthError(f"Erro ao guardar a conta de email ({resp.status_code}).")

    return resp.json()


def disconnect_smtp_account(access_token: str) -> dict:
    """Remove a conta SMTP conectada."""
    base = _get_core_url()
    try:
        resp = repetir_em_falha_de_rede(
            lambda: requests.delete(
                f"{base}/users/me/smtp",
                headers={"Authorization": f"Bearer {access_token}"},
                timeout=T_WRITE,
            ),
            descricao="desligar conta de email",
        )
    except requests.ConnectionError:
        raise AuthError("Sem ligação ao servidor.")
    except requests.Timeout:
        raise AuthError("Não foi possível desligar a conta de email a tempo. Tente de novo.")

    if resp.status_code == 401:
        raise AuthError("Sessão expirada. Faça login novamente.")
    if not resp.ok:
        raise AuthError(f"Erro ao desconectar a conta de email ({resp.status_code}).")

    return resp.json()


def _get_user_name(token: str, base: str) -> Optional[str]:
    try:
        resp = repetir_em_falha_de_rede(
            lambda: requests.get(
                f"{base}/users/me",
                headers={"Authorization": f"Bearer {token}"},
                timeout=T_READ,
            ),
            descricao="nome do utilizador",
        )
        if resp.ok:
            return resp.json().get("name") or resp.json().get("email")
    except Exception:
        pass
    return None
