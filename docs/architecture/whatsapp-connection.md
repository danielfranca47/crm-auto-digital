# Conexão WhatsApp (QR e Código de Pareamento)

Fluxo de vínculo da instância WhatsApp (UazAPI) usado pelo utilizador final na
página **AiProfile → Conexão**. Cobre os dois métodos de vínculo suportados —
QR code e código de pareamento — e como o estado é normalizado entre a UazAPI
e o frontend.

---

## Visão geral do fluxo

```
frontend-crm (ConexaoNumero.tsx)
  → POST /api/whatsapp/connect (backend-crm, routes/whatsapp_connect.py)
      → connect_core_whatsapp_instance() (core_client.py)
          → POST /whatsapp-instances/connect (backend-core, app/api/whatsapp_instances.py)
              → uazapi_admin.connect_instance() → POST {UAZAPI_BASE_URL}/instance/connect
                  ← resposta crua da UazAPI (qrcode / paircode / status)
      ← raw devolvido sem filtragem (uazapi_admin.redact_instance_token(), só mascara o token)
  → backend-crm extrai qr/pair_code do raw e normaliza o status
  ← ConnectResponse { instance_id, status, qr, pair_code, raw }
```

`GET /api/whatsapp/status` segue o mesmo padrão (proxy para
`/whatsapp-instances/status` no backend-core), sem QR/pair_code — só status e
`phone_e164`.

---

## QR code vs. código de pareamento

A UazAPI (`/instance/connect`) decide qual método usar com base num único
campo do corpo da requisição:

| Campo enviado | Resultado | Expira em |
|---|---|---|
| (nenhum, ou `phone` omitido) | Gera QR code | 2 minutos |
| `phone` (formato internacional, ex.: `5511999999999`, **sem `+`**) | Gera código de pareamento | 5 minutos |

Isso permite conectar usando um único aparelho: o telefone lê o código no
próprio navegador (aba Conexão) e digita-o em **WhatsApp → Aparelhos
conectados → Conectar um aparelho → Conectar com número de telefone**, sem
precisar de uma segunda tela para escanear QR.

Se a instância já estiver conectada com o mesmo número, `/instance/connect`
não gera novo QR nem código — a UazAPI responde `"response": "Already
connected"` e a sessão activa não é afectada.

---

## backend-core — repasse transparente

`app/api/whatsapp_instances.py`:
- `InstanceConnectPayload` tem `class Config: extra = "allow"` — qualquer
  campo extra enviado pelo backend-crm (ex.: `phone`) passa automaticamente
  para a UazAPI via `_format_admin_payload()`, sem necessidade de declarar o
  campo explicitamente no schema.
- A rota `POST /whatsapp-instances/connect` devolve
  `uazapi_admin.redact_instance_token(raw)` — o dict **completo** da resposta
  da UazAPI, só com o token mascarado. Nenhum campo é filtrado aqui; é o
  backend-crm que decide o que expor ao frontend.

`app/services/uazapi_admin.py`:
- `connect_instance()` — POST a `{UAZAPI_BASE_URL}/instance/connect`, body
  `{"name": instance_id, "instanceId": instance_id, **payload}`.
- `extract_connection_meta(raw)` — normaliza `status`, e extrai `qr_code`
  (`qrcode`/`qrCode`/`qr_code`) e `pair_code` (`paircode`/`pairCode`/
  `pair_code`) do payload cru, buscando recursivamente em dicts/listas
  aninhados.

---

## backend-crm — sanitização, extração e webhook

`routes/whatsapp_connect.py` (prefixo `/api/whatsapp`):

| Rota | Corpo aceito | Descrição |
|---|---|---|
| `POST /connect` | `{"phone"?: string}` | Cria/reusa instância, chama connect, registra webhook |
| `GET /status` | — | Status normalizado + `phone_e164` (chama a UazAPI ao vivo) |
| `POST /qr/refresh` | `{"phone"?: string}` | Gera novo QR ou código sem recriar a instância |
| `GET /connection-alert` | — | `{ disconnected, since }` — leitura barata (sem UazAPI), ver "Deteção de queda de sessão" |

- `ConnectRequest.phone` é sanitizado por `_sanitize_phone()` (remove
  espaço/`-`/`+`/parênteses) antes de seguir para `core_client.py` — a
  UazAPI espera dígitos com DDI, sem `+`.
- `_extract_qr(raw)` / `_extract_pair_code(raw)` usam `_find_in_payload()`
  para localizar `qrcode`/`paircode` em qualquer nível do JSON cru, igual ao
  padrão usado por `_extract_phone()`/`_normalize_status()`.
- `ConnectResponse.pair_code` é `None` quando a UazAPI não gerou código (ex.:
  já conectado, ou modo QR).
- Toda chamada a `/connect` ou `/qr/refresh` dispara `_set_whatsapp_webhook()`
  (não-bloqueante) — ver [`webhooks.md`](webhooks.md#registo-do-webhook-na-uazapi)
  para o registo do webhook em si.

`core_client.py`:
- `connect_core_whatsapp_instance(user_id, instance_id, phone=None)` — só
  inclui `"phone"` no payload POST para o backend-core quando informado;
  omitir o campo preserva o comportamento QR-only original.

---

## frontend-crm — `ConexaoNumero.tsx`

Componente usado em `AiProfile.tsx` (aba "Conexão"). Estado local relevante:

- `modo: 'qr' | 'pareamento'` — alterna entre os dois fluxos; `toggleModo()`
  limpa o payload pendente ao trocar.
- `qrPayload: WhatsappConnectResponse | null` — resposta de `/connect` ou
  `/qr/refresh`; o bloco de exibição decide QR vs. texto do código conforme
  `qrPayload.pair_code` estar preenchido.
- Timeout de expiração cliente-side: 90s para QR, 280s para código de
  pareamento (`startPolling(timeoutMs)`) — alinhado (com margem) aos limites
  reais da UazAPI (2min / 5min).
- Polling de status a cada 3s enquanto um QR/código está pendente; para
  automaticamente ao detectar `status === 'connected' | 'open'`.
- Falha em `/connect` ou `/qr/refresh` → `showConnectError()` mostra um toast
  `destructive` "Não foi possível gerar o QR code" com a mensagem do backend
  (`connectErrorMessage()` remove o prefixo `Core WhatsApp … falhou
  (status=N):`). É por aqui que o cliente vê o 503 "Limite de conexões
  WhatsApp do servidor atingido…" (ver "Capacidade de instâncias na UazAPI").
  Erros pontuais do polling continuam silenciosos.

`src/services/api.ts` — `whatsappConnect(phone?)` e `whatsappRefreshQr(phone?)`
só enviam corpo quando `phone` é informado; `WhatsappConnectResponse.pair_code`
é opcional.

---

## Retry em 429/503 (`uazapi_admin.py`)

`app/services/uazapi_admin.py::_request()` — helper único usado por
`init_instance`, `connect_instance`, `get_status` e `configure_webhook` —
retenta automaticamente em 429/503 antes de propagar erro, com o mesmo
padrão (e mesmas constantes) do retry de envio de mensagens
(`uazapi_client.py`, ver [`whatsapp-send-resiliencia.md`](whatsapp-send-resiliencia.md)):

| Constante | Valor | Descrição |
|---|---|---|
| `_RETRYABLE_STATUS_CODES` | `{429, 503}` | Únicos status que disparam retry |
| `_MAX_ATTEMPTS` | `3` | Total de tentativas (1 inicial + 2 retries) |
| `_RETRY_BASE_BACKOFF_SECONDS` | `0.5` | Base do backoff exponencial (`0.5s`, depois `1s`) |
| `_RETRY_AFTER_CAP_SECONDS` | `3.0` | Teto para o header `Retry-After` da UazAPI |

Regras:
- Se a resposta trouxer `Retry-After`, esse valor é usado (capado em 3s);
  senão, backoff exponencial `0.5 * 2^(tentativa-1)`.
- Timeout/erro de rede (`httpx.TimeoutException`/`RequestError`) **não são
  re-tentados** — propagam imediatamente, mesmo motivo do retry de envio: o
  timeout (20s por tentativa) já é lento por natureza, e os timeouts
  client-side de 90s/280s (QR/pareamento, acima) já absorvem a latência
  normal sem precisar de retry em cima de timeout.
- Qualquer outro status (401, 400, 500/502/504 etc.) propaga imediatamente —
  ex.: um `instance_token` expirado/inválido (401) não é re-tentado; o
  chamador (`whatsapp_instances.py`) trata a recuperação via re-`init` do
  fluxo normal, sem relação com este retry.
- Implementação própria (não reaproveita `_request_with_retry` de
  `uazapi_client.py`) porque `_request()` suporta método HTTP variável (GET
  em `get_status`, POST nos demais) e nome de header variável (`admintoken`
  vs. `token`).
- Como `_request()` é compartilhado, o retry cobre automaticamente todos os
  consumidores de `uazapi_admin.py` — incluindo a reconexão via painel admin
  (`backend-core/app/api/admin.py`) e `configure_webhook`, além do fluxo
  normal de conexão descrito acima.

---

## Credenciais UazAPI: admin_token vs. instance_token

Dois segredos distintos, com blast radius diferente:

- **`UAZAPI_ADMIN_TOKEN`** (`backend-core/.env`, header `admintoken`) — só
  usado em `init_instance()` (`POST /instance/init`, criação de instância) e
  em `configure_webhook(global_webhook=True)` (`POST /globalWebhook`).
  Ambos chamados só a partir de rotas administrativas de
  `whatsapp_instances.py` — fora do fluxo normal de conexão descrito acima.
- **`instance_token`** (por instância, persistido no banco, header `token`)
  — usado em tudo o resto: `connect_instance()`, `get_status()`, o webhook
  por instância (`_set_whatsapp_webhook`, ver [`webhooks.md`](webhooks.md#registo-do-webhook-na-uazapi))
  e o envio de mensagens (`uazapi_client.py`, `backend-executors`).

Consequência prática: rotacionar o `UAZAPI_ADMIN_TOKEN` **não afeta**
instâncias já conectadas nem o envio/recebimento de mensagens — só
operações administrativas (criar instância nova, reconfigurar webhook
global) até o token novo ser propagado. Runbook de rotação:
[`docs/ops/rotacao-uazapi-admin-token.md`](../ops/rotacao-uazapi-admin-token.md).

---

## Multi-instância por conta: `role` (agent vs. monitor vs. spy)

Uma conta pode ter mais de uma `WhatsappConnection` — a instância do agente
(`role="agent"`, default), instâncias de monitoramento de colaborador
(`role="monitor"`, ver [`collab-monitor.md`](collab-monitor.md)) e,
opcionalmente, um "fone de observação" do Agente Espião (`role="spy"`, ver
seção "Agente Espião: instância isolada", abaixo). Várias garantias tornam
isso seguro:

- `connections_service.upsert_connection()`/`upsert_connection_optional_token()`
  resolvem a linha existente por **`instance_id`**, nunca por `user_id` —
  conectar uma 2ª instância cria uma linha nova em vez de sobrescrever a 1ª.
- **Índice único parcial no banco** (`ensure_whatsapp_connections_unique_agent_index()`,
  `app/db.py`, chamado no `on_startup()` após `ensure_whatsapp_connections_columns()`):
  `CREATE UNIQUE INDEX ... ON whatsapp_connections(user_id) WHERE role = 'agent'`
  — impede fisicamente uma 2ª linha `role='agent'` para o mesmo `user_id`;
  `role='monitor'` e `role='spy'` ficam fora do índice — monitor sem limite
  (uma por colaborador), spy limitado a uma por conta só na camada de
  aplicação (`spy_agent_config.user_id`, ver "Agente Espião: instância
  isolada", abaixo). Sintaxe idêntica em SQLite/Postgres. Roda dentro de
  `try/except` com log de warning — nunca derruba o startup, mesmo que
  surja alguma duplicata inesperada no futuro.
- `get_connection_for_user()` (usado por `GET /whatsapp-connections/resolve-by-user`,
  consumido pelo executor real para decidir de qual instância o agente envia)
  filtra `role == "agent"` e ordena por `id` decrescente antes do `.first()`
  — nunca resolve para uma instância monitor, e resolve de forma
  determinística para a mais recente mesmo se uma duplicata escapar da
  constraint acima.
- `POST /whatsapp/send` e `/whatsapp/send-media` (`whatsapp_send.py`) rejeitam
  com `403 instance_not_allowed_to_send` qualquer envio por instância com
  `role != "agent"` — defesa em profundidade independente do resolve acima.

`POST /whatsapp-instances/init`/`/connect` aceitam `role` opcional no payload
(default `"agent"`).

---

## Apagar instância / limpeza de fantasmas

`uazapi_admin.delete_instance()` (`DELETE {UAZAPI_BASE_URL}/instance`, header
`token` da própria instância) apaga a instância na UazAPI. Exposta via
`DELETE /whatsapp-instances/{instance_id}` no backend-core (protegida por
`_require_service_token`), que apaga na UazAPI e remove a linha local em
`whatsapp_connections` — trata um 404 da UazAPI (instância já não existe lá)
como sucesso em vez de erro. `backend-crm/core_client.py::delete_core_whatsapp_instance()`
chama essa rota.

Três pontos do fluxo normal chamam essa limpeza de forma **não-bloqueante**
(erro só gera `logger.warning`, nunca interrompe a ação principal do
usuário):

- **Reinit em `POST /api/whatsapp/connect`** (`whatsapp_connect.py`,
  `connect_whatsapp`): quando `connect_core_whatsapp_instance()` falha com
  5xx, o código gera um `instance_id` novo (`_generate_instance_id()`) e
  reconecta — antes desta correção a instância antiga ficava abandonada na
  UazAPI para sempre. Agora, depois do sucesso com a nova instância,
  `delete_core_whatsapp_instance(old_instance_id)` é chamado para limpar a
  antiga.
- **Remoção de colaborador monitorado** — ver
  [`collab-monitor.md`](collab-monitor.md#cadastro-de-instância-de-colaborador-backend-crm).
- **Agente Espião** — `DELETE /api/spy-agent/instance-config` (remoção pelo
  utilizador) e `POST /api/spy-agent/connect` (troca de fone sem passar pelo
  remove) — ver "Agente Espião: instância isolada", abaixo.

**Ferramenta de limpeza manual** (para fantasmas que escaparem dos dois
pontos acima, ou os que já existiam antes desta correção):
`DELETE /admin/instances/{instance_id}` (`backend-core/app/api/admin.py`,
protegida por `require_admin`) — diferente da rota de serviço acima,
**sempre** remove a linha local mesmo se a chamada à UazAPI falhar (ex.:
instância já não existe lá), porque é uma ação explícita do admin. Botão
"Apagar" (com confirmação) em `frontend-admin/src/pages/AdminInstances.tsx`,
ao lado do "Reconectar" já existente.

Estes pontos não cobrem todos os caminhos que deixam órfãs. Por exemplo, o
"Apagar" do painel admin remove a linha local mesmo quando a UazAPI falha. A
rede de segurança é a reconciliação descrita a seguir.

---

## Capacidade de instâncias na UazAPI

O plano UazAPI tem **dois tetos**: 3 instâncias conectadas ao mesmo tempo e
**6 registadas no total, mesmo desconectadas** (`max_instances`/`double_limit`).
Com o segundo teto cheio, `POST /instance/init` devolve **429** com o corpo
`"Maximum number of instances reached"`. Não é rate limit: esperar não
resolve, e nenhum cliente consegue conectar.

`backend-core/app/services/uazapi_capacity.py` reconcilia o que existe de
facto na UazAPI (`uazapi_admin.list_instances()` → `GET /instance/all`,
header `admintoken`; cada item traz `name`, `token`, `status`, `created`,
`lastDisconnect`) com `whatsapp_connections`:

| Tipo | Critério | Quem apaga |
|---|---|---|
| Órfã | Na UazAPI, sem linha local, `disconnected`, criada há mais de 10 min | Limpeza diária e reclaim por demanda |
| Órfã recente | Igual, mas com menos de 10 min (pode ser um init cujo upsert ainda não gravou) | Ninguém |
| Morta | Na UazAPI `disconnected` **e** no banco com status inativo | Só o reclaim por demanda (apaga também a linha local) |
| Viva / a conectar | `connected`, `connecting`, ou o banco ainda a acha ativa | Ninguém |

- O `DELETE /instance` usa o **token que vem da própria listagem**, por isso
  funciona mesmo quando o nosso banco já perdeu o token. Um 404 conta como
  sucesso.
- **Reclaim por demanda** (`reclaim_instance_slots`): em
  `POST /whatsapp-instances/init`, um 429 de teto
  (`uazapi_admin.is_instance_limit_error`) liberta 1 vaga (primeiro órfãs,
  pela criação mais antiga; depois mortas, pela queda mais antiga) e repete o
  init uma única vez. Se não houver nada apagável, ou o retry voltar a bater
  no teto, devolve **503** com a mensagem "Limite de conexões WhatsApp do
  servidor atingido…". Um 429 de rate limit comum segue o caminho normal, sem
  limpeza.
- Apagar uma instância morta de cliente remove a linha local, e o banner de
  desconexão desse cliente some. O próximo "Reconectar QR" cria uma instância
  nova pelo fluxo normal (`connect_whatsapp` quando não há conexão). O
  Agente Espião e o monitor de colaborador recriam a instância com o mesmo
  `instance_id` nos seus fluxos de reconexão (connect falha → init → connect).
- **Limpeza diária** (`app/jobs/uazapi_cleanup_jobs.py`, APScheduler 03:00
  UTC; trigger manual `POST /admin/cron/uazapi-cleanup`, `require_admin`):
  apaga só órfãs e loga `event=uazapi_capacity {total_before, deleted_orphans,
  young_orphans_skipped, dead_with_record, total_after}`.
- **Trava de ambiente** (`cleanup_enabled()`): nada é apagado fora do
  Railway. Um backend-core local costuma apontar para a UazAPI de produção com
  um SQLite local que não conhece os clientes reais, e ali todas as instâncias
  de produção pareceriam órfãs. Liga por omissão quando `RAILWAY_ENVIRONMENT`
  ou `RAILWAY_ENVIRONMENT_NAME` existem; `UAZAPI_INSTANCE_CLEANUP_ENABLED=true|false`
  força explicitamente. Desligado, o reclaim devolve vazio (logo, 503 no teto)
  e a limpeza diária devolve `{"skipped": "cleanup_disabled"}`.

---

## Deteção de queda de sessão

O status real da sessão chega por três caminhos — o evento `connection` do
webhook da UazAPI (ex.: logout forçado pelo WhatsApp), o polling de `GET
/whatsapp-instances/status` feito pela tela de Conexão e o job de verificação
a cada 6h — e todos passam por `apply_connection_status_change()`
(`backend-core/app/services/whatsapp_connections.py`). Uma queda atualiza o
status e dispara um email ao dono da conta pedindo para reconectar; quando a
conta reconecta depois dessa queda, um segundo email confirma que a Lara
voltou a funcionar (coluna `WhatsappConnection.disconnect_alert_sent_at`
controla esse segundo envio — só dispara se o primeiro alerta de queda
realmente foi enviado, evitando um falso "reconectou" na primeira conexão de
uma instância nova). Um cooldown de 30 minutos (`last_disconnect_email_at`)
evita reenviar o email de desconexão — e o de reconexão pareado — se a sessão
oscilar (flapping) entre `active`/`inactive` repetidamente em pouco tempo. Ver
[`webhooks.md`](webhooks.md#evento-de-conexão-eventconnection--status-real--alerta-de-desconexão)
para o fluxo completo e a tabela de chamadores.

### Verificação periódica (job de 6h)

Rede de segurança para o caso de o webhook `connection` nunca chegar.
`backend-core/app/jobs/whatsapp_connection_check_jobs.py`:

- Registado no `BackgroundScheduler` de `backend-core/app/main.py` (o mesmo
  do job diário de assinaturas), `CronTrigger(hour="0,6,12,18", minute=0,
  timezone="UTC")`. Não corre no startup.
- Verifica só as `WhatsappConnection` cujo status normalizado é `active`. Para
  cada uma, com 0.3s de pausa entre chamadas: `decrypt_secret(instance_token_encrypted)`
  → `uazapi_admin.get_status()`:
  - 401 (token morto) → `apply_connection_status_change(..., "disconnected")`;
  - status devolvido → `apply_connection_status_change(..., status)`;
  - outro erro (timeout, 5xx, 429 já esgotado pelo retry) → loga e segue.
    Tenta de novo no ciclo seguinte e nunca aborta o lote.
- Devolve e loga o sumário `{checked, marked_dead, errors, ran_at}`
  (`whatsapp_connection_check concluído: ...` no log do Railway do
  `backend-core`).
- Duas entradas: `run_whatsapp_connection_check()` (síncrona, para o
  APScheduler, que corre numa thread sem event loop) e
  `run_whatsapp_connection_check_async()` (para quem já está dentro do event
  loop). Chamar a versão síncrona a partir de uma rota `async` rebenta com
  `asyncio.run() cannot be called from a running event loop`.
- Trigger manual: `POST /admin/cron/whatsapp-connection-check`
  (`backend-core/app/api/cron.py`, protegido por `require_admin`, token com
  `role=admin`), que chama a versão async com `await`.
- Uma conexão marcada `disconnected` sai da consulta seguinte. O job não
  continua a bater na UazAPI por uma instância já morta, e também não a
  apaga. Libertar a vaga é trabalho da secção "Capacidade de instâncias na
  UazAPI", acima.

`backend-core/app/main.py` chama `logging.basicConfig(level=logging.INFO)`.
Sem isso, os `logger.info(...)` do serviço (incluindo o APScheduler e este
job) não aparecem no Railway.

Além do email, o `frontend-crm` mostra um banner in-app persistente em
qualquer página autenticada enquanto a desconexão não for resolvida:

- `GET /api/whatsapp/connection-alert` (`backend-crm/routes/whatsapp_connect.py`)
  retorna `{ disconnected: bool, since: str | null }`, lido via
  `_resolve_instance_id()` → `GET /whatsapp-connections/me` no backend-core
  (leitura de banco, sem chamar a UazAPI) — barato o suficiente para polling
  global. `disconnected` é `true` apenas quando o `status` normalizado não é
  activo **e** `WhatsappConnection.disconnect_alert_sent_at` está preenchido
  — a mesma condição usada para o email de reconexão, o que evita mostrar o
  banner para quem nunca conectou o WhatsApp.
- `frontend-crm/src/hooks/useWhatsappConnectionAlert.ts` — React Query,
  `refetchInterval: 60_000`.
- `frontend-crm/src/components/WhatsappDisconnectBanner.tsx` — banner
  vermelho fixo, montado em `App.tsx` (`AppShell`) ao lado do
  `UsageAlertBanner`; link para `/ai-profile/conexao`. Some sozinho assim que
  `disconnect_alert_sent_at` é limpo na reconexão — reflete o estado ao vivo,
  sem "marcar como lido".

**Hipótese principal (a confirmar):** conflito de sessão — o mesmo número
com o WhatsApp Web/Desktop aberto em paralelo à ligação da API. Motivo real
capturado num teste ao vivo: `"401: logged out from another device"`, padrão
documentado como causa comum de queda em APIs Baileys/UazAPI. Por isso
`ConexaoNumero.tsx` (frontend-crm) mostra, na página de Conexão, um alerta
avisando para não usar WhatsApp Web/Desktop no número ligado ao CRM.

---

## Agente Espião: instância isolada

`backend-crm/routes/spy_agent.py` tem seu próprio ciclo de vida de conexão,
com helpers próprios (`_find_in_payload`, `_infer_qr_kind`,
`_normalize_status_raw`, `_build_connect_response`), independente de
`whatsapp_connect.py` — mas **nunca** reaproveita `POST /api/whatsapp/connect`:

| Rota | Corpo aceito | Descrição |
|---|---|---|
| `POST /api/spy-agent/connect` | `{"phone"?: string}` | Sempre gera um `instance_id` novo (`spy-{user_id}-{sufixo}`) e chama `init_core_whatsapp_instance(role="spy")` — nunca resolve a conexão existente do usuário, ao contrário de `whatsapp_connect.py::_resolve_instance_id()`. Persiste `spy_agent_config` **imediatamente**, antes mesmo do QR/código ser confirmado (permite que `/reconnect` seja reaproveitado para "Novo QR code" sem endpoint extra) |
| `POST /api/spy-agent/reconnect` | — | Reconecta a instância já configurada; se o token expirou (401), reinit passando `role="spy"` explicitamente — sem isso, o reinit cairia no default `role="agent"` de `init_core_whatsapp_instance()` |
| `GET /api/spy-agent/reconnect/status` | — | Status normalizado da instância espiã especificamente (usado no polling do frontend — nunca usar `GET /api/whatsapp/status`, que resolve a instância **principal**) |
| `DELETE /api/spy-agent/instance-config` | — | Apaga a linha local **e** a instância na UazAPI (`delete_core_whatsapp_instance`, non-blocking) |

**Por que isolamento dedicado é obrigatório aqui:** diferente do fluxo
principal, o "fone de observação" do Agente Espião é conceitualmente um
número **diferente** do WhatsApp usado pelo agente de vendas real — o texto
da UI já dizia isso ("Conecte um telefone diferente do seu CRM"), mas antes
desta correção o endpoint usado (`/api/whatsapp/connect`) resolvia a conexão
**já existente** do usuário quando havia uma. Como a maioria dos usuários
que chegam ao Agente Espião já têm o WhatsApp principal conectado, isso
fazia o "fone espião" virar silenciosamente a mesma instância do agente
real — e como `routes/webhooks.py` verifica `is_spy_instance(instance_id)`
**antes** do pipeline normal de inbound, toda mensagem real do WhatsApp do
usuário passava a ser desviada só para `spy_agent_messages`, deixando o bot
real mudo sem qualquer erro visível. Ver
`services/spy_agent/spy_inbound_handler.py::is_spy_instance()`.

`frontend-crm/src/components/agente/SpyAgentSetup.tsx` — no ternário que
decide o que renderizar na seção "Fone de observação", `pendingConnect`
(QR/código pendente de leitura) é checado **antes** de
`instanceConfig?.configured` — como a config já existe no backend assim que
o QR é gerado (ver acima), checar a ordem inversa faria a tela pular para o
card "já configurado" antes do usuário conseguir escanear.
`handleCancelConnect` chama `removeInstanceConfig()` — cancelar no meio do
QR precisa desfazer a config já persistida, senão a instância criada na
UazAPI fica órfã, nunca escaneada, nunca limpa (mesma classe de bug desta
seção inteira, só que introduzida no próprio fluxo de conexão do espião).

## Outros consumidores (fora deste fluxo)

- `frontend-admin/src/pages/AdminInstances.tsx` → `api.reconnectInstance()`
  usa um caminho admin-only separado (`backend-core/app/api/admin.py`, que
  também chama `uazapi_admin.connect_instance()` directamente) — não passa
  por `whatsapp_connect.py` nem suporta `phone`/código de pareamento hoje.
