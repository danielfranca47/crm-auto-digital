# Mapa do Sistema — Arquitectura Geral

Visão global de todos os componentes, seus arquivos responsáveis e como se interligam.
Leia este arquivo antes de trabalhar em qualquer área desconhecida do sistema,
ou quando precisar perceber onde uma mudança vai ter impacto.

Para saber qual **doc de arquitectura** ler por área específica, ver [`_overview.md`](_overview.md).

---

## Serviços e portas

```
backend-core        :8001  ← fonte de verdade de auth, users, AI Profile, WhatsApp connections
backend-crm         :8000  ← lógica de CRM, leads, pipeline de IA, webhooks, jobs
backend-executors   :8002  ← worker assíncrono: consome jobs, chama LLM, envia WhatsApp
frontend-crm        :5173  ← SPA principal do CRM (React + Vite)
frontend-admin      :5174  ← painel SaaS admin isolado (React + Vite)
website             :5175  ← site de marketing multi-idioma (React + Vite)
agent-local         local  ← agente Python local de prospecção/scraping
```

---

## backend-core

**Banco:** `backend-core/core.db` (SQLite via SQLAlchemy ORM)
**Responsabilidade:** autenticação, planos, AI Profile, conexões WhatsApp

### Arquivos críticos

| Arquivo | Responsabilidade |
|---|---|
| `app/main.py` | Startup, inclusão de routers, seed inicial |
| `app/db.py` | `ensure_column()`, migrations, `seed_initial_data()` |
| `app/models/user.py` | Model ORM User |
| `app/models/ai_profile.py` | Model ORM AI Profile (inclui `sales_flow`, `audio_transcription_enabled`) |
| `app/models/whatsapp_connection.py` | Model ORM WhatsApp connection/instance |
| `app/api/auth.py` | Login, JWT, `/users/me`, forgot/reset/change-password, login sem senha via OTP (`auth_otps`) com lockout anti-força-bruta e rate-limit anti-spam de envio (`auth_otp_lockouts`) |
| `app/models/password_reset_token.py` | Tokens de reset de senha (TTL 2h) |
| `app/services/email_service.py` | Envio SMTP via Resend; templates welcome + reset |
| `app/api/ai_profiles.py` | CRUD `/ai-profiles/me` |
| `app/api/whatsapp_connections.py` | CRUD do registo de conexão (`/whatsapp-connections/me`), `/resolve-token`, `/resolve-by-user` |
| `app/api/whatsapp_instances.py` | Proxy service-to-service para a UazAPI: `/whatsapp-instances/init`, `/connect`, `/status` — ver [`whatsapp-connection.md`](whatsapp-connection.md) |
| `app/services/uazapi_admin.py` | Cliente admin da UazAPI (`connect_instance`, `extract_connection_meta` — QR/pair_code/status; `list_instances`, `is_instance_limit_error`) |
| `app/services/uazapi_capacity.py` | Reconciliação UazAPI ↔ `whatsapp_connections`: reclaim de vaga quando o teto de instâncias é atingido e limpeza de órfãs — ver [`whatsapp-connection.md`](whatsapp-connection.md#capacidade-de-instâncias-na-uazapi) |
| `app/jobs/uazapi_cleanup_jobs.py` | Job diário (03:00 UTC) de limpeza de instâncias órfãs na UazAPI |
| `app/api/cron.py` | Triggers manuais dos jobs agendados (`/admin/cron/*`, `require_admin`) |
| `app/api/whatsapp_send.py` | Endpoint `/whatsapp/send` (despacha para UazAPI) |
| `app/api/plans.py` | Planos e assinaturas |
| `app/api/admin.py` | Endpoints admin (`/admin/*`) |
| `app/providers/uazapi_client.py` | Cliente HTTP da UazAPI (`send_text`, `send_media`, `qr_code`) |

### Integrações externas

- **UazAPI** — broker WhatsApp Web; endpoints `/send/text`, `/send/media`, `/message/download`, `/qr`
- **Resend** — SMTP relay para email transacional; domínio verificado `danielfranca.pt`; `SMTP_USER=resend`, `SMTP_PASS=<api_key>`
- **Efí Bank** — gateway de pagamento (cobrança da assinatura SaaS); ver [`billing-efi.md`](billing-efi.md)

---

## backend-crm

**Banco:** `backend-crm/database/crm.db` (SQLite raw via `sqlite3`, sem ORM)
**Responsabilidade:** toda a lógica de CRM, pipeline de IA, inbound WhatsApp, jobs

### Arquivos críticos — Rotas

| Arquivo | Rota(s) | Responsabilidade |
|---|---|---|
| `routes/webhooks.py` | `POST /webhooks/whatsapp/uazapi` | Recebe eventos UazAPI; normaliza messageType; filtra grupos |
| `routes/leads.py` | `/api/leads/*` | CRUD de leads, movimentação Kanban, qualification-fields |
| `routes/executor.py` | `/internal/jobs/*`, `/api/internal/appointments/*` | Endpoint de conclusão de jobs; `_dispatch_system_actions()`; rotas de appointment por service-token para o backend-executors |
| `routes/playground.py` | `/api/playground/*` | Simulação de conversa; upload de áudio |
| `routes/agents.py` | `/api/agents/*` | Ciclo de vida dos agentes locais |
| `routes/appointments.py` | `/api/appointments/*` | Agenda e compromissos |
| `routes/knowledge.py` | `/api/knowledge/*` | Base de conhecimento; upload de mídia para Fluxo de Venda |
| `routes/usage.py` | `/api/usage/*` | Consumo do plano |
| `routes/whatsapp_connect.py` | `/api/whatsapp/*` | Conexão via QR code ou código de pareamento (proxy para backend-core) — ver [`whatsapp-connection.md`](whatsapp-connection.md) |
| `routes/bot_pause.py` | `/api/bot-pause/*` | Pausa geral do bot por usuário (status/pause/resume) — ver [`bot-global-pause.md`](bot-global-pause.md) |

### Arquivos críticos — Serviços

| Arquivo | Responsabilidade |
|---|---|
| `services/whatsapp_inbound/inbound_handler.py` | Orquestra inbound: normalização de tipo, áudio, media_fallback, buffer, enfileiramento |
| `services/whatsapp_inbound/guardrail.py` | Decide se o sistema processa a mensagem (bot_disabled, categoria, etc.) |
| `services/ai_orchestrator/orchestrator.py` | Monta e enriquece `ContextBundle`; `enrich_context_bundle()` |
| `services/ai_playbooks/__init__.py` | Playbooks por template_key; perguntas de qualificação hardcoded |
| `services/audio_transcription.py` | Transcrição via OpenAI Whisper (`transcribe_audio_from_url`, `transcribe_audio_from_path`) |
| `services/qualification_state.py` | Extrai e persiste campos de qualificação do lead |
| `services/qualification_guardrails.py` | Bloqueia avanço se qualificação incompleta (obrigatórios = `qualification_required_fields` do AI Profile; vazio = nenhum) |
| `services/followup_state.py` | Máquina de estado de follow-up; agenda próximo envio |
| `services/followup_reconciler.py` | Reconcilia follow-ups pendentes; circuit breaker (24h cooldown) |
| `services/lead_category_policy.py` | Side-effects de mudança de categoria (ex.: closing → desactiva bot); expõe `BOT_STRUCTURALLY_INACTIVE_CATEGORIES` |
| `services/bot_global_pause.py` | Pausa/retomada em massa do bot por usuário — ver [`bot-global-pause.md`](bot-global-pause.md) |
| `services/jobs_service.py` | Fila de jobs: create, claim (lease), complete, fail, backoff; agenda/cancela jobs de lembrete/briefing de appointment |
| `services/briefing_service.py` | Agenda o job de dossiê pré-reunião (`schedule_briefing_job_for_appointment`), resolve `briefing_enabled`/`briefing_lead_time` do AI Profile |
| `services/agent_type.py` | Resolve tipo de agente (`agent_1`, `agent_3`) do lead |
| `core_client.py` | Chamadas server-to-server ao backend-core: AI Profile, token WhatsApp, envio directo |
| `database.py` | `get_connection()`, `ensure_column()`, `init_db()` — schema SQLite |
| `security_core.py` | `require_crm_access()` — valida JWT via backend-core |

### Tipos de job (tabela `jobs`)

| Tipo | Processado por | Descrição |
|---|---|---|
| `whatsapp.inbound.n8n` | backend-executors | Job de mensagem inbound — LLM decide e envia resposta |
| `whatsapp.send.local` | agent-local | Envio via agente local (Selenium) |
| `whatsapp.followup.tick` | backend-executors | Tick de follow-up agendado |
| `maps.search.local` | agent-local | Busca Google Maps |
| `maps.enrich.local` | agent-local | Enriquecimento de lead via Maps |
| `email.send.cold` | backend-executors (`email_worker`) | Cold outreach por email via SMTP do utilizador — sem LLM, assunto/corpo já definidos no enqueue. Ver [`auth-email.md`](auth-email.md#conta-smtp-do-utilizador-cold-outreach-por-email) |

---

## backend-executors

**Responsabilidade:** worker assíncrono que consome jobs `whatsapp.inbound.n8n`,
chama o LLM (Mãe + Filha) e envia a resposta ao WhatsApp. Também roda o worker separado
`email_worker` (processo independente, mesmo Procfile) para jobs `email.send.cold` — envio
directo via SMTP do próprio utilizador, sem LLM nem decision engine.

### Arquivos críticos

| Arquivo | Responsabilidade |
|---|---|
| `app/workers/whatsapp_worker.py` | Loop de polling; consome jobs; chama runner |
| `app/runners/whatsapp.py` | Executa um job: contexto → decide → envia; `_send_sales_flow_action()` |
| `app/workers/email_worker.py` | Loop de polling separado (mirror do whatsapp_worker) para `email.send.cold` |
| `app/runners/email.py` | Executa um job de email: claim → busca credencial SMTP no core → `smtplib` → complete/fail |
| `app/services/decision_engine.py` | Motor de decisão: `decide()`, `_build_mother_prompt()`, `_evaluate_sales_flow_phases()`, todas as LLMs Filhas |
| `app/services/orchestrator_models.py` | Schemas Pydantic: `MotherDecision`, `ChildResult`, `DecisionOutput` |
| `app/services/llm_service.py` | Chamada HTTP ao LLM (Claude/OpenAI format) |
| `app/services/fast_path.py` | Decisões sem LLM (handoff imediato, bot desabilitado) |
| `app/services/handoff_policy.py` | Política de handoff humano |
| `app/services/meeting_scheduler.py` | Agendamento, cancelamento e reagendamento de reuniões pós-decisão |
| `app/clients/core_client.py` | Chamadas ao backend-core: contexto de execução, envio de mensagem, fallback de instância |
| `app/clients/crm_client.py` | Chamadas ao backend-crm: completar/falhar job, reportar resultado |
| `app/contracts/qualification_contract.py` | Extracção de campos de qualificação por regex/heurística |
| `app/schemas/decision.py` | Schema `DecisionOutput` (campos de saída do executor) |

### Fluxo de execução

```
whatsapp_worker (polling)
  → GET /internal/jobs/next (backend-crm)
  → GET /whatsapp/execution-context?job_id=N (backend-crm)
      ← ContextBundle (ai_profile, lead, history, qualification_state, ...)
  → decision_engine.decide(context)
      → LLM Mãe → MotherDecision (route_to, detected_intents, ...)
      → _evaluate_sales_flow_phases() → system_actions, prompt_injections
      → LLM Filha(route_to) → ChildResult (message_text, ...)
      → compose_decision_output() → DecisionOutput
  → send_whatsapp_message() via backend-core → UazAPI
  → POST /internal/jobs/{id}/complete (backend-crm) com result_payload
```

---

## frontend-crm

**Stack:** React 18 + TypeScript + Vite + TailwindCSS + shadcn/ui + Radix UI
**Porta dev:** 5173

### Arquivos críticos

| Arquivo | Responsabilidade |
|---|---|
| `src/pages/Index.tsx` | KanbanBoard principal (pipeline de leads) |
| `src/pages/Agenda.tsx` | Página de agenda — orquestra as 3 vistas (mensal/semanal/diária) |
| `src/components/WeekView.tsx` | Vista semanal — CSS grid 7 colunas × 28 slots de 30min |
| `src/components/DayView.tsx` | Vista diária — CSS grid 1 coluna × 28 slots de 30min |
| `src/components/ScheduleAppointmentDialog.tsx` | Dialog criar/editar compromisso (slot-click e modo edição) |
| `src/hooks/useAppointments.ts` | Hooks React Query para CRUD de appointments |
| `src/pages/Dashboard.tsx` | Estado do agente, avisos, agenda de hoje e leads por etapa — ver [`dashboard.md`](dashboard.md) |
| `src/pages/AiProfile.tsx` | Configuração completa do agente — uma rota por camada (`/ai-profile/:secao`) |
| `src/pages/Playground.tsx` | Simulação de conversa; coordena upload de áudio + chat |
| `src/pages/AssistenteIA.tsx` | Chat com IA assistente |
| `src/pages/Prospeccao.tsx` | Prospecção de leads |
| `src/contexts/LeadsContext.tsx` | Estado global do Kanban; `moveLead` com revert optimista; polling de `reloadAllLeads()` a cada 30s em rotas privadas, com sessão e plano activo (reflete mudanças de categoria feitas pelo bot em segundo plano) |
| `src/services/api.ts` | Cliente HTTP centralizado para backend-crm e backend-core |
| `src/components/KanbanBoard.tsx` | Pipeline visual de leads; intercepta drag `to-prospect → qualification` para abrir `ProspectConfirmModal` |
| `src/components/ProspectConfirmModal.tsx` | Modal de confirmação de prospecção (2 passos: sim/não → contexto); invoca PATCH com `prospection_context` |
| `src/components/LeadCardDialog.tsx` | Modal completo do lead (qualificação, bot toggle, etc.) |
| `src/components/CrmHeader.tsx` | Header do Kanban: busca, botão de pausa geral do bot, tema, novo lead — ver [`bot-global-pause.md`](bot-global-pause.md) |
| `src/components/BotPauseResumeDialog.tsx` | Popup de retomada da pausa geral (2 modos) |
| `src/components/agente/CamadaFluxoVenda.tsx` | Builder visual da Camada 7 (blocos, triggers, RuleBuilderModal) |
| `src/components/agente/CamadaPipeline.tsx` | Configuração de pipeline: buffer, delays, agent_mode |
| `src/components/playground/PlaygroundChat.tsx` | Input do playground: texto, áudio, modo lote |
| `src/components/playground/MessageBubble.tsx` | Bolha de mensagem (texto, áudio com player, auto_items) |
| `src/types/agente.ts` | Tipos: `SalesFlowBlock`, `SalesFlowPhaseId`, `AiProfile`, etc. |
| `src/utils/leadDisplayName.ts` | Nome de exibição do lead (`contactName` prioritário); ver [`leads-schema.md`](leads-schema.md) |

---

## frontend-admin

**Porta dev:** 5174
**Responsabilidade:** painel SaaS admin isolado — gestão de utilizadores, planos, instâncias,
agentes e pedidos de correção

### Arquivos críticos

| Arquivo | Responsabilidade |
|---|---|
| `src/App.tsx` | As 9 rotas do painel; `AdminLayout` define a ordem da sidebar |
| `src/pages/AdminLogin.tsx` | Login admin independente (`/login`, fora do layout) |
| `src/pages/AdminDashboard.tsx` | `/` — KPIs globais e instâncias offline |
| `src/pages/AdminInstances.tsx` | `/instancias` — listar, reconectar e apagar instâncias |
| `src/pages/AdminUsers.tsx` | `/usuarios` — utilizadores, plano, reembolso e extensões de pesquisa |
| `src/pages/AdminPlans.tsx` | `/planos` — limites por plano, comerciais vs legados (só leitura) |
| `src/pages/AdminAgents.tsx` | `/agentes` — agentes, playbooks e diff de AI Profile por utilizador |
| `src/pages/AdminPedidos.tsx` | `/pedidos` — pedidos de correção: estado e prompt do pedido |
| `src/pages/AdminGrowth.tsx`, `AdminFinancial.tsx`, `AdminSettings.tsx` | `/crescimento`, `/financeiro`, `/configuracoes` — placeholders "em breve" (8 linhas cada), só a entrada na sidebar existe — ver `docs/plans/admin-paginas-vazias.md` |
| `src/lib/admin-token.ts` | persist/read/clear/validate JWT admin |
| `src/services/api.ts` | Cliente admin-only (core + crm) sem LeadsContext |
| `src/components/AdminGuard.tsx` | Guard de autenticação via `<Navigate>` |

---

## website

**Stack:** React + TypeScript + Vite + i18next
**Idiomas:** `en`, `pt`, `es` (prefixo de rota)
Site de marketing; deploy independente.
Regras de contraste de cor (WCAG AA): ver [`website-acessibilidade.md`](website-acessibilidade.md).

---

## agent-local

**Stack:** Python standalone (CustomTkinter) com `.venv` próprio
**Responsabilidade:** app desktop de geração/prospecção de leads — auth
passwordless, pesquisa Google Maps, envio WhatsApp via Selenium (individual e
em lote), Kanban de prospecção (remoto para assinante, local para gratuito),
painel Assistente IA, geração de copy (remota via backend-crm ou local via
OpenAI própria). Ver [`agent-local-app.md`](agent-local-app.md).
**Config:** `~/.agent-local/session.json` (sessão, chaves, leads locais), `.env` (`BACKEND_URL`)

Distinto do worker "Agente Local" clássico (`agents.md`) que consome jobs
`whatsapp.send.local`/`maps.*.local` via `GET /api/agents/next-job` — a
automação do Kanban (Fase 10) enfileira jobs desse mesmo tipo, mas quem os
processa é esse worker separado, não a instância do app desktop em si.

---

## Fluxo de dados principal (inbound WhatsApp)

```
Lead envia mensagem no WhatsApp
  │
  ▼
UazAPI → POST /webhooks/whatsapp/uazapi (backend-crm)
  → routes/webhooks.py: normaliza messageType, filtra grupo
  → inbound_handler.py: bot_disabled? audio? media_fallback? buffer?
  → guardrail.py: deve processar?
  → orchestrator.py: monta ContextBundle
  → jobs_service.py: cria job whatsapp.inbound.n8n (scheduled_at = now + buffer, ou abertura da janela)
                                │
  ┌─────────────────────────────┘
  │
  ▼
backend-executors (worker polling)
  → decision_engine.decide(context)
      → LLM Mãe (routing + detected_intents)
      → _evaluate_sales_flow_phases() (triggers, system_actions)
      → LLM Filha(route_to) (message_text, category suggestion)
  → send via backend-core → UazAPI → WhatsApp
  → POST /internal/jobs/{id}/complete → executor.py persiste
      → apply_suggested_category() → move lead no Kanban
      → _dispatch_system_actions() → mark_phase_triggered, triggers_fired, etc.
```

---

## Fluxo de dados principal (playground)

```
Operador escreve mensagem no Playground (frontend-crm)
  → POST /api/playground/chat (backend-crm)
  → routes/playground.py
      → build_context_bundle_for_playground()
      → enrich_context_bundle()    ← mesmo ponto de convergência do inbound real
      → decide_next_action(bundle) → decision_engine.decide()
      → LLM Mãe + Filha
  ← PlaygroundChatResponse { message, auto_items, phase_trigger_fired,
                              suppress_llm_response, simulated_delay_seconds, ... }
```

---

## Integrações externas

| Sistema | Usado em | Para quê |
|---|---|---|
| **UazAPI** | backend-core (envio), backend-crm (webhook recepção + download de media) | Broker WhatsApp Web (QR session) |
| **OpenAI Whisper** | backend-crm (`audio_transcription.py`) | Transcrição de áudio PTT |
| **LLM (Claude/OpenAI compat.)** | backend-executors (`llm_service.py`) | Decisões Mãe + Filha |
| **Efí Bank** | backend-crm (`routes/checkout.py`, `routes/webhooks.py`, `services/efi_client.py`) + backend-core (`api/subscriptions.py`) | Pagamentos SaaS — ver [`billing-efi.md`](billing-efi.md) |

---

## Bases de dados

| BD | Localização (local) | Localização (produção/Railway) | ORM | Usado por |
|---|---|---|---|---|
| `core.db` | `backend-core/core.db` | `/data/core.db` (volume `backend-core-volume`, via `DATABASE_URL`) | SQLAlchemy ORM | backend-core |
| `crm.db` | `backend-crm/database/crm.db` | `/data/crm.db` (volume `backend-crm-volume`, via `CRM_DB_PATH`) | `sqlite3` raw | backend-crm, backend-executors (leitura via core_client) |

### Persistência em produção (Railway)

Cada serviço com banco SQLite próprio tem um volume persistente montado em
`/data` no Railway — sem isso, o filesystem do container é recriado do zero
a cada deploy/restart e o banco reinicia vazio. O caminho do ficheiro tem de
ser explicitamente configurado para apontar para dentro do volume:
- `backend-core`: `DATABASE_URL=sqlite:////data/core.db` (lido em
  `app/config.py` via Pydantic `Settings`, `DATABASE_URL`)
- `backend-crm`: `CRM_DB_PATH=/data/crm.db` (lido em `database.py`, com
  fallback para o caminho relativo local — `backend-crm/database/crm.db` —
  quando a env var não está definida, preservando o dev local)
- `backend-executors`: não tem banco próprio nem volume — é stateless,
  consome jobs do `crm.db` via HTTP e não grava nenhum estado localmente

**Regra ao adicionar um novo serviço com estado persistente:** definir a env
var correspondente já apontando para o volume desde o primeiro deploy — um
caminho relativo/hardcoded funciona normalmente enquanto o container não é
substituído, mascarando o problema até o primeiro redeploy apagar os dados
silenciosamente (caso real: leads do `backend-crm` perdidos em produção
porque o volume existia mas o código nunca apontava para ele).

**Guarda de arranque no `backend-crm`:** `database.py` recusa-se a importar
(`raise RuntimeError`, derruba o processo antes de o `uvicorn` subir) se
`RAILWAY_ENVIRONMENT` estiver definida e `CRM_DB_PATH` não — transforma o
mesmo cenário de configuração ausente numa falha de deploy visível nos logs
do Railway, em vez de voltar a persistir em silêncio no caminho efémero.
Guarda equivalente para `backend-core`/`DATABASE_URL` ainda não existe — ver
[`docs/plans/persistencia-dados-melhorias-futuras.md`](../plans/persistencia-dados-melhorias-futuras.md).

### Limites de rede/proxy (Railway)

A Railway não oferece nenhum equivalente a `client_max_body_size` do nginx:
não há limite de tamanho de corpo de request configurável na plataforma, e as
"edge rules" só filtram por IP, Host, Path ou Header — nunca por tamanho do
corpo/`Content-Length`. Rejeitar requests grandes antes de chegarem ao processo
Python de verdade exigiria trocar o deploy actual (`Procfile` + Nixpacks, sem
`Dockerfile`) por um proxy próprio (nginx/Caddy) num container custom.

Sem essa migração de infra, o limite de tamanho de upload existe em duas
camadas dentro da própria aplicação (`backend-crm/routes/uploads.py`, ver
[`leads-schema.md`](leads-schema.md#endpoint-de-upload-post-apiuploads)):
`UploadContentLengthGuardMiddleware` rejeita cedo (antes da rota/auth) quando o
header `Content-Length` já declara um tamanho acima do limite; o corte em
streaming/chunk dentro da rota continua sendo a defesa real para requests sem
esse header (chunked) ou com header incorreto.

### Tabelas críticas do `crm.db`

| Tabela | Campos-chave | Descrição |
|---|---|---|
| `leads` | `id, user_id, category, bot_disabled, bot_disabled_reason, phases_triggered, triggers_fired, origin` | Lead no pipeline; `companyName`/`contactName` nullable com CHECK (pelo menos um preenchido) — ver [`leads-schema.md`](leads-schema.md) |
| `jobs` | `id, type, status, payload, result, scheduled_at, attempts` | Fila de jobs |
| `messages` | `lead_id, channel, body, model, createdAt` | Histórico de conversa; `model='inbound'`/`'outbound'`; pode ser populada manualmente via backfill — ver [`pipeline-phases.md`](pipeline-phases.md#backfill-manual-de-interação-passada-bypass-de-saudação-forçada) |
| `lead_qualification_state` | `lead_id, data_json` | Campos de qualificação extraídos |
| `ai_profiles` | — | Espelho cache do AI Profile (via backend-core) |
| `agents` | `id, token, status, capabilities` | Agentes locais registados |
| `knowledge_items` | `user_id, category, content` | Base de conhecimento do agente |
| `knowledge_item_media` | `item_id, media_url, media_type` | Mídias associadas ao conhecimento |
| `appointments` | `id, lead_id, title, type, start_at, end_at, status, outcome, google_event_id, source` | Compromissos da agenda; `source='crm'`, `'google'` ou `'playground'` |
| `prospection_logs` | `lead_id, channel, email, action, notes, createdAt` | Log de contactos outbound (WhatsApp/email) — `action='queued'/'sent'/'failed'/'manual_outbound'/'manual_backfill'`; `email` só preenchido para `channel='email'` |
| `followup_reconcile_guard` | `lead_id, job_id, due_at` | Guard anti-loop do reconciliador |

---

## Autenticação e multi-tenancy

- **Tokens de utilizador:** JWT emitido pelo backend-core em `POST /auth/login`
- **Validação no CRM:** `require_crm_access()` em `security_core.py` — valida Bearer token via `GET /users/me` no backend-core
- **Token server-to-server:** `CORE_SERVICE_TOKEN` para chamadas backend-crm → backend-core sem token de utilizador
- **Multi-tenancy:** todas as tabelas do `crm.db` têm `user_id`; queries sempre filtradas pelo `user_id` derivado do token

---

## Variáveis de ambiente críticas (backend-crm)

| Variável | Descrição |
|---|---|
| `CORE_API_BASE` | URL do backend-core (ex.: `http://localhost:8001`) |
| `CORE_SERVICE_TOKEN` | Token server-to-server |
| `CRM_DB_PATH` | Caminho do ficheiro SQLite do CRM; em produção deve apontar para o volume persistente (`/data/crm.db`) — ver "Persistência em produção" acima. Fallback para caminho relativo local se ausente |
| `CRM_WEBHOOK_SECRET` | Segredo para validar webhooks inbound UazAPI |
| `CRM_PUBLIC_BASE_URL` | URL pública do CRM (usada para configurar webhook na UazAPI) |
| `OPENAI_API_KEY` | Para transcrição Whisper |
| `UAZAPI_BASE_URL` | Endpoint UazAPI (ex.: `https://free.uazapi.com`) |
| `LOG_LEVEL` | Nível do root logger (default `INFO`), configurado por `setup_logging()` em `logging_setup.py`, chamado no arranque de `app.py`. Sem isso, `logger.info(...)` fica invisível — Python usa o last-resort handler (só `WARNING`+) quando nenhum handler é configurado no root |
