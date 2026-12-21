# Fix — Timeout de 15 s no login e no refresh de token (M16)

**Branch:** `fix/timeout-login-e-refresh`
**Status:** Em andamento
**Autonomia:** manual
**Origem:** item M16 (Prioridade: ALTA) de `docs/plans/agent-local-melhorias-futuras-V3.md`,
nascido da graduação do M1

---

## Motivação

O M1 pôs os fluxos de dados (`crm_client.py`) a aguentar o arranque a frio do
backend. A autenticação ficou de fora: `agent-local/app/auth.py` tem 15 s em
todas as chamadas. É a porta de entrada da app — se falha, o utilizador não chega
a ver mais nada.

Pior: as duas chamadas do ecrã de entrada são precisamente as que **não podem**
ser repetidas (o código é de uso único e cada pedido conta para o limite de envio
de emails), por isso ali o arranque a frio só pode ser absorvido pela espera
maior — e uma espera de 45 s sem sinal de vida parece uma app encravada.

---

## Problemas Identificados (estado anterior)

1. **`agent-local/app/auth.py`:** `timeout=15` escrito à mão 11 vezes, mais um
   `timeout=10` em `_get_user_name`. Sem relação com as constantes que o
   `crm_client.py` passou a usar no M1.

2. **Nenhuma repetição, nem na chamada mais segura de todas:**
   `refresh_access_token` → `POST /auth/token/refresh`
   (`backend-core/app/api/auth.py`) não roda o refresh token nem grava nada, só
   emite um access token novo. Um timeout ali obriga a login manual sem
   necessidade.

3. **Repetir é proibido em três sítios, e o código não o sabe:**
   - `verify-otp` marca o código `used = 1` e conta uma falha para o bloqueio por
     tentativas — repetir dá "código inválido" *e* gasta tentativa;
   - `request-access` e `register-passwordless` chamam `_register_otp_send`, que
     conta para o limite anti-spam — repetir manda um segundo email.

4. **Espera sem sinal de vida:** `login_screen._set_loading` e
   `otp_screen._set_loading` põem o botão em "Verificando..." e ficam assim até ao
   fim.

---

## Abordagem

```
app/http_client.py (novo, neutro — crm_client importa auth, não podia ser em nenhum dos dois)
  ├─ T_READ (10,30) · T_WRITE (10,45) · T_HEAVY (10,120)
  └─ repetir_em_falha_de_rede(fn) → repete em Timeout/ConnectionError, nunca em erro HTTP
        ├─ auth.py: login, refresh, leituras, desligar SMTP
        └─ crm_client.py: o que o M1 já repetia (comportamento igual)

Não repetem (e dizem-no ao utilizador):
  verify_otp · request_access · register* · save_smtp_account
```

---

## Plano de Implementação

### Fase 1 — `http_client.py` + `auth.py`

| Arquivo | O que muda |
|---|---|
| `agent-local/app/http_client.py` | Novo: constantes de timeout + `repetir_em_falha_de_rede` |
| `agent-local/app/crm_client.py` | `_T_*` e `_request_idempotent` passam a assentar no módulo novo (comportamento igual) |
| `agent-local/app/auth.py` | Timeouts nomeados em todas as chamadas; repetição nas seguras; mensagens de timeout que dizem o que fazer a seguir |
| `agent-local/tests/test_auth_timeouts.py` | Novo |

### Fase 2 — Sinal de vida nos ecrãs de entrada

| Arquivo | O que muda |
|---|---|
| `agent-local/app/ui/login_screen.py` | `_set_loading(True)` agenda aviso aos 8 s: "O servidor está a acordar…"; `False` cancela e limpa |
| `agent-local/app/ui/otp_screen.py` | O mesmo (tem o mesmo padrão `_set_loading` + label `_error`) |

---

## Checks de Validação

### Cenário A1 — Repetição onde é segura
- [ ] `refresh_access_token` e `login` com 2 timeouts e sucesso à 3.ª → devolvem token, 3 chamadas
- [ ] Leituras (`check_subscription`, `get_smtp_status`) repetem
- [ ] Erro HTTP (401/400) nunca repete, e as mensagens actuais mantêm-se

### Cenário A2 — Proibido repetir
- [ ] `verify_otp` com timeout → 1 chamada só, mensagem a pedir código novo
- [ ] `request_access` / `register_passwordless` com timeout → 1 chamada só, mensagem "pode estar a caminho"

### Cenário A3 — Nada de números soltos
- [ ] Varredura: nenhum `timeout=<número>` em `auth.py`
- [ ] Testes existentes (`test_refresh_token`, `test_crm_client`, `test_crm_client_timeouts`) passam sem alteração

### Cenário M1 — Na janela real
- [ ] Ecrã de entrada: aviso "o servidor está a acordar" aparece aos 8 s de espera
- [ ] Mensagem final de timeout é a nova, e o botão volta ao normal
- [ ] Login com 2 timeouts seguidos acaba por entrar

---

## Ajustes Possíveis Pós-Implementação

- (a preencher no fim)
