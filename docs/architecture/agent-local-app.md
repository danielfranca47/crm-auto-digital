# Agent-Local — App Desktop de Prospecção

**Versão documentada: v2.** Este doc é o espelho da v2 do agent-local (app
desktop CustomTkinter com auth, Kanban, Assistente IA, copy IA e
empacotamento `.exe` — ver "Empacotamento e Distribuição" abaixo). Melhorias
ainda não implementadas (v3, incluindo o empacotamento da v3 como última
fase) ficam em `docs/plans/agent-local-melhorias-futuras-V3.md`. Quando a v3
for implementada e graduada, este doc passa a reflectir v3 e a nota acima é
actualizada — não acumular "v2 vs v3" no corpo do texto, o doc é sempre um
espelho da versão mais recente já graduada.

App desktop standalone (CustomTkinter) para geração e prospecção de leads via
Google Maps + WhatsApp, com integração opcional ao backend-crm/backend-core
para utilizadores assinantes. Distinto do conceito "Agente Local" (worker de
polling de jobs) documentado em [`agents.md`](agents.md#agentes-locais-infrastructure-layer)
— este doc cobre a aplicação gráfica que o utilizador final abre; o worker de
jobs é infraestrutura separada, ainda usada pela automação do Kanban (ver
"Automação do Kanban" abaixo).

---

## Stack e arquivos principais

| Arquivo | Responsabilidade |
|---|---|
| `main.py` | Entry point; fluxo email → OTP/Registo → OTP → sessão |
| `app/auth.py` | `request_access()`, `register_passwordless()`, `verify_otp()`, `refresh_access_token()`; timeouts nomeados e repetição só onde é segura |
| `app/http_client.py` | Constantes de timeout e `repetir_em_falha_de_rede()`, partilhadas por `auth.py` e `crm_client.py` |
| `app/session.py` | Persistência local em `~/.agent-local/session.json`; templates; `local_leads`; `local_copy_prompt` |
| `app/crm_client.py` | Cliente HTTP para backend-crm (JWT do utilizador); retry automático em 401 via refresh token; timeouts nomeados e repetição só no idempotente |
| `app/maps_client.py` | Google Maps: proxy (assinante) / Places API directa (chave própria) / Selenium (fallback gratuito) |
| `app/whatsapp_client.py` | Wrapper singleton sobre `agent/whatsapp_runner.py`; mantém o Chrome vivo entre envios |
| `agent/whatsapp_runner.py` | Selenium: abre chat, digita, envia, detecta número inválido |
| `app/local_copy.py` | Geração de copy local via OpenAI directa (não-assinante) |
| `app/export.py` | Export `.xlsx` via openpyxl |
| `app/ui/main_screen.py` | Ecrã principal — sidebar + todos os painéis (Pesquisar, Assistente IA, Prospectar, Histórico, Conta) |
| `app/ui/login_screen.py`, `register_screen.py`, `otp_screen.py` | Fluxo de auth passwordless |
| `app/ui/server_wakeup_notice.py` | `AvisoArranqueMixin` — aviso "o servidor está a acordar" nos ecrãs de entrada |
| `app/ui/onboarding_screen.py` | Wizard multi-step (3 passos assinante / 4 passos gratuito) |
| `app/ui/settings_screen.py` | Chave Google Maps própria (não-assinante) |
| `app/ui/prospect_dialog.py` | Diálogo de prospecção individual (3 passos) |
| `app/ui/bulk_prospect_dialog.py` | Diálogo de prospecção em lote |
| `app/ui/history_screen.py` | (classe legada, não usada — histórico real é `_build_historico` em `main_screen.py`) |
| `app/ui/business_profile_screen.py` | Modal de perfil de negócio local (não-assinante) |

**Config:** `~/.agent-local/session.json` (sessão, chaves, templates, leads locais, prompt custom). `BACKEND_URL` via `.env`.

---

## Autenticação (passwordless OTP)

Fluxo sem senha, backend-core:

```
Email screen → POST /auth/request-access
  ├─ existing_user → OTP screen
  └─ new_user → Register (nome, whatsapp, setor) → POST /auth/register-passwordless → OTP screen
OTP screen → POST /auth/verify-otp(email, code) → { access_token, refresh_token } → sessão
```

- Reenvio de código com countdown de 60s.
- `access_token` (24h TTL) + `refresh_token` (30d TTL, `type:"refresh"`).
- `crm_client._request()`: em 401, chama `POST /auth/token/refresh` silenciosamente, persiste a nova sessão via `save_session()` e repete o pedido original — sem interacção do utilizador. Sessões antigas sem `refresh_token` recebem 401 normal (login manual necessário uma vez).
- Modo offline: `_check_session` em `main.py` engole exceptions de rede e preserva o `subscription_status` em cache da última sessão válida.

### Timeouts e repetições (`http_client.py`)

Timeouts são `(connect, read)` e vivem em três constantes de `app/http_client.py`,
nunca soltos nas chamadas. `auth.py` e `crm_client.py` usam as mesmas; em
`crm_client` elas têm os alias locais `_T_READ` / `_T_WRITE` / `_T_HEAVY`, e
`_request()` aplica `T_WRITE` a quem não passar nenhum:

| Constante | Valor | Onde |
|---|---|---|
| `T_READ` | `(10, 30)` | GETs de leitura e polling |
| `T_WRITE` | `(10, 45)` | POST/PATCH de escrita, login e fluxo de código |
| `T_HEAVY` | `(10, 120)` | upload, geração de copy, Assistente IA e gravar conta SMTP |

O `read` é generoso porque o backend de produção arranca a frio: um read curto
fazia o cliente desistir de operações que o servidor tinha concluído, e o ecrã
reportava erro num lote bem-sucedido.

`http_client.repetir_em_falha_de_rede(fn)` repete até 2 vezes (1 s, 3 s) em
`Timeout` e `ConnectionError` — nunca em erro HTTP, que já é resposta do
servidor. `crm_client._request_idempotent()` é o seu invólucro. **Só é usado onde
repetir dá o mesmo resultado que uma chamada só:**

| Repete | Não repete |
|---|---|
| GETs de acção do utilizador (Kanban, histórico, mensagens do lead) | `enqueue_whatsapp` / `enqueue_email` — uma 2.ª chamada com mensagem escrita à mão cria `message_id` novo e, com ele, **job a dobrar** |
| `create_lead` **com telefone** — o backend deduplica por telefone e devolve `status: "exists"` | `create_lead` sem telefone — sem deduplicação, repetir criaria duplicado |
| `move_lead_category`, `log_outbound` — escrevem o mesmo estado | uploads e chamadas de LLM — não idempotentes |
| `login`, `refresh_access_token` — só emitem token, não gravam nem rodam o refresh token | `verify_otp` — o código é de uso único (`used = 1`) e cada falha conta para o bloqueio por tentativas |
| `check_subscription`, `get_smtp_status`, `_get_user_name` — leituras | `request_access`, `register_passwordless`, `register` — contam para o limite anti-spam de envio de OTP |
| `disconnect_smtp_account` — apagar duas vezes dá o mesmo estado | `save_smtp_account` — testa a ligação SMTP a sério; GETs de polling, cujo próximo tick já é a repetição |

Nos ecrãs, o resultado desconhecido é dito como tal: `_save_all_to_crm` separa
**guardado / já existia / sem resposta a tempo / erro real** (com o motivo do
primeiro erro) em vez de contar tudo como erro. Nas chamadas que não repetem, a
mensagem de timeout diz o passo seguinte em vez de um "tente novamente" genérico
— pedir um código novo, ou ver o email antes de pedir outro.

### Sinal de vida enquanto o servidor acorda

Nos ecrãs de entrada o arranque a frio não pode ser absorvido por repetição (ver
tabela acima), só pela espera — até 45 s. `app/ui/server_wakeup_notice.py` dá a
`LoginScreen` e `OtpScreen` o `AvisoArranqueMixin`: o `_set_loading(True)` de cada
ecrã agenda, com `after`, uma mensagem em âmbar ao fim de **8 s** no label `_error`
que eles já tinham — "O servidor está a acordar — isto pode demorar até um
minuto…" — e `_set_loading(False)` cancela com `after_cancel`.

O aviso nunca tapa uma mensagem que já esteja no ecrã, e só mexe na cor do label
se chegou mesmo a aparecer (senão pintava de vermelho o "Novo código enviado!" do
reenvio). Sem widget novo e sem thread nova.

---

## Ecrãs e navegação

Sidebar: Pesquisar · Assistente IA · Prospectar · Histórico · Conta.

Onboarding (primeira sessão, `onboarding_done` em `session.json`):
- Assinante: 3 passos (boas-vindas, como pesquisar, como exportar).
- Gratuito: 4 passos (boas-vindas, modo Selenium, upgrade pitch com link para landing page, como começar).

---

## Pesquisa Google Maps

Três modos, resolvidos por `maps_client.py`:

| Modo | Condição | Mecanismo |
|---|---|---|
| Proxy assinante | `subscription_status=active` | `POST /agent/maps-search` no backend-core — chave `GOOGLE_MAPS_API_KEY` do owner nunca sai do servidor |
| Chave própria | Não-assinante com chave configurada em ⚙ Configurações | Google Places API directa |
| Selenium (fallback) | Não-assinante sem chave | Scraping do Google Maps via Chrome; mais lento (30s–vários minutos conforme limite) e menos fiável |

`POST /agent/maps-search` (`backend-core/app/api/agent_proxy.py`) verifica assinatura **antes** de checar a chave configurada (403 para não-assinante, 503 se a chave do owner não estiver configurada).

Export: botão "📥 Exportar Excel" gera `.xlsx` com linha de título, contagem, cabeçalhos e dados via `openpyxl`.

---

## Prospecção WhatsApp (Selenium)

`whatsapp_client.py` mantém um `WhatsAppRunner` singleton vivo enquanto a app está aberta — o Chrome não reinicia entre envios. Primeiro uso aguarda scan manual do QR Code (até 120s).

### Envio individual (`prospect_dialog.py`)

```
Clica 📱 → formulário (telefone + mensagem, template opcional)
  → send_message() via Selenium
  → Assinante: cria/reutiliza lead via crm_client.create_lead() (dedupe por phone)
              + log_outbound() (prospection_logs, action='manual_outbound')
  → Não-assinante: sem chamada ao backend-crm; regista no Kanban local (ver abaixo)
```

`create_lead()` sempre envia `country_code="BR"`; o telefone deve ser normalizado
com `+` inicial antes de chamar (feito em `_phone_clean`) para não duplicar o
código de país na normalização E.164 do backend (`services/phone_normalizer.py`).

### Envio em lote (`bulk_prospect_dialog.py`)

Loop sequencial com delay configurável (5/10/15/30s) entre leads, checkbox
"Registar no CRM" (assinante), botão cancelar verificado a cada iteração.
Não editável a lista de números antes de enviar.

### Anti-detecção (Selenium)

`agent/whatsapp_runner.py::_type_and_send` divide o texto em parágrafos
(blocos separados por linha em branco — cada `\n` isolado seria interpretado
como Enter = enviar) e envia cada parágrafo como mensagem própria, com pausa
aleatória de 5–15s entre parágrafos (`PARAGRAPH_PAUSE_RANGE`). Entre leads
diferentes em envio em massa, pausa aleatória de 25–60s
(`_send_selected_local_leads`, Kanban local).

### Detecção de número inválido

`_detect_invalid_number` procura a frase "não está no whatsapp"/"is not on
whatsapp" (variantes) no texto visível de toda a página — o WhatsApp Web
sinaliza número inválido via popup modal, não via `[data-testid='alert']`.
Verificação corre logo após o carregamento da página, antes de esperar o
composer.

---

## Kanban de Prospecção (painel "Prospectar")

Duas implementações paralelas conforme `subscription_status`, mesma estrutura visual de 3 colunas (À Prospectar / Em Andamento / Qualificação).

### Assinante — Kanban remoto

Dados via `GET /api/leads` (filtro por categoria) + `PATCH /api/leads/{id}`
(`move_lead_category`). Origem: leads guardados via 💾 na Pesquisa ou criados
pelo Assistente IA aparecem automaticamente em "À Prospectar".

### Automação do Kanban (Fase 10)

Substitui os antigos botões manuais "→ Iniciar"/"→ Qualificar"/"📱" nos
cards por:

- **Checkboxes** por card em "À Prospectar" + "Seleccionar todos" no header da coluna
- **BulkActions inline**: mensagem partilhada (opcional — cai para a última mensagem salva do
  canal escolhido) + selector de canal **WhatsApp/Email** + botão "📤 Enfileirar" →
  `POST /api/prospeccao/whatsapp/enqueue` (cria jobs `whatsapp.send.local`, mesmo job type
  documentado em [`agents.md`](agents.md#job-types-canônicos)) ou `POST /api/prospeccao/email/enqueue`
  (cria jobs `email.send.cold` — ver [`plans-limits.md`](plans-limits.md) para o limite diário) —
  move os leads para "Em Andamento" imediatamente. Sem preferência de canal salva no perfil: a
  escolha é sempre por-lote, feita neste selector. Leads sem email cadastrado são
  automaticamente pulados ao escolher o canal Email (motivo `email_ausente` no resumo); leads
  sem mensagem salva no canal escolhido e sem mensagem digitada no campo opcional também são
  pulados (`sem_mensagem`)
- **Barra de estado**: badge "Agente Online/Offline" (`GET /api/agents/overview`) + contador "Pendentes: N"; não existe badge de conexão WhatsApp Web (ver `docs/plans/agent-local-melhorias-futuras-V3.md`, M8)
- **Polling + refluxo automático**: thread a cada 5–10s consulta `GET /api/prospeccao/whatsapp/recent` e move o lead conforme `jobs.status`: `"completed"` → `qualification`; `"failed"` → `to-prospect` de volta

Os jobs enfileirados por este mecanismo são processados pelo worker "Agente
Local" clássico (ver [`agents.md`](agents.md#agentes-locais-infrastructure-layer)),
não pela própria instância do app desktop — daí o badge "Agente
Online/Offline" poder mostrar offline mesmo com a app aberta.

**Guarda de duplo-clique:** enquanto o lote corre, `_set_bulk_enqueue_busy(True)`
põe `_bulk_enqueue_busy = True`, desactiva o botão ("⏳ A enfileirar…") e bloqueia
o campo de mensagem; um segundo clique sai sem efeito. O estado é sempre devolvido
no `finally` da thread, por isso uma falha a meio não deixa a barra presa. A mesma
guarda cobre o envio local (`_send_selected_local_leads`), onde a janela dura
minutos por causa das pausas de 25–60 s entre leads.

Os outros dois caminhos de lote têm guarda da mesma família, cada uma à medida do
que ali pode correr mal:

| Botão | Guarda | Porquê assim |
|---|---|---|
| "💾 Guardar todos no CRM" (header dos resultados) | `_save_all_busy` + `_set_save_all_busy` ("⏳ A guardar…"), estado devolvido no `finally` | O popup de progresso é modal, mas o "Fechar" dele solta o `grab` com a thread a correr: sem a guarda, dava para arrancar um segundo lote. A flag vive no construtor do ecrã, não no do painel, porque uma pesquisa nova reconstrói o header a meio do lote — e o botão novo nasce já travado |
| "📱 Prospectar agora →" / "📱 Prospectar seleccionados" (mesmo handler, `_prospect_selected`) | Referência ao diálogo aberto (`_bulk_prospect_dialog`): o segundo clique faz `lift()` + `focus()` | Não há thread nenhuma, e um "ocupado" temporal não serviria — o `BulkProspectDialog` fica aberto à espera do utilizador. O que se trava é **dois diálogos sobre os mesmos leads** |

As escritas no label de progresso do "Guardar todos" passam por um `_escrever` que
ignora o label já destruído: fechar o popup a meio deixou de deixar rasto de
`TclError` na consola.

**Sem resposta a tempo ≠ falhou:** um `Timeout`/`ConnectionError` no enfileirar
mostra `⚠ Sem resposta a tempo — pode ter sido enfileirado` e recarrega o Kanban,
em vez de afirmar erro. O enfileiramento **não** é repetido (ver "Timeouts e
repetições" abaixo).

### Não-assinante — Kanban local

Sem qualquer chamada ao backend-crm. Armazenamento em
`session["local_leads"]` (mesmos nomes de campo do Kanban remoto:
`companyName`/`phone`/`category`/`id`/`origin`/`customMessage`), via
`session.py`: `get_local_leads` / `upsert_local_lead` (idempotente por
telefone — usado ao *criar* leads a partir de resultados de pesquisa) /
`update_local_lead` (match por `id` — usado ao editar um lead já conhecido,
nunca `upsert_local_lead` para isso) / `move_local_lead` / `delete_local_lead`.

Movimentação mecânica após cada envio Selenium (espelha o refluxo remoto):
sucesso → `qualification`; falha → `to-prospect`.

Modal de detalhe do lead (`_show_local_lead_detail`): edição de
`companyName`/`contactName`/`phone`, mensagem editável, "✨ Gerar copy" (via
`local_copy.py`), "📱 Reenviar agora", "🗑 Eliminar lead" (com confirmação).

---

## Conta de Email (SMTP)

Card "📧 Conta de email (prospecção)" no painel "Conta" (`_build_smtp_card` em
`main_screen.py`), logo após o card "A minha conta". Visível para **todos os planos**, incluindo
`crm_free` — usuários gratuitos do agent-local nunca abrem o frontend-crm, então esta é a única
forma de conectarem uma conta de email.

- Campos: host, porta (default `587`), username, senha (toggle 👁 mostrar/ocultar), nome do
  remetente (opcional)
- Botão "?" ao lado do campo de senha abre popup com o passo-a-passo para gerar uma senha de app
  do Gmail (activar verificação em 2 etapas → `myaccount.google.com/apppasswords`) + atalho que
  abre essa página no browser (`webbrowser.open`)
- "Conectar" chama `PUT /users/me/smtp` (backend-core) — testa o login SMTP de verdade antes de
  salvar; erro amigável no card se falhar (nada é persistido)
- Status mostra "✓ Conectado — {username}" ou "Não conectado"; campos (excepto senha) são
  pré-preenchidos ao reabrir se já houver conta conectada (`GET /users/me/smtp/status`)
- "Desconectar" chama `DELETE /users/me/smtp`, limpa os campos do formulário

Ver [`auth-email.md`](auth-email.md#conta-smtp-do-utilizador-cold-outreach-por-email) para os
endpoints, o modelo de dados (colunas em `users`) e a encriptação da senha.

---

## Assistente IA (painel)

Espelha `frontend-crm/src/pages/AssistenteIA.tsx`, fluxo de 5 passos, 100% no agent-local:

```
Passo 1 — Fonte: upload de ficheiro (XLSX/CSV) ou "usar resultados da Pesquisa actual"
  → POST /uploads → upload_id + colunas detectadas
Passo 2 — Mapeamento de colunas (auto-detecção: empresa, contacto, telefone, notas)
Passo 3 — Prévia: POST /assistente-ia/preview → stats (total/criar/actualizar/pular) + amostra de 10 linhas
Passo 4 — Opções: criar cards? gerar copys com IA? canais (WhatsApp/Email/Instagram);
          marcar qualquer canal liga automaticamente "Gerar copys com IA"
          (não cobre o caso do canal já vir pré-marcado sem interacção — M6)
Passo 5 — POST /assistente-ia/processar → stats finais + prévia scrollável das
          mensagens geradas (GET /api/assistente-ia/messages/{lead_id})
```

Pontos de entrada:
- Botão "✨ Gerar copy com IA" no header dos resultados de Pesquisa (assinante) → navega directo para o Assistente IA com os resultados já convertidos e enviados.
- Botão "🔄 Gerar copys para leads sem copy" — busca leads do Kanban remoto sem mensagem gerada. `GET /api/leads` inclui `hasMessages` (via `LEFT JOIN` agregado em `msg_agg`) para filtrar client-side sem N+1 de `GET /api/assistente-ia/messages/{id}` por lead. Guarda `self._ai_existing_flow_running` impede reentrância.

Modal de detalhe do lead no Kanban remoto: mensagens por canal editáveis
(`CTkTextbox`), "Copiar" e "Guardar alteração" via
`POST /api/assistente-ia/messages/upsert`.

---

## Geração de Copy

Dois caminhos, ambos suportam prompt personalizado por variáveis.

### Remota (assinante) — `POST /api/prospeccao/generate-copy`

`backend-crm/routes/prospeccao.py` busca `ai_profile` via
`fetch_core_ai_profile` (fallback gracioso para `{}`) e monta `business_ctx`
(Empresa/Nicho/Oferta/Público-alvo) a partir de
`brand_name`/`niche`/`offer_description`/`target_audience`/`name`. Instrução
anti-placeholder (`[Seu Nome]`/`[Sua Empresa]` nunca literais). Se o
`ai_profile` estiver vazio, cai para o comportamento genérico (sem falhar) —
mas pode produzir gaps gramaticais nesse caso (ver M7 em
`docs/plans/agent-local-melhorias-futuras-V3.md`).

### Local (não-assinante) — `local_copy.py::generate_copy_local`

Chamada directa à OpenAI com `session["openai_api_key"]` do próprio
utilizador. Requer chave configurada e `session["local_business_profile"]`
(niche/offer_description/target_audience/brand_name, editado via
`BusinessProfileScreen`). Mesmo padrão `business_ctx` e instrução
anti-placeholder da geração remota. Nada disto passa pelo backend-crm.

Botão "✨ Gerar copies (local)" na Pesquisa (não-assinante): processa até
`_LOCAL_COPY_BATCH_LIMIT = 15` leads seleccionados sequencialmente, cria/actualiza
cards no Kanban local (`category="to-prospect"`).

### Prompt personalizado (`session["local_copy_prompt"]`)

Configurado em ⚙ Conta (visível a todos os planos), com variáveis
`[empresa]`/`[setor]`/`[contacto]`/`[canal]`/`[tom]`/`[nicho]`/`[oferta]`/`[marca]`.
Quando preenchido, o texto (com variáveis já substituídas pelos dados reais do
lead) é enviado como script de referência — a IA gera uma variação, não copia
literalmente.

Propagado como `custom_prompt_template` em toda a cadeia: `local_copy.py`
(caminho local) e `crm_client.generate_copy()` /
`crm_client.processar_assistente_ia()` → `backend-crm/routes/prospeccao.py` +
`routes/assistente_ia.py` → `automations/assistente_ia/processor.py` →
`automations/assistente_ia/llm.py::generate_for_lead()`. Todos os pontos de
entrada de geração (avulsa, lote, leads existentes) devem passar este campo —
se um novo botão de geração for adicionado, replicar o mesmo parâmetro.

---

## Histórico

Painel inline "Histórico" (`_build_historico` em `main_screen.py` — a classe
`HistoryScreen` existe no código mas não é usada). Duas fontes:
- Assinante: `GET /api/prospeccao/history` (JOIN `prospection_logs` + `leads`)
- Log local JSONL: `session.append_prospect_log`/`get_prospect_log`

Colunas da tabela: Data/Hora, Nome, **Canal** (`Email`/`WhatsApp`, a partir de
`prospection_logs.channel`), **Contacto** (email do destinatário quando `channel="email"`,
telefone caso contrário — `"—"` para entradas antigas sem o dado gravado), Estado
(`Enfileirado`/`Enviado`/`Falhou`, verde/vermelho por acção), Notas. Registos sem `channel`
(log local JSONL, não-assinante) caem no fallback `"—"` sem quebrar.

Cobertura do ciclo de vida do email cold outreach: `queued` é gravado ao enfileirar
(`enqueue_email_jobs`); `sent`/`failed` só depois de o `email_worker`
(`backend-executors`) reportar o resultado via `POST /api/internal/jobs/{id}/complete|fail`
— ver [`agents.md`](agents.md#fluxo-end-to-end-via-backend-executors-ex-email-cold-outreach).
`failed` só é gravado na tentativa definitiva (não em cada retry intermédio).

"Exportar CSV" usa a mesma lista já carregada para a tabela (`self._historico_entries`) — não deve re-buscar dados. Mesmas colunas do painel (incluindo Canal/Contacto).

### O que entra no histórico

`prospection_logs` guarda todo o tipo de evento do lead. `services/prospection_history.py` devolve só
os envios de prospecção, uma linha por envio:

| Estado | Linhas |
|---|---|
| Enviado | `manual_outbound`, ou `sent` com `message_id` |
| Falhou | Último `failed` de um envio, com `message_id` (o Agente Local grava um por tentativa) |
| Na fila | Último `queued` da mensagem, com job `pending`/`in_progress`, mesmo que uma tentativa já tenha falhado |

`message_id` separa a prospecção das mensagens do bot (Fluxo de Venda, follow-up manual): usam o mesmo
job `whatsapp.send.local`, sem linha em `messages`.

`GET /api/prospeccao/history` aceita `limit`, `offset`, `channel` e `status` (`sent`/`failed`/`queued`).
`manual_outbound` não guarda canal, por isso fica de fora quando se filtra por canal.

### Resumo agregado (sent/failed/queued)

`GET /api/prospeccao/history/summary` (`channel` opcional) devolve contagens exactas
`{"sent": N, "failed": N, "queued": N}` das mesmas linhas que a lista devolve.

- **agent-local:** `crm_client.get_prospect_history_summary` busca o resumo junto com o
  histórico em `_build_historico`, só na branch assinante; renderiza o label
  `"✓ X enviados  ⚠ Y falhados  📥 Z enfileirados"` (partes omitidas quando o valor é 0) por
  baixo do total de registos. Contas em modo log local (não-assinante) não mostram este
  resumo — não há tabela `jobs` nem rota disponível nesse modo.
- **frontend-crm:** os números do filtro da página Pesquisa.

### Página Pesquisa do CRM

`frontend-crm/src/pages/Pesquisa.tsx` mostra o mesmo histórico, agrupado por dia no fuso do negócio. Os blocos
ficam em `src/components/prospection-history/` e as regras, em funções puras, em `src/lib/prospectionHistory.ts`.

- **Os números são o filtro.** Estado e canal são filtrados no backend, em páginas de 50, para os números
  baterem com a lista.
- **Motivos de falha:** `failureReason` traduz os códigos de `agent-local/agent/whatsapp_runner.py` e o início
  das mensagens de `backend-executors/app/runners/email.py`. Um motivo desconhecido aparece como foi gravado.
- **Colunas só a partir de `lg`:** em `md`, com o menu lateral aberto, sobram 512 px.
- **Extensões do app:** nenhum código as executa; `enabled_extensions` só muda o texto da linha. "Tenho
  interesse" abre o WhatsApp de `VITE_WHATSAPP_UPGRADE_NUMBER` e não aparece sem ele.

---

## Sessão local (`session.json`)

Campos relevantes: `access_token`, `refresh_token`, `subscription_status`,
`onboarding_done`, `google_maps_api_key`, `openai_api_key`,
`local_business_profile`, `local_copy_prompt`, `local_leads` (array),
`templates` (mensagens salvas), `prospect_log` (JSONL de auditoria bruta,
independente do Kanban local).

Guardado em texto simples em `~/.agent-local/session.json` — mesmo
precedente para `google_maps_api_key` e `openai_api_key`.

---

## Empacotamento e Distribuição (.exe)

Só Windows. PyInstaller (`agent-local.spec`, `build.bat`) gera
`dist/agent-local.exe` (`--onefile`, `console=False`) — um único arquivo que
abre por duplo clique, sem precisar de Python/`.venv` no PC do utilizador.

**Fallback de URL de produção:** sem `.env`/env vars, `app/auth.py::_get_core_url()`
e `app/crm_client.py::_base()` apontam para o backend real em produção
(Railway) em vez de `localhost` — necessário porque um `.exe` distribuído a
um cliente não tem `.env` nenhum. Overrides via `CORE_BASE_URL`/`BACKEND_URL`
continuam a funcionar normalmente (comportamento em dev não muda, já que o
`.env` local sempre sobrepõe o fallback).

**Ícone:** `assets/icon.ico` (multi-tamanho, 16–256px) replica o mark "Lara
by DigitalPro" (quadrado `rounded-xl` com gradiente azul, ver
`website/src/pages/CRMLandingV2.tsx:266-269`). Aplicado no `.exe` via
`EXE(..., icon="assets/icon.ico")` no spec, e na janela via `iconphoto` +
`PIL.ImageTk.PhotoImage` em `main.py` — `iconbitmap` nativo do Tk falha
silenciosamente com `.ico` de frame comprimido em PNG.

**Instalador:** Inno Setup (`agent-local-installer.iss` + `build-installer.bat`)
gera `installer_output/DigitalPro-GeradorDeLeads-Setup.exe`.
`PrivilegesRequired=lowest` — não pede senha de administrador (cliente pode
não ser admin do próprio PC). Instala em
`{localappdata}\DigitalPro\GeradorDeLeads`, cria atalho no Menu Iniciar
(grupo "Gerador de Leads — Digital Pro") sempre e na Área de Trabalho por
padrão (desmarcável), regista em "Adicionar/Remover Programas", desinstala
limpo.

**Pré-requisito de distribuição (inalterado):** utilizador final precisa ter
o Google Chrome instalado — usado pelo fluxo Selenium de WhatsApp.

**Trade-off aceito:** `--onefile` extrai para uma pasta temp a cada
execução, gerando alguns segundos de atraso no arranque — ver M12 em
`docs/plans/agent-local-melhorias-futuras-V3.md` se quiser explorar
`--onedir`.

Guia de onboarding/validação com cliente real (não-técnico):
[`docs/ops/guia-teste-cliente-novo-exe-agent-local.md`](../ops/guia-teste-cliente-novo-exe-agent-local.md).
