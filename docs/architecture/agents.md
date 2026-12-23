# Agentes e AI Profiles

## Dois conceitos distintos

O sistema tem dois endpoints chamados "agente" com responsabilidades completamente diferentes:

| Conceito | Endpoint | Serviço | O que representa |
|---|---|---|---|
| **Agente Local** | `GET /api/agents/` | `backend-crm` (porta 8000) | Runner local que processa jobs de envio |
| **AI Profile** | `GET /ai-profiles/me` | `backend-core` (porta 8001) | Comportamento e personalidade do agente de IA |

**Para a tela de configuração do agente, ambos os endpoints são necessários.**

---

## Agentes Locais (Infrastructure Layer)

### Tabela `agents` (SQLite, backend-crm)

| Coluna | Tipo | Descrição |
|---|---|---|
| `id` | TEXT (PK) | UUID do agente |
| `name` | TEXT | Nome amigável |
| `token` | TEXT | Token de autenticação |
| `status` | TEXT | `offline\|online\|disabled` |
| `capabilities` | TEXT (JSON) | Tipos de job suportados |
| `version` | TEXT | Versão informada no registro |
| `last_seen_at` | DATETIME | Heartbeat recente (usado para status online/offline) |
| `revoked_at` | DATETIME | Preenchido quando revogado; token deixa de funcionar |

### Endpoints de ciclo de vida

| Método | Rota | Descrição |
|---|---|---|
| `POST` | `/api/agents/provision` | Gera `(agent_id, agent_token)` vinculado ao usuário |
| `GET` | `/api/agents` | Lista agentes do usuário (sem expor token) |
| `POST` | `/api/agents/register` | Heartbeat: atualiza status, capabilities, `last_seen_at` |
| `GET` | `/api/agents/next-job` | Busca próximo job para o agente (com lease) |
| `POST` | `/api/agents/report` | Reporta conclusão/erro de um job |
| `POST` | `/api/agents/{id}/revoke` | Revoga o agente (`revoked_at`, `status=disabled`) |
| `POST` | `/api/agents/{id}/reprovision` | Gera novo token para o mesmo agente |
| `GET` | `/api/agents/overview` | Lista com contadores (painel admin/usuário) |

### Schema de resposta `GET /api/agents/`

| Campo | Tipo | Descrição |
|---|---|---|
| `agent_id` | string | UUID (alias do campo `id`) |
| `name` | string\|null | Nome amigável |
| `capabilities` | string[]\|null | Lista de job types suportados |
| `status` | string\|null | `"online"`, `"offline"` ou `"disabled"` |
| `last_seen_at` | string (ISO-8601)\|null | Último heartbeat |
| `revoked` | boolean | `true` se `revoked_at != NULL` |
| `online` | boolean | `true` se `last_seen_at >= agora - seconds` |

### Job types canônicos

- `whatsapp.send.local` — envio de WhatsApp via runner local
- `whatsapp.followup.tick` — tick de follow-up agendado
- `maps.search.local` — busca Google Maps
- `maps.enrich.local` — enriquecimento de lead via Maps

Aliases aceitos: `whatsapp_send`, `maps_search_fallback`, `maps_enrich_fallback`

**Nenhum outro job type passa por aqui** — em particular `email.send.cold` **nunca** é
processado pelo Agente Local; ver "Dois caminhos de report de job" abaixo.

### Dois caminhos de report de job — Agente Local vs `backend-executors`

Existem **dois consumidores de jobs completamente separados**, cada um com o seu próprio
endpoint de "completar/falhar" — não confundir um pelo outro ao ligar um novo side-effect
(ex.: escrever em `prospection_logs`) a um tipo de job:

| | Agente Local | `backend-executors` |
|---|---|---|
| Autenticação | `agent_id` + `token` (tabela `agents`) | `X-Service-Token` |
| Buscar job | `GET /api/agents/next-job` | `GET /api/internal/jobs/next` |
| Reportar | `POST /api/agents/report` → `jobs_service.report_job()` | `POST /api/internal/jobs/{id}/complete` / `/fail` → `complete_job_internal()` / `fail_job_internal()` em `routes/executor.py` |
| Job types | os 4 "canónicos" acima (só WhatsApp/Maps) | todos os restantes — `email.send.cold`, `whatsapp.inbound.n8n`, `whatsapp.followup.pregenerate`, `whatsapp.appointment.*`, etc. |
| Side-effects por job type | dispatch dentro de `jobs_service.report_job()` (ex.: `_handle_whatsapp_report` para `whatsapp.send.local`) | dispatch dentro de `complete_job_internal()`/`fail_job_internal()` (ex.: `handle_email_report` para `email.send.cold`, tratamento de `TYPE_WHATSAPP_INBOUND`) |

**Consequência prática:** um novo side-effect para um job type específico só é executado se
for ligado ao dispatch do consumidor certo. Ligar ao dispatch errado compila e não dá erro
nenhum — o código fica silenciosamente morto, porque aquele job type nunca atravessa esse
endpoint. Confirmar sempre em `backend-executors/app/clients/crm_client.py` (ou no worker
correspondente) qual URL o processo que realmente executa aquele job type está a chamar.

**`prospection_logs` é um log de eventos, não uma tabela de estado actual:** o enqueue
(`enqueue_whatsapp_jobs`/`enqueue_email_jobs`) grava uma linha `action="queued"`, e quando o job
resolve, o dispatch acima grava uma **segunda linha nova** (`"sent"`/`"failed"`) — a linha
`"queued"` original não é apagada nem actualizada. O Agente Local grava ainda um `"failed"` por
tentativa. Por isso `services/prospection_history.py` junta os eventos e devolve uma linha por envio:
`"queued"` só enquanto houver job `pending` ou `in_progress`, e de vários `"failed"` só o último.

### Opt-out: nada automático sai

A regra é fixa (`services/opt_out.py::detect_opt_out`) e igual em todas as contas: não há
configuração no ecrã (a Camada 3 mostra um cartão só de leitura; os campos `opt_out_*` de
`offer_pack` não têm leitor). `inbound_handler._handle_opt_out` corre antes do limite do plano,
da pausa geral, do bot desligado e da junção de mensagens: regista, desliga o bot
(`bot_disabled_reason="opt_out"`), encerra follow-up, fecha tarefas, avisa o dono e, se o bot
estava a responder, envia uma confirmação de texto fixo. O Playground faz o mesmo
(`routes/playground.py::_simulate_opt_out`).

Quem pediu para parar está em `contact_opt_outs`; a pergunta é sempre
`services/opt_out.py::can_send_automatically()`, que verifica o telefone de destino **e** o
telefone gravado no contacto. Um envio automático novo tem de passar por um destes pontos:

| Ponto | O que faz com quem pediu para parar |
|---|---|
| As duas entregas de tarefas (`jobs_service.skip_opted_out_jobs`) | fecha a tarefa na hora de sair (`completed`, `result={"skipped": true, "reason": "opt_out"}`) |
| `POST /api/whatsapp/outbound` (texto principal do executor) | responde `status="opted_out"`; o executor conclui sem enviar |
| `POST /api/internal/contacts/send-permission` (restantes envios do executor, `runners/whatsapp.py::_contact_allows_send`) | `allowed=false`; sem resposta do CRM o executor não envia |
| Prospeção (`enqueue_whatsapp_jobs`) | salta o contacto com motivo `opt_out` |
| "Iniciar follow-up" e "Retomar" (`routes/leads.py`) | recusam com `409`, sem ligar o bot |
| Arranques automáticos (inatividade, check-in de cliente, carrinho abandonado; `followup_state.py`) | não arrancam |

Passam o dossiê para o operador (`payload.briefing`) e os envios manuais do dono
(`payload.source` `manual`; `followup_send_now` só em tarefas antigas). Um tipo de job novo que envie mensagem ao
contacto entra em `_AUTOMATIC_CONTACT_JOB_TYPES` (`jobs_service.py`).

**Só o botão "Reativar bot" do cartão revoga o registo.** Voltar a ligar o bot por outro caminho
(follow-up, resultado de reunião, cancelamento) não revoga, por isso o cartão
consulta `GET /api/leads/{id}/opt-out` e mostra o bloqueio mesmo com o bot ligado. A retoma da
pausa geral não liga quem pediu para parar ([`bot-global-pause.md`](bot-global-pause.md)). Reativar mostra
um alerta com confirmação e chama `POST /api/leads/{id}/bot-disabled` com `revoke_opt_out=true`;
sem esse campo a rota responde `409` e não muda nada.

### Avisos ao dono

Tabela `notifications`, criada por `services/owner_notifications.py`, no máximo um aviso por
contacto e tipo em 12 h. Um novo pedido de paragem depois de uma reativação volta a mostrar o
aviso dessa janela. Os avisos são só no CRM.

| `type` | Quando | Etiqueta no cartão do Kanban |
|---|---|---|
| `opt_out` | pedido de paragem | "Pediu para não receber mensagens" |
| `opt_out_reply` | mensagem de quem já pediu para parar | "Escreveu depois de pedir para parar" |
| `handoff_requested` | `POST /api/internal/logs/handoff-requested` | "Pediu para falar com uma pessoa" |
| `handoff_other` | mesma rota, com motivo do sistema (`llm_failure`, `service_not_in_table`, `service_not_in_table_insisted`, `ai_unsure`) | "A IA passou a conversa para você" |
| `followup_paused_by_reply` | resposta a um follow-up | "Respondeu ao follow-up" (abre a página Follow-ups) |
| outros (ex.: `buying_signal_detected`) | — | o texto do tipo (`lib/notificationLabels.ts`) |

Os mesmos textos aparecem no cartão e no Dashboard ("Precisa da sua atenção"). Clicar numa etiqueta
do cartão abre-o com a conversa de WhatsApp no topo (`LeadConversation.tsx`) e marca esses avisos como
lidos; no Dashboard, "Abrir lead" mostra a conversa e quem marca como lido é o botão "Visto". Revogar o
opt-out marca como lidos os avisos `opt_out` e `opt_out_reply` do contacto.

### Fila resiliente

- `scheduled_at` respeitado — jobs futuros não são entregues antes da hora
- Lease/TTL: jobs `in_progress` há mais de 10min são reabertos para `pending`
- Backoff em falha: tentativa 1 → +60s; tentativa 2 → +180s; tentativa 3 → `failed` definitivo
- `report` falha com `409` se job não estiver mais `in_progress` (protege contra report atrasado)

### Concorrência SQLite (WAL + busy_timeout) e a regra "nunca criar job dentro de uma transação aberta"

`get_connection()` (`backend-crm/database.py`) habilita `PRAGMA journal_mode=WAL` e
`PRAGMA busy_timeout=5000` em toda conexão — dá margem de ~5s para uma conexão esperar
o lock de escrita de outra em vez de falhar na hora com `sqlite3.OperationalError:
database is locked`. Isto é defesa em profundidade para contenção genuína entre
conexões diferentes (ex.: webhook do WhatsApp processando ao mesmo tempo que o
reconciliador de follow-up faz uma verificação periódica) — não resolve, sozinho, uma
conexão que tenta escrever enquanto ainda segura o lock de outra transação sua própria
(autodeadlock).

**Invariante:** `create_job()` abre a sua própria conexão SQLite — chamá-lo enquanto o
código chamador ainda está dentro de um `BEGIN IMMEDIATE`/transação própria não
commitada causa autodeadlock (a conexão nova nunca consegue obter o lock, porque quem
o segura é a mesma linha de execução esperando por ela). Duas soluções aplicadas:

- **Coletar specs, criar depois do commit** — `complete_job_internal()`
  (`routes/executor.py`) não cria jobs directamente: as funções de dispatch que
  precisam de enfileirar algo (`_dispatch_system_actions`, `_dispatch_sales_flow_media`,
  `_build_preagendamento_checkin_job`) devolvem uma spec de job em vez de chamar
  `create_job()`; `complete_job_internal()` acumula essas specs e só as materializa
  depois do próprio `conn.commit()`.
- **Mover a chamada para depois do commit do chamador** — quando a própria função de
  negócio não abre transação (recebe uma `conn` já aberta por quem a chama),
  `create_job()` não é chamado dentro dela: o retorno indica o que precisa ser
  enfileirado, e quem chamou cria o job só depois do seu `conn.commit()`. Ver
  `progress_followup_after_auto_send()` em [`followup.md`](followup.md) para o exemplo
  aplicado.

Ao adicionar um novo side-effect que crie job dentro de `complete_job_internal()` ou de
qualquer função que receba uma `conn` de transação alheia, seguir um dos dois padrões
acima — nunca chamar `create_job()` diretamente enquanto essa transação ainda está
aberta.

---

## AI Profile (Business Layer)

### Schema do `GET /ai-profiles/me` (backend-core)

| Campo | Tipo | Descrição |
|---|---|---|
| `id` | integer | ID interno |
| `user_id` | integer | ID do dono |
| `template_key` | string | Template base do agente |
| `name` | string | Nome do agente (como se apresenta ao lead) |
| `brand_name` | string | Nome da empresa/marca |
| `tone_of_voice` | string | Tom de comunicação (texto livre) |
| `timezone` | string\|null | Fuso horário (padrão: `"UTC"`) |
| `niche` | string | Nicho de mercado |
| `target_audience` | string | Descrição do público-alvo |
| `offer_description` | string | Descrição completa da oferta |
| `goals` | string | Objetivos do agente |
| `custom_instructions` | string\|null | Instruções injetadas no system prompt |
| `agent_mode` | string (enum) | Forma de vender (padrão: `"sdr_scheduler"`) |
| `presentation_variant` | string\|null | Variante de apresentação |
| `appointment_mode` | string (enum) | Coluna própria (padrão: `"exploratory"`). Ver enum abaixo e [`pipeline-phases.md`](pipeline-phases.md#presentation) para o efeito no prompt da filha de apresentação |
| `hybrid_flow_style` | string\|null | Estilo do fluxo híbrido |
| `offer_pack` | object\|null | JSON de configuração da oferta |
| `identity_mode` | string (enum) | Modo de identidade (padrão: `"human_agent"`) |
| `handoff_policy` | string (enum) | Política de handoff (padrão: `"keep_active_notify"`) |
| `handoff_custom_text` | string\|null | Mensagem enviada ao lead no handoff |
| `requires_handoff` | boolean | Se o fluxo sempre exige handoff ao final |
| `human_in_loop` | boolean | Se humano deve aprovar mensagens antes do envio |
| `audio_transcription_enabled` | boolean | Se o agente transcreve áudios PTT via Whisper (padrão: `false`) |
| `response_style` | string | `"active"` (pergunta proativamente) ou `"passive"` (infere silenciosamente). Editável só na Camada 2 (`CamadaQualificacao.tsx`); a Camada 1 mostra-o em leitura |
| `qualification_price_disclosure` | string (enum) | Preço perguntado na qualificação: `"after_qualification"` (padrão — diz que os valores vêm a seguir e continua a qualificar; categorias de preço fora do prompt) ou `"on_request"` (responde com a tabela da base de conhecimento). Editável na Camada 2 (`CamadaQualificacao.tsx`). Ver [`knowledge-base.md`](knowledge-base.md#base-de-conhecimento-de-referência--knowledge_reference) |
| `qualification_fields` | list\|null | Campos de qualificação configurados via UI — substitui os defaults hardcoded quando presente. Cada entrada: `{key, label, question, passive_hint, mode, group?, qualify_if?, disqualify_if?}` |
| `qualification_extraction_tolerance` | string (enum) | Calibra o quão literal o extractor de campos de qualificação (`field_extractor.py`) precisa ser (padrão: `"equilibrado"`). Ver enum abaixo e [`pipeline-phases.md`](pipeline-phases.md#extração-de-respostas--field_extractorpy-llm-dedicada) |
| `nurture_vs_discard_rule` | string (enum)\|null | `"nurture"` (lead abaixo do score mínimo continua recebendo conteúdo, pode avançar depois) ou `"discard"` (arquivado imediatamente); padrão `"discard"` (`qualification_guardrails.py` trata `null`/ausente como `"discard"`). Editável em Camada Follow-up → "Leads abaixo do score mínimo" (`CamadaFollowup.tsx`) |
| `sales_flow` | object\|null | Fluxo de Venda — `{enabled, phases: [{id, blocks[]}]}`. Ver [`sales-flow.md`](sales-flow.md) |
| `cold_outreach_channel` | string (enum)\|null | `whatsapp_only`\|`email_first`. **Não consumido por nenhum fluxo** — a escolha real de canal (WhatsApp/Email) da prospecção fria é por-lote, no agent-local (ver [`agent-local-app.md`](agent-local-app.md)), não uma preferência de perfil. Coluna mantida no schema e exposta em `admin-agents-contract.md` desde a v1 do cold outreach, sem UI de edição activa |
| `offer_pack` | object\|null | JSON com configurações de oferta e comportamento de mídia (ver abaixo) |
| `origin_inbound_opener` | string\|null | Instrução de tom/abertura injectada no prompt quando `lead_origin=inbound` (lead veio ter com o operador) |
| `origin_outbound_opener` | string\|null | Instrução de tom/abertura injectada no prompt quando `lead_origin=outbound` (lead foi prospectado) |
| `appointment_reminder_offsets` | list[int]\|null | Offsets em minutos relativos ao início do appointment para enviar lembretes (ex: `[-1440, -60]` = 24h e 1h antes). Default por template se ausente |
| `briefing_enabled` | boolean\|null | Activa dossiê pré-reunião enviado ao operador (padrão: `true`) |
| `briefing_channel` | string\|null | Canal de envio do dossiê (padrão: `"whatsapp"`) |
| `briefing_lead_time` | integer\|null | Minutos de antecedência para enviar o dossiê (padrão: `120`) |
| `operator_whatsapp` | string\|null | Número WhatsApp do operador — destino do dossiê e dos alertas de sinal de compra |
| `buying_signal_keywords` | list[str]\|null | Keywords que detectam intenção de compra no inbound (ex: `["quanto custa", "como assino"]`). Detecção case-insensitive via substring |
| `payment_gateway` | string\|null | Identificador do gateway de pagamento (ex: `"hotmart"`, `"stripe"`) — compõe a URL do webhook |
| `payment_webhook_secret` | string\|null | Token de autenticação do webhook de pagamento |
| `first_reply_delay_min_seconds` | integer\|null | Delay mínimo (s) antes de responder à **primeira** mensagem de um lead (padrão: `0` = sem delay) |
| `first_reply_delay_max_seconds` | integer\|null | Delay máximo (s) antes da primeira resposta; o valor real é sorteado entre min e max (padrão: `0`) |
| `reply_delay_min_seconds` | integer\|null | Delay mínimo (s) antes de respostas a mensagens subsequentes (padrão: `0`) |
| `reply_delay_max_seconds` | integer\|null | Delay máximo (s) para mensagens subsequentes (padrão: `0`) |
| `availability_mode` | string (enum) | Janela de horário em que o agente responde (padrão: `"24h"`) |
| `availability_schedule` | string (JSON)\|null | Grade por dia da semana da janela de resposta, usada quando `availability_mode="custom"`. Ver [`humanization.md`](humanization.md#janela-de-horário-disponibilidade) |
| `professional_availability` | string\|null | Horários em que o profissional atende, em texto livre (ex.: `"Seg a Sex: 14h, 16h, 18h"`). Injectado na filha de agendamento como "DISPONIBILIDADE DO PROFISSIONAL"; vazio → a IA pergunta ao lead que horário prefere. Editável em Camada 5 · Apresentação. Ver [`agenda.md`](agenda.md#horários-de-atendimento-do-profissional-professional_availability) |
| `scheduling_offer_style` | string (enum) | Como a filha de agendamento trata um horário específico pedido pelo lead (padrão: `"offer_alternatives"`) |
| `default_session_duration_minutes` | integer\|null | Duração (em minutos) usada ao criar um appointment via IA quando não há duração mais específica disponível (padrão: `30`). Ver [`agenda.md`](agenda.md#duração-da-sessão-fixa-vs-por-serviço) |
| `session_buffer_minutes` | integer\|null | Intervalo mínimo (em minutos) que o agente deixa livre entre duas marcações — alarga os ocupados de outros leads e do Google antes de chegarem ao executor (padrão: `0`). Ver [`agenda.md`](agenda.md#intervalo-entre-sessões-session_buffer_minutes) |
| `meeting_management_enabled` | boolean | Se `True` (padrão), o bot reabre e gere cancelamento/reagendamento sozinho quando o lead pede mudança após confirmar uma reunião. Se `False`, o bot fica desactivado nessa janela, exigindo reactivação manual do operador. Ver secção "Toggle de Bot por Lead" |
| `followup_sdr_instructions` | string\|null | Instrução de texto livre injectada no prompt de follow-up quando `followup_variant=sdr_scheduler`. Sobrescreve as regras genéricas da variante com contexto específico do negócio |
| `followup_recovery_instructions` | string\|null | Instrução de texto livre para follow-up de cart recovery (`followup_variant=cart_recovery`) |
| `followup_postsession_instructions` | string\|null | Instrução de texto livre para follow-up pós-sessão (`followup_variant=hybrid_scheduler`) |
| `followup_goal_instructions` | object\|null | Dict por `followup_goal` para Agent 1 — ex: `{"advance_closing": "...", "nurture": "..."}`. Chaves opcionais; usa default da variante se ausente |
| `cart_recovery_attempt_instructions` | list[str\|null]\|null | Lista de 3 strings para Agent 2 — uma instrução por tentativa (1, 2, 3). Posição `null` mantém o default |
| `followup_outcome_instructions` | object\|null | Dict por `outcome` para Agent 3 — ex: `{"interested_not_closed": "...", "reschedule_needed": "..."}`. Chaves opcionais; usa default se ausente |
| `followup_auto_trigger_enabled` | boolean | Liga o disparo automático de follow-up para leads silenciosos em `apresentation`/`agendamento`, sem o operador arrastar o card (padrão: `false`). Restrito a `agent_1`/`agent_3`. Ver [`followup.md`](followup.md) |
| `followup_auto_trigger_inactivity_days` | integer | Dias de inatividade (última msg inbound / `lastMovement`) para disparar o follow-up automático (padrão: `3`) |
| `followup_checkin_auto_trigger_enabled` | boolean | Liga o check-in automático de cliente inativo em `client-list` (padrão: `false`). Restrito a `agent_1`/`agent_3` — Agent 2 fora. Ver [`followup.md`](followup.md) |
| `followup_checkin_inactivity_days` | integer | Dias de inatividade (última sessão/msg) para disparar o check-in automático (padrão: `30`) |
| `followup_checkin_instructions` | string\|null | Instrução de texto livre injectada no prompt de follow-up quando `followup_variant=client_checkin` |
| `llm_provider` | string (enum) | Provedor de LLM usado nas chamadas de IA (padrão: `"openai"`). Ver [`llm-architecture.md`](llm-architecture.md#multi-provedor-de-llm-openai-padrão--openrouter-alternativo) |
| `llm_provider_model` | string\|null | Modelo curado do OpenRouter (só relevante quando `llm_provider="openrouter"`) |
| `response_creativity` | string\|null | Temperatura da resposta da Filha: `creative` (0.9), `balanced` (0.5), `strict` (0.2); `null` = padrão do provedor. Ver [`llm-architecture.md`](llm-architecture.md#temperatura-da-filha) |

### Enums

**`template_key`**
| Valor | Tipo de agente |
|---|---|
| `""` | **Nenhum escolhido** — estado de toda a conta nova |
| `"sdr_padrao"` | SDR Padrão (agent_1) |
| `"consultor_especialista"` | Consultor Especialista (agent_1) |
| `"closer_agressivo"` | Closer Agressivo (agent_2) |
| `"hybrid_scheduler"` | Híbrido Agendador (agent_3) |

A string vazia **não é um valor legado nem um erro**: é o que o próprio
`GET /ai-profiles/me` grava ao criar o perfil de quem ainda não tem um
(`_upsert_ai_profile` com `{"template_key": "", "name": "", ...}`,
`backend-core/app/api/ai_profiles.py`). Nada a define antes disso, por isso é o
estado de qualquer conta no primeiro acesso a `/ai-profile`, até alguém escolher
o tipo.

**O assistente de primeiros passos existe e não serve para isto.** A rota
`/onboarding` está montada (`App.tsx`, dentro de `<Protected>`) e a página
funciona — 7 passos: empresa, serviço ou produto, nicho, ticket médio, preços,
oferta e público. Mas **nada no produto lhe aponta**: procurar `/onboarding` em
todo o repositório devolve só a definição da rota. E o `handleFinish` grava
`brand_name`, `niche`, `offer_description`, `target_audience` e `offer_pack` por
`PATCH /ai-profiles/me` — **não grava `template_key`**. Quem o acabasse continuava
sem tipo de agente. Quem for ligá-lo tem de lhe acrescentar esse passo.

`_validate_template_key` aceita só as quatro chaves de `AI_TEMPLATES` e recusa
tudo o resto, incluindo a vazia, nos três endpoints de escrita (`PUT` e os dois
`PATCH`). Logo o vazio **só pode existir, nunca ser enviado**: o corpo do
`PUT /ai-profiles/me` que o `frontend-crm` monta (`api.ts`, `api.agente.saveConfig`)
leva `template_key` apenas quando tem valor. Mandá-lo vazio de volta dava 400 e
impedia a conta nova de gravar qualquer campo do agente.

Do lado do `frontend-crm`, `template_key: ""` atravessa o `??` que lê o perfil
(`??` apanha `null`/`undefined`, não a string vazia), por isso cada ecrã tem de o
tratar como «sem tipo escolhido» — ver a regra na secção de UI abaixo. No
`backend-crm`, `routes/admin_agents.py` usa `or "sdr_padrao"`, que **apanha** a
vazia: o painel admin mostra o tipo por omissão, não o estado real.

**`agent_mode`**
| Valor | Sugestão inicial de obrigatórios ao criar o perfil | Normalizado para |
|---|---|---|
| `"sdr_scheduler"` | `service_interest`, `availability_window` | `"agenda"` |
| `"closer"` | `service_interest`, `price_acceptance` | `"direto"` |
| `"consultivo"` | `service_interest`, `urgency`, `decision_role` | `"consultivo"` |
| `"agenda"` | `service_interest`, `availability_window` | `"agenda"` |
| `"direto"` | `service_interest`, `price_acceptance` | `"direto"` |

É só a sugestão gravada em `qualification_required_fields` na criação (`_DEFAULT_QUAL_FIELDS`, `backend-core/app/api/ai_profiles.py`); depois é editável. O que vale em runtime é o `qualification_required_fields` do perfil — vazio significa nenhum campo obrigatório.

**`presentation_variant`**: `"sales"`, `"scheduler"`, `null`. Default por `agent_mode` quando `null` — `direto`/`closer→sales`, `agenda`/`consultivo→scheduler` (`_resolve_presentation_variant()`, `decision_engine.py`)

**`appointment_mode`**: `"exploratory"` (padrão — sessão sem compromisso de compra), `"commercial"` (apresenta serviços/preços e busca compromisso antes de agendar — só com efeito para `template_key="hybrid_scheduler"`). A aba de UI onde este campo é editável (Camada 5 · Apresentação) fica oculta para agentes `direto`/`closer` (`isDirectMode` em `AiProfile.tsx`) — para esse grupo `appointment_mode` não é acessível nem relevante.

**Invariante `presentation_variant` × `agent_mode` (dupla camada):**
- **Frontend** (`saveConfig()`, `frontend-crm/src/services/api.ts`): para `agenda`/`consultivo`, deriva de `appointment_mode` (`commercial→sales`, `exploratory→scheduler`); para `direto`/`closer`, envia sempre `"sales"`, ignorando `appointment_mode`.
- **Backend** (`_upsert_ai_profile()`, `backend-core/app/api/ai_profiles.py`): força `presentation_variant="sales"` sempre que o `agent_mode` efetivo (do payload ou já persistido) é `direto`/`closer` — independe do que qualquer caller envie (frontend, admin, integração futura). Fonte de verdade real do invariante; o frontend só evita a viagem redundante.
- Perfis `direto`/`closer` salvos antes desta guarda existir (`presentation_variant` preso em `"scheduler"`) são corrigidos automaticamente no boot do backend-core por `ensure_presentation_variant_direto_backfill()` (`app/db.py`), que reseta o campo para `NULL` nesses casos.

**`hybrid_flow_style`**: `"offer_then_schedule"`, `"schedule_then_offer"`, `null`

**`identity_mode`**: `"human_agent"`, `"virtual_assistant"`, `"user_clone"`

**`handoff_policy`**: `"disable_bot"`, `"keep_active_notify"`, `"ignore"` — com `"ignore"` e
`handoff_custom_text` vazio, `handoff_policy.apply()` devolve `message_text=""` em qualquer
handoff (comportamento intencional, ver `backend-executors/app/services/handoff_policy.py`).
A UI (`DrawerHandoff` em `frontend-crm/src/components/agente/CamadaIdentidade.tsx`) bloqueia
o "Salvar" dessa combinação até o utilizador marcar um checkbox de ciência do risco.

**`availability_mode`**: `"24h"` (sem restrição), `"business_hours"` (Seg–Sex 09h–18h no `timezone` do perfil), `"custom"` (grade de dias/horas configurada na UI)

**`scheduling_offer_style`**: `"offer_alternatives"` (padrão — sempre propõe 2-3 horários, mesmo sem conflito real; tática comercial de escassez), `"confirm_exact"` (confirma directamente o horário pedido quando está livre, sem oferecer alternativas)

**`qualification_extraction_tolerance`**: `"flexivel"` (aceita respostas parafraseadas/informais, afrouxa enums fechados como `decision_role`), `"equilibrado"` (padrão — thresholds de confiança 0.4/0.6, comportamento histórico em produção), `"rigoroso"` (exige confirmação mais explícita)

### Campos do `offer_pack` (subobject)

| Campo | Descrição |
|---|---|
| `media_fallback` | Comportamento quando chega mídia inválida ou áudio com toggle OFF: `"ignorar"` (padrão), `"continuar"`, `"pausar"` |
| `media_fallback_msg` | Mensagem enviada ao lead quando `media_fallback = "continuar"` ou `"pausar"` |
| `multi_message_buffer_seconds` | Janela de absorção de mensagens consecutivas em segundos (0 = desligado) |
| `anchor_price` | Preço âncora injectado no pitch de apresentação — ex: `"R$997"` → bot usa "De R$997 por apenas R$X" |
| `guarantee_text` | Garantia injectada na mensagem de apresentação — ex: `"7 dias de garantia"` |

### Atualização parcial

`PUT /ai-profiles/me` aceita atualização parcial (`exclude_unset=True`). Só campos presentes no body são alterados.

### Persistência via `frontend-crm` — coluna de topo vs. `offer_pack`

`offer_pack` não é validado campo a campo pelo backend (é um `dict` livre) — qualquer
chave gravada lá dentro é aceita silenciosamente, mesmo que exista uma coluna de topo
com o mesmo significado. Isso já causou bug real: `getConfig()`/`saveConfig()` em
`frontend-crm/src/services/api.ts` liam/escreviam `followup_cadence`,
`followup_max_attempts`, `followup_first_offset`, `followup_allowed_hours`,
`nurture_vs_discard_rule`, `briefing_enabled`/`briefing_channel`/`briefing_lead_time`,
`operator_whatsapp`, `appointment_reminder_offsets` e `appointment_mode` dentro de
`offer_pack`, enquanto o
motor real (`followup_state.py`, `jobs_service.py`, `briefing_service.py`,
`decision_engine.py`) sempre leu das colunas de topo — o operador configurava pela UI
sem qualquer erro, mas o valor nunca chegava ao motor.

**Regra ao adicionar/expor um novo campo na UI de `/ai-profile`:** se o campo já existe
como coluna de topo do AI Profile (tabela acima), `getConfig()` deve ler de
`(profile as any)?.<campo>` e `saveConfig()` deve enviá-lo como chave de topo no payload
do `PUT` — nunca dentro do objecto `offer_pack`. `offer_pack` é só para os campos que
genuinamente não têm coluna própria (ver "Campos do `offer_pack`" acima).

`qualification_score_threshold` e `buying_signal_keywords` ainda têm este bug — ver
`docs/plans/pipeline-configurable-fields.md`, Etapa J.

---

### UI de `/ai-profile` — primitivas partilhadas e regras de campo

A página é `frontend-crm/src/pages/AiProfile.tsx` (casca: navegação, banner de
rascunho, cabeçalho e rodapé de cada painel) mais um componente por camada em
`frontend-crm/src/components/agente/` (`CamadaIdentidade`, `CamadaQualificacao`,
`CamadaPipeline`, `CamadaConhecimento`, `CamadaApresentacao`, `CamadaOferta`,
`CamadaFluxoVenda`, `CamadaFollowup`).

**A navegação entre painéis é por rota**, uma por painel. O painel ativo vem de
`useParams()` — não de estado — para que cada aba fique no histórico do browser
e o voltar percorra as abas visitadas em vez de sair da página. Os slugs estão
em `SLUG_BY_PANEL`/`PANEL_BY_SLUG`, no topo de `AiProfile.tsx`:

| Painel | Rota | Camada | Ícone |
|---|---|---|---|
| Resumo | `/ai-profile/resumo` | — | `LayoutGrid` |
| Identidade | `/ai-profile/identidade` | 1 | `Fingerprint` |
| Qualificação | `/ai-profile/qualificacao` | 2 | `Filter` |
| Pipeline | `/ai-profile/pipeline` | 3 | `Kanban` |
| Conhecimento | `/ai-profile/conhecimento` | 4 | `BookOpen` |
| Apresentação | `/ai-profile/apresentacao` | 5 | `Presentation` |
| Oferta | `/ai-profile/oferta` | 6 | `Tag` |
| Fluxo de venda | `/ai-profile/fluxo-de-venda` | 7 | `Route` |
| Follow-up | `/ai-profile/follow-up` | 8 | `CalendarClock` |
| Conexão | `/ai-profile/conexao` | — | `Smartphone` |

Três redirects, todos com `replace` para não empilharem histórico:

- `/ai-profile` sem secção → `/ai-profile/resumo` (em `App.tsx`). É o endereço
  que `backend-core/app/services/whatsapp_connections.py` manda por e-mail e o
  destino dos links internos genéricos — não pode deixar de funcionar.
- Slug desconhecido → Resumo.
- `apresentacao` ou `oferta` numa conta cujo `agent_mode` não tem essa camada
  → Resumo, **só depois de `loading` ser `false`**: o default local é
  `sdr_scheduler` e antes de a configuração chegar expulsaria uma conta de modo
  direto da sua própria camada ⑥.

Mudar de secção muda só o parâmetro da rota, logo o componente não desmonta e o
rascunho por publicar (`config` vs. `savedConfig`) sobrevive à troca de aba.

Os itens do subnav são `<Link>` com `aria-current="page"` no ativo e as classes
`o-subnav-item`/`o-focusable`: alcançáveis por `Tab`, com o mesmo anel de foco
dos cards, e abríveis em separador novo.

**Nome, ícone e número de cada secção vêm de um só sítio**, o `LAYER_META` de
`frontend-crm/src/components/agente/layerMeta.tsx`, que também exporta o tipo
`PanelId`. O mesmo mapa serve a barra de navegação **e** os cabeçalhos de camada
do Resumo, para que um glifo signifique sempre a mesma camada — um ícone que
aparece em dois sítios com significados diferentes deixa de ser atalho e passa a
decoração. Uma camada nova entra aí, não no `navItems`.

`LayerIcon` desenha-o a 15px na barra (16px nos cabeçalhos, com `muted` para ir a
`--o-sub`), `aria-hidden` sempre, porque o rótulo ao lado já o nomeia. O traço vai
a 2 no item ativo e 1.75 no resto: o estado não depende só da cor.

**O número da camada não vive na navegação.** Aparece por extenso onde há espaço
para o ler — `layerEyebrow()` dá o `Camada N de 8` do cabeçalho do painel, e os
títulos do Resumo dizem `Camada N — <nome>`. Nunca voltar a pôr os glifos
`①`–`⑧` num rótulo: o IBM Plex Sans não traz U+2460–2467, o Windows cai para a
Segoe UI Symbol (outro peso, outra linha de base) e o algarismo dentro do anel
fica com ~6px.

A barra é um `overflow-x: auto` com a barra de deslocamento escondida, dividida
em três grupos por `.o-subnav-sep` (Resumo | as oito camadas | Conexão). O hook
`useScrollEdges` (`ui/useScrollEdges.ts`) põe `data-overflow` em `start`/`end`/
`both`/`none` e o CSS esbate só a ponta que tem mais — sem isso, os separadores
fora do ecrã não deixavam sinal nenhum. O hook devolve **uma função de
referência**, não um `RefObject`: a página mostra um estado de carregamento antes
da barra, e com `useRef` a medição corria uma vez com `current` a `null` e nunca
mais. Tem ainda um efeito sem lista de dependências, porque o `ResizeObserver` vê
a caixa mudar de tamanho mas não vê o conteúdo crescer dentro de uma caixa com a
mesma largura — que é o que acontece quando o `agent_mode` troca e a camada 5 ou
a 6 entra ou sai.

**Todas as peças visuais vêm de `frontend-crm/src/components/agente/ui/`:**
`EditCard`, `DrawerBase`, `ModalBase`, `OptCard`, `SliderField`, `ToggleRow`,
`TagField`, `SectionHeader`/`SectionTag`, `PanelChrome` (`DraftBanner`,
`PanelHeader`, `PanelFooter`), `useScrollEdges` e `preview.ts`. Uma camada nova,
ou um card novo numa camada existente, usa estas — nunca uma cópia local. Uma
variação entra por prop.

O `icon?` do `SectionHeader` é opcional e só se usa quando o glifo identifica o
mesmo grupo noutro sítio do ecrã — é o caso dos cabeçalhos de camada do Resumo,
que repetem o ícone da barra. Um ícone que só aparece ali é decoração.

**Que controlo usar em cada campo:**

| Tipo de dado | Controlo |
|---|---|
| Hora | `<input type="time">` |
| Número com intervalo | `SliderField` (com unidade) |
| Número livre | `<input type="number">` com `min`/`max` |
| URL | `<input type="url">` |
| Booleano | `ToggleRow` |
| 2–4 opções com explicação | `OptCard` |
| Lista de palavras | `TagField` |
| Lista fechada longa | `<select className="o-select">` |
| Texto de várias linhas | `<textarea className="o-textarea">` |

`o-input` é só para campos de uma linha: um `<select>` com `o-input` perde a
seta e o espaço à direita, e um `<textarea>` perde a altura mínima e o
redimensionamento.

**Tipografia e cor (`src/styles/orion.css`, escopo `.orion-shell`):**

O ecrã é uma grelha de auditoria: quem entra quer ler o que o agente está
configurado para fazer e o que falta preencher. Por isso **o valor do campo
domina e o rótulo recolhe** — nunca o contrário.

**Duas vozes, não três:**

| Papel | Face | Onde |
|---|---|---|
| Conteúdo | Literata (base do `.orion-shell`, e `.font-display` nos títulos) | título do painel, descrições, valores de campo, `o-field-hint`, texto escrito pelo utilizador |
| Controlo | IBM Plex Sans (`.font-data-orion`) | navegação, rótulos, selos, botões, contagens |

Regra curta: **o dado é sans, a explicação é serifada.** `.font-data-orion` traz
`font-variant-numeric: tabular-nums`, para as contagens alinharem.

`.font-display` é Literata com `letter-spacing: -0.01em` — o ajuste que uma
serifada pede em tamanho de título. Era Playfair Display, que os 17 sítios que
chamam a classe usam a 17–22px: tamanhos em que os traços finos de um Didone se
perdem sobre `#080810`. A Playfair continua a ser carregada no `index.html`
(só `wght@400`) porque `TiposAgentes.tsx` a fixa no código, a 22–40px, onde o
contraste alto dela funciona.

Escala, em variáveis de `.orion-shell` — **piso rígido de 12px, nada abaixo
disso em lado nenhum**, e o piso é só para selos, tags e contagens: um rótulo
que diz o que um campo é, ou um botão que diz o que faz, vive em `--o-fs-sm`.

O piso vale nas três páginas da área, sem excepção: `/ai-profile/*`,
`/agentes-info` (Tipos de Agentes) e `/debug-ai-profile`. As duas últimas
chegaram a ter 79 tamanhos escritos à mão abaixo dele, até 7,5px. Também não há
nenhuma fonte monoespaçada: a `JetBrains Mono` esteve declarada em 25 sítios sem
nunca ter sido carregada, pelo que a mono era a que o sistema operativo
escolhesse. Só existem as duas vozes da tabela acima.

Isto vale também para o botão **pequeno**: a `.o-btn-sm` aperta só o espaçamento e
não desce o tamanho de letra. Um botão pequeno continua a dizer o que faz, por
isso fica no `--o-fs-sm` — o piso não é para ele.

```
--o-fs-display  28px   título do painel      --o-fs-base  15px   corpo, valores
--o-fs-xl       18px   valor grande          --o-fs-sm    13px   linha secundária,
--o-fs-lg       16px   título de secção                          rótulo, botão
--o-fs-nav      14px   item da navegação     --o-fs-xs    12px   PISO: selos, tags,
                                                                 contagens
```

**A entrelinha é um token, por papel.** O `.orion-shell` declara
`line-height: var(--o-lh-body)`; sem isso herdava o `1.5` que o preflight do
Tailwind põe no `<html>` — o mesmo rácio para um título de display e para um
rótulo de 12px, que dava 39px de entrelinha a um título de 26px.

```
--o-lh-tight 1.2   títulos          --o-lh-body  1.6   corpo (a serifada pede
--o-lh-snug  1.4   rótulos                             mais do que uma sans)
                                    --o-lh-long  1.7   textarea, blocos longos
```

Os controlos de caixa de altura fixa (`.o-btn`, `.o-badge`, `.o-num-badge`,
`.o-chip`, `.o-status-pill`, `.o-kw-tag`, `.o-subnav-item`) declaram o seu
`line-height` — sem isso a entrelinha global cresce-lhes a caixa.

**A navegação não vive no piso.** É o texto mais lido da página: `--o-fs-nav`
(14px) e `--o-sub`, não `--o-fs-xs` e `--o-dim`. O item ativo fica a `--o-text`
com o sublinhado `--o-active` e o ícone de traço mais grosso — **sem mudança de
peso**: a barra tem `nowrap` e deslocamento horizontal, e um `500` alargava o
item o suficiente para empurrar os vizinhos a cada troca de separador.

Dois tokens de cinzento, com papéis que não se trocam:

- **`--o-dim`** — texto de terceiro nível (rótulos de card, dicas, contadores).
  Passa AA (≥4.5) contra `--o-bg`, `--o-s1` e `--o-s2` nos dois temas.
- **`--o-faint`** — **só glifos decorativos sem informação** (a seta do
  `.o-edit-card`, o `›` que separa o breadcrumb da topbar). Não passa contraste
  de texto: nenhum texto com significado o pode usar.

Ao mexer nas cores semânticas do **tema claro**, medir o texto do selo sobre o
**seu próprio fundo tingido** (`--o-*-dim` composto sobre o card), não só sobre
a superfície — e com o card em `--o-s2`, que é o estado de `:hover`. É aí que
`--o-warn` e `--o-hot` ficam mais apertados; os valores actuais são o mínimo que
passa AA nessa composição.

Sem maiúsculas forçadas nem entreletra larga em rótulos: a 12px, 2px de
entreletra é um sexto do corpo e as palavras deixam de se ler como palavras.
Uma excepção só — o código de emparelhamento do WhatsApp em `ConexaoNumero`,
esticado para se conseguir transcrever caractere a caractere. O logotipo "Orion
CRM" da topbar era a outra e deixou de ser: em caixa de frase lê-se mais depressa
e não perdeu nada por isso.

A regra ainda não está aplicada em `TiposAgentes.tsx` nem em `DebugAiProfile.tsx`,
que mantêm rótulos em maiúsculas com entreletra larga. Os tamanhos subiram ao
piso, por isso já não são 7,5px com 3px de entreletra, mas a caixa continua
forçada — é uma mudança de carácter visual por decidir, não um defeito pendente.

**Ícones são do `lucide-react`**, que já é dependência do `frontend-crm`. Nos
glifos de interface não entra texto a fazer de ícone: a seta do `EditCard` é
`ChevronRight`, o "Voltar" do `PanelFooter` e os botões da topbar levam
`ArrowLeft`/`ArrowUpDown`/`HelpCircle`, e o cancelar do
`CustomVariablesManager` é `X`. Um caractere tipográfico num botão vem de
uma fonte diferente da do rótulo ao lado, com outro peso e outra linha de base —
e, quando a fonte não o tem (foi o caso dos `①`–`⑧`), de uma fonte do sistema.
Nem emoji: quem os desenha é o sistema operativo, o mesmo glifo não se parece no
Windows, no Mac e no telemóvel, e nenhum token do Orion lhe toca — nem cor, nem
traço.

**Dois mapas de ícones, um por vocabulário**, ambos em
`frontend-crm/src/components/agente/`:

- `layerMeta.tsx` — `LAYER_META` + `LayerIcon`: um ícone por secção/camada, para a
  barra de navegação e o cabeçalho da camada no Resumo.
- `blockMeta.tsx` — `BLOCK_META` + `BlockIcon` e `MediaIcon`: um ícone por tipo de
  bloco da Camada 7 (`SalesFlowBlockTypeId`), para as grelhas de escolha de tipo,
  o cabeçalho do gatilho e as linhas de bloco de cada fase; o `MediaIcon` serve o
  `MediaPreviewChip` quando o ficheiro não é imagem. O `BlockIcon` veste por
  omissão a cor da categoria do bloco (`BLOCK_META[...].color`), a mesma da
  moldura, do selo e da linha vertical do grupo.

As etiquetas de `SALES_FLOW_BLOCK_CATEGORIES` (`types/agente.ts`, usadas só pela
Camada 7) não levam emoji: a aba já vem tingida pela cor da categoria, e um emoji
ao lado dos ícones destes mapas destoava.

Em ambos o ícone é `aria-hidden` — o rótulo ao lado já diz o nome, e um leitor de
ecrã a anunciar os dois leria tudo a dobrar. Um botão que seja só ícone leva
`aria-label`, senão fica sem nome acessível. Tamanhos: 15–16px, e 18px só no card
de escolha de tipo de bloco e no cabeçalho do gatilho.

As grelhas de cards usam `repeat(auto-fit, minmax(300px, 1fr))`: dá 3 colunas no
painel de 1128px, 2 a 700px e 1 em ecrã estreito. Abaixo de 300px de mínimo o
desktop ganha uma quarta coluna.

**Regras da página:**

- **Selo só quando diz algo.** O `status` do `EditCard` deriva do valor real do
  campo; `status` indefinido não desenha selo. Nunca passar `status="ok"` fixo —
  um selo que está sempre verde não informa e esconde o que falta preencher.
- **Escolher o tipo de agente é o primeiro passo do Resumo.** Com `template_key`
  vazio, o painel Resumo abre com `PrimeiroPassoTipoAgente` (`AiProfile.tsx`) por
  cima da secção da Camada 1 — a mesma caixa tingida do `SpyAgentCTA`, com o
  `SeletorTipoAgente` lá dentro. Escolher põe `template_key` + `agent_mode` no
  rascunho; quem publica é o `DraftBanner` da página, como em qualquer campo. O
  resto do Resumo fica visível por baixo: escondê-lo trocaria um indicador falso
  por um ecrã que tapa o que lá está.
- **O escolhedor dos três tipos é um componente só**, `SeletorTipoAgente`
  (`components/agente/SeletorTipoAgente.tsx`), usado pela Camada 1 e pelo primeiro
  passo do Resumo. Mostra os `AGENT_PRESETS` e devolve o par ao painel; não grava.
  Com `template_key` vazio, `getActivePreset` devolve `null` e **nenhum cartão fica
  marcado** — marcar um seria inventar uma escolha que ninguém fez.
- **O tipo de agente conta para «o que falta».** O grupo «Identidade» de
  `agentSetup()` (`lib/dashboardMetrics.ts`, que alimenta o cartão «Configuração do
  agente» do Dashboard) e o `layer1Complete` do Resumo exigem os dois o
  `template_key`. Sem isso diziam «Completa» a uma conta que não escolheu nada: o
  `agent_mode`, que ambos já verificavam, nunca está vazio.
- **Contagem derivada do tipo de agente distingue «zero» de «não aferível».**
  Tudo o que a página conta a partir de `KNOWLEDGE_CATEGORIES_BY_TEMPLATE` fica
  sem base quando `template_key` é `""` (ver o enum acima). O `KnowledgeSummary`
  de `AiProfile.tsx` guarda isso em `criticalTotal: number | null`, com `null`
  quando a consulta dá `undefined` — nunca `0`, porque `0 === 0` punha o selo
  `Configurado` sobre uma conta que não tinha configurado nada. Com `null`, o
  card das seções críticas diz «Escolha o tipo de agente», não leva selo e navega
  para a Camada 1, e o contador da navegação não aparece. A Camada 4
  (`CamadaConhecimento.tsx`) mostra, no mesmo caso, um `.o-alert-info` com ligação
  a `/ai-profile/identidade` — condicionado a `rawBaseCategories` e não a
  `guidedCategories`, para não aparecer quando é só um filtro sem resultados.
- **Uma explicação por campo.** O subtítulo do drawer diz o que o campo faz; o
  `o-field-hint` diz como preencher (formato/exemplo); o tooltip `FieldHelp` só
  fica quando acrescenta algo que não cabe nos outros dois.
- **Cabeçalho de secção só quando agrupa mais do que um card.**
- **Teclado.** `EditCard`, `OptCard` e os interruptores são `<button>` (o
  interruptor com `role="switch"` e `aria-checked` booleano), com foco visível
  dado por `.o-edit-card:focus-visible` e irmãs em `src/styles/orion.css`. Um
  card sem `onClick` continua a ser `<div>`, por não ter ação própria.
- **O controlo muda, o formato gravado não.** O horário de follow-up é editado
  por dois relógios mas continua a ser gravado como `"HH:MM-HH:MM"`; a cadência
  continua a ser a lista de minutos separada por vírgulas; as palavras-chave do
  gatilho continuam a ser a mesma string com vírgulas. Ver a regra de coluna de
  topo vs. `offer_pack` acima.

---

## Exportar / Importar / Zerar Treinamento do Agente

`AgentExportImportPanel.tsx` (`frontend-crm/src/components/agente/`), acessível pelo
botão "↕ Exportar / Importar" em `/ai-profile`, tem 3 abas:

- **Exportar** — gera um `.json` (`schema: "crm-agent-export"`, `version: "1.0"`) com a
  configuração do AI Profile (`{...config}`, exceto `operator_whatsapp`,
  `payment_webhook_secret` e `payment_webhook_url`) e, opcionalmente, o treinamento
  (itens de `playground_training_items` via `GET /api/playground/training/export`).
- **Importar** — lê um `.json` exportado por este mesmo modal, valida `schema`/
  `version`/campos obrigatórios (`agent_mode`, `name`) client-side, aplica a
  configuração via `PUT /ai-profiles/me` (preservando os campos sensíveis da conta
  atual). Se o arquivo inclui treinamento, o usuário escolhe **Substituir** (padrão —
  remove o treinamento atual e aplica o do arquivo, via `POST /api/playground/training/import`,
  que faz `DELETE` + `INSERT`) ou **Manter treinamento atual** (a importação de
  treinamento é pulada por completo — só a configuração do agente é aplicada).
- **Zerar treinamento** — `DELETE /api/playground/training` apaga todos os itens de
  `playground_training_items` do usuário sem tocar no AI Profile. Usado para
  recomeçar o aprendizado do zero ao reconfigurar um agente. Exige confirmação
  explícita (checkbox de ciência) na UI, por ser irreversível.

**Arquivos:** `backend-crm/routes/playground.py` (`playground_export_training`,
`playground_import_training`, `playground_reset_training`),
`frontend-crm/src/components/agente/AgentExportImportPanel.tsx`,
`frontend-crm/src/services/api.ts` (`api.playground.exportTraining`/`importTraining`/`resetTraining`).

---

## Lembretes de Appointment

Quando um appointment é criado, `_schedule_reminder_jobs()` em `appointments.py` cria jobs `whatsapp.appointment.reminder` agendados para cada offset configurado.

- Se `appointment_reminder_offsets` estiver preenchido no AI Profile, usa esses valores
- Caso contrário, usa defaults por `template_key` (Agent 1: `-1440` e `-60` minutos = 24h e 1h antes)
- Jobs com `send_at <= now` são silenciosamente ignorados (appointment já passou)

---

## Dossiê Pré-Reunião (Briefing)

Quando `briefing_enabled ≠ false`, `_schedule_briefing_job()` em `appointments.py` cria um job `whatsapp.appointment.briefing` agendado para `appointment_start_at - briefing_lead_time` minutos.

O job é processado por `briefing_service.py`, que monta e envia para `operator_whatsapp` um dossiê com:
- Dados do lead (nome, empresa, canal, origem)
- Scores de qualificação BANT (poder de decisão, urgência, orçamento, prazo) em formato visual `█░░`
- Últimas 10 mensagens da conversa
- Detalhes do appointment (título, horário)

**Arquivos:** `backend-crm/services/briefing_service.py`, `backend-crm/routes/appointments.py`

---

## Sinais de Compra

Quando `buying_signal_keywords` está configurado no AI Profile, o decision engine verifica cada mensagem inbound contra a lista (substring case-insensitive via `_detect_buying_signals()`).

Ao detectar uma keyword:
- `crm_client.create_buying_signal_notification(lead_id)` notifica o CRM
- `decision_trace.buying_signal_detected = True` para observabilidade

**Arquivo:** `backend-executors/app/services/decision_engine.py`

---

## Webhook de Pagamento

Configura a recepção de eventos de pagamento confirmado de gateways externos.

**URL gerada** (property `payment_webhook_url` em `ai_profile.py`):
```
{CRM_PUBLIC_BASE_URL}/webhooks/payment/{payment_gateway}?token={payment_webhook_secret}
```

**Ao receber evento confirmado** (`POST /webhooks/payment/{gateway}` em `webhooks.py`):
1. Autentica via `payment_webhook_secret` (header `X-Webhook-Secret` ou query `?token=`)
2. Identifica o lead por email ou telefone
3. Move lead para `"client-list"`
4. Para cart recovery activo
5. Enfileira mensagem de boas-vindas

**Arquivo:** `backend-crm/routes/webhooks.py`

---

## Contexto Inbound/Outbound no LLM

O orchestrator calcula `lead_origin` a partir do campo `lead.origin`:
- `origin = 'outbound'` → `lead_origin = 'outbound'`
- Qualquer outro valor (`''`, `'Manual'`, `'whatsapp_inbound'`, etc.) → `lead_origin = 'inbound'`

O decision engine selecciona o opener correspondente do AI Profile:
- `lead_origin=outbound` → usa `origin_outbound_opener`
- `lead_origin=inbound` → usa `origin_inbound_opener`

O opener é injectado no início do prompt de cada Filha para calibrar o tom de abertura (ex.: "Este lead foi prospectado — aborda de forma mais consultiva").

**Arquivos:** `backend-crm/services/ai_orchestrator/orchestrator.py`, `backend-executors/app/services/decision_engine.py`

### Ciclo de vida do campo `origin`

| Origem | Valor inicial | Quando muda para `'outbound'` |
|---|---|---|
| Criado manualmente | `''` ou `'Manual'` | Ao confirmar prospecção (ver abaixo) |
| Criado via Google Maps | `'Manual'` | Ao confirmar prospecção |
| Inbound WhatsApp | `'whatsapp_inbound'` | Nunca — não é sobrescrito |
| Já marcado outbound | `'outbound'` | Idempotente — permanece |

**Fontes automáticas de `origin='outbound'`:**
- Job `whatsapp.send.local` completa com `status=completed` → `jobs_service.py` faz UPDATE `origin='outbound'` no lead (só se `origin` for neutro — não sobrescreve `'whatsapp_inbound'`)
- Mensagens enviadas pelo agente local são persistidas com `model='outbound'` na tabela `messages`. O orchestrator verifica `outbound_present = any(m.model == 'outbound' for m in history)` para detectar contacto prévio de saída — o valor correcto é obrigatório para que o fluxo funcione

**Fontes manuais de `origin='outbound'`:**
- `PATCH /api/leads/{id}` com `{ "origin": "outbound", "prospection_context": "texto" }` → actualiza `leads.origin` e insere registo em `prospection_logs` (`action='manual_outbound'`, `notes=texto`)
- Drag Kanban `to-prospect → qualification` quando `origin` neutro → `ProspectConfirmModal` abre; clicar "Sim" invoca o PATCH acima; clicar "Não" move sem alterar `origin`

---

## Toggle de Bot por Lead

O flag `bot_disabled` na tabela `leads` (backend-crm) permite desactivar o agente para um lead individual sem afectar os outros.

| Campo | Tipo | Descrição |
|---|---|---|
| `bot_disabled` | `INTEGER` (0/1) | `1` = agente desactivado para este lead |
| `bot_disabled_reason` | `TEXT NULL` | Motivo: `"manual_disable"`, `"category_closing"`, `"category_disqualified"`, `"category_prospect_refused"`, `"media_fallback"`, `"meeting_scheduled"`, `"category_checkin_closed"`, `"global_pause"`, `"handoff_requested"`, `"opt_out"` |

**Fontes de desactivação:**
- **Manual:** utilizador clica "Desativar bot" na faixa do bot, no topo do `LeadCardDialog` ("Bot ativo para este lead"); confirma no diálogo marcando a caixa "Estou ciente…"
- **Automático (closing):** `lead_category_policy.py` desactiva o bot ao entrar em `closing` (apenas para `agent_mode=agenda`)
- **Automático (arquivado — desqualificado ou prospecção recusada):** `apply_disqualified_bot_disable_side_effect()` e `apply_prospect_refused_bot_disable_side_effect()` (`lead_category_policy.py`) desactivam o bot ao entrar em `disqualified`/`prospect-refused` respectivamente — qualquer `agent_mode`, sem condição adicional. Ambas partilham o helper interno `_disable_bot_for_category_entry()`. Chamadas nos 3 pontos que alteram `category`: `routes/leads.py` (drag-and-drop no Kanban), `jobs_service.py` (movimentação automática via IA/keyword) e `appointment_outcomes.py` (`move_lead_to` no outcome pós-reunião). Reativação continua manual
- **Automático (media_fallback):** quando `media_fallback="pausar"` e chega mensagem de mídia inválida
- **Automático (reunião confirmada):** `meeting_scheduler.handle_meeting_scheduled()` desactiva o bot ao confirmar uma reunião (`agent_mode=agenda`) — ver "Gestão pós-confirmação" abaixo
- **Automático (fechamento de check-in):** `_maybe_redisable_bot_after_checkin_close()` desactiva o bot de novo (`bot_disabled_reason="category_checkin_closed"`) quando o check-in automático de cliente inativo (`followup_variant=client_checkin`) termina sem conversa activa — só se o lead ainda estiver em `client-list`. Ver [`followup.md`](followup.md)
- **Pausa geral (bulk):** botão único no header do Kanban desactiva todos os leads activos do usuário de uma vez (`bot_disabled_reason="global_pause"`), com um kill switch adicional no gate de inbound que bloqueia até leads novos criados durante a pausa. Ver [`bot-global-pause.md`](bot-global-pause.md)

**Reactivação:** botão "Reativar bot" na faixa amarela "Bot pausado para este lead", no topo do `LeadCardDialog`, que mostra o motivo traduzido (ex.: `meeting_scheduled` → "Reunião agendada", `category_closing` → "Lead em Fechamento: você assume a conversa") e, havendo reunião futura, a data dela. Quando `bot_disabled_reason="manual_disable"`, exibe modal de aviso adicional; para um número com opt-out em vigor exibe o alerta de opt-out (ver "Opt-out: nada automático sai") e a faixa aparece mesmo com o bot ligado ("Envios automáticos bloqueados"). Para `bot_disabled_reason="meeting_scheduled"`, a reactivação também acontece automaticamente quando o lead cancela a reunião pela IA (ver abaixo). Para clientes em `client-list` (repouso normal: bot desligado), o check-in automático reactiva o bot sozinho ao iniciar (`start_client_checkin_followup()`) e desactiva de novo ao fechar — ver [`followup.md`](followup.md).

**Verificação no guardrail:** `inbound_handler.py` verifica `lead.bot_disabled` antes de qualquer processamento. Para a maioria dos motivos, `bot_disabled=1` resulta em `{"status": "ignored"/"skipped", "reason": "bot_disabled"}` sem criar job. O motivo `"meeting_scheduled"` é tratado de forma condicional — ver abaixo.

### Gestão pós-confirmação (`bot_disabled_reason="meeting_scheduled"`)

Depois que uma reunião é confirmada, o comportamento do bot para esse lead depende do campo `meeting_management_enabled` do AI Profile:

| `meeting_management_enabled` | Comportamento |
|---|---|
| `True` (padrão) | O gate de `inbound_handler.py` deixa passar mensagens desse lead (cria job normalmente). `decision_engine.decide()` (backend-executors), em vez de cair no `BOT_DISABLED_DECISION` padrão, chama `_decide_post_meeting_management()` — um caminho dedicado e mínimo que decide apenas entre cancelar, reagendar, ou responder de forma mínima sem reabrir venda. Ver [`llm-architecture.md`](llm-architecture.md). |
| `False` | Mesmo comportamento de qualquer outro `bot_disabled_reason`: o gate bloqueia a criação de job, o bot fica mudo, e só volta a responder se o operador reactivar manualmente. |

A acção real de cancelar/reagendar o appointment (`meeting_scheduler.handle_meeting_cancel_or_reschedule()`) está documentada em [`agenda.md`](agenda.md).

**Pontos onde o toggle é lido** (mesmo valor, três gates independentes — todos tratam ausência do campo como `True`):
- `backend-crm/services/whatsapp_inbound/inbound_handler.py` — gate de criação de job (fluxo real)
- `backend-crm/routes/executor.py` — propagação de `bot_disabled_reason` no `ContextBundle.metadata` (fluxo real)
- `backend-crm/services/ai_orchestrator/orchestrator.py::enrich_context_bundle` — mesma propagação para o Playground (ver [`playground-parity.md`](playground-parity.md))

---

## Fluxo end-to-end do agente local

1. Usuário seleciona leads → `POST /api/prospeccao/whatsapp/enqueue`
2. Backend cria jobs `whatsapp.send.local` na tabela `jobs`
3. Agente Local faz `GET /api/agents/next-job` → recebe job
4. Executa automação via Selenium/Chrome local
5. Reporta resultado em `POST /api/agents/report`
6. Backend atualiza status do job e move lead quando apropriado

## Fluxo end-to-end via `backend-executors` (ex.: email cold outreach)

1. Usuário seleciona leads com email → `POST /api/prospeccao/email/enqueue`
2. Backend cria jobs `email.send.cold` na tabela `jobs`
3. `email_worker` (`backend-executors/app/workers/email_worker.py`) faz
   `GET /api/internal/jobs/next` → recebe job → `POST /api/internal/jobs/{id}/claim`
4. Envia via SMTP com a credencial do utilizador (`GET /users/{id}/smtp-credentials`, backend-core)
5. Reporta resultado em `POST /api/internal/jobs/{id}/complete` (sucesso) ou `/fail` (erro)
6. `complete_job_internal`/`fail_job_internal` grava `action="sent"`/`"failed"` em
   `prospection_logs` (via `handle_email_report`, `channel="email"`) — `/fail` só grava quando a
   falha é definitiva (esgotou `JOB_MAX_ATTEMPTS`), não em cada tentativa intermédia
7. Histórico consultável via `GET /api/prospeccao/history` (`channel`/`email` no payload) e o
   resumo agregado via `GET /api/prospeccao/history/summary` (`sent`/`failed`/`queued`) — ver
   [`agent-local-app.md`](agent-local-app.md#histórico)

---

## Arquivos críticos

| Arquivo | Responsabilidade |
|---|---|
| `backend-crm/routes/agents.py` | Endpoints de ciclo de vida do agente local |
| `backend-crm/routes/executor.py` | Endpoints internos (`X-Service-Token`) de complete/fail de jobs consumidos por `backend-executors` |
| `backend-crm/services/jobs_service.py` | Fila de jobs (create, claim, complete, fail, backoff); `handle_email_report`/`_handle_whatsapp_report` (side-effects em `prospection_logs`) |
| `backend-crm/services/prospection_history.py` | Histórico de prospecção e resumo sent/failed/queued, lidos de `prospection_logs` + `jobs` |
| `backend-crm/routes/prospeccao.py` | Enqueue de jobs de prospecção; `GET /history` (histórico unificado WhatsApp/email); `GET /history/summary` (resumo agregado) |
| `backend-core/app/models/ai_profile.py` | Model ORM do AI Profile |
| `backend-core/app/api/ai_profiles.py` | Endpoints CRUD do AI Profile |
| `backend-crm/services/agent_type.py` | Mapeamento template_key → agent_type |
