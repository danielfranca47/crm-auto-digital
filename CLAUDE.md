# CLAUDE.md — crm-auto-digital

Guia de referência para o Claude Code trabalhar neste repositório.

---

## Visão geral

SaaS de CRM com automação de vendas via WhatsApp (IA). Arquitetura multi-serviço:
- 3 backends FastAPI (Python)
- 3 frontends React (TypeScript)
- 1 agente local de prospecção (Python)

---

## Mapa de serviços

```
crm-auto-digital/
├── backend-core/       # Auth, usuários, planos, WhatsApp connections
├── backend-crm/        # Lógica central do CRM, IA, leads, follow-up
├── backend-executors/  # Executor assíncrono de envio WhatsApp
├── frontend-crm/       # SPA do CRM (React + Vite)
├── frontend-admin/     # Painel SaaS admin isolado (React + Vite, porta 5174)
├── website/            # Site de marketing multi-idioma (React + Vite)
└── agent-local/        # Agente local de prospecção/scraping (Python)
```

---

## backend-core

**Porta padrão:** 8001
**Stack:** FastAPI + SQLAlchemy ORM + SQLite (`app/core.db`)
**Responsabilidade:** fonte de verdade de autenticação e configuração de conta

### Domínios
- `auth` — login, JWT
- `users` — perfil de usuário
- `plans` / `subscriptions` — planos e assinaturas SaaS
- `catalog` / `products` — catálogo de produtos
- `ai_profiles` — configuração do perfil de IA por usuário (`agent_mode`, `presentation_variant`, `offer_pack`, etc.)
- `whatsapp_connections` / `whatsapp_instances` — conexões WhatsApp via UazAPI
- `whatsapp_send` — envio de mensagem pelo core

### Provider externo
- UazAPI (`app/providers/uazapi_client.py`) — API de WhatsApp

### Padrão de banco
- ORM SQLAlchemy, modelos em `app/models/`
- Migrations via `ensure_*` functions em `app/db.py` e `seed_initial_data` no startup

---

## backend-crm

**Porta padrão:** 8000
**Stack:** FastAPI + SQLite raw (`sqlite3`) — sem ORM
**Banco:** `database/crm.db`
**Responsabilidade:** toda a lógica de CRM, pipeline de vendas e IA

### Auth
- Todas as rotas privadas usam `require_crm_access` (em `security_core.py`)
- Valida Bearer token consultando `/users/me` e `/me/entitlements` no backend-core
- `CORE_API_BASE` aponta para o backend-core
- `CORE_SERVICE_TOKEN` usado para chamadas server-to-server

### Rotas principais
| Prefixo | Arquivo | Descrição |
|---|---|---|
| `/api/leads` | `routes/leads.py` | CRUD de leads, movimentação Kanban |
| `/api/prospeccao` | `routes/prospeccao.py` | Prospecção automatizada |
| `/api/appointments` | `routes/appointments.py` | Agenda e compromissos |
| `/api/agents` | `routes/agents.py` | Gestão de agentes locais |
| `/api/assistente-ia` | `routes/assistente_ia.py` | Chat com assistente IA |
| `/api/knowledge` | `routes/knowledge.py` | Base de conhecimento |
| `/api/usage` | `routes/usage.py` | Consumo do plano |
| `/webhooks/whatsapp/inbound` | `routes/webhooks.py` | Webhook inbound WhatsApp (Orion) |

### Multitenancy
- Todas as tabelas têm `user_id`
- Queries sempre filtram por `user_id` derivado do token do core

### Banco de dados (CRM)
- Queries manuais com `get_connection()` retornando `sqlite3.Connection`
- `conn.row_factory = sqlite3.Row` — linhas acessadas como dicionário
- `ensure_column()` para migrações idempotentes
- Migrations SQL em `migrations/`

### Pipeline de IA (fluxo inbound)
```
WhatsApp → UazAPI → POST /webhooks/whatsapp/inbound
  → services/whatsapp_inbound/inbound_handler.py
  → services/whatsapp_inbound/guardrail.py      # verifica se deve responder
  → services/ai_orchestrator/orchestrator.py    # monta contexto + histórico
  → services/ai_playbooks/                      # regras de playbook por agente
  → automations/assistente_ia/llm.py            # chamada ao LLM
  → automations/assistente_ia/processor.py      # pós-processamento
  → job enfileirado → backend-executors → UazAPI → WhatsApp
```

> **Leia antes de criar/editar qualquer prompt de Mãe/Filha:** antes de mexer em
> qualquer prompt de `decision_engine.py`, `field_extractor.py`,
> `automations/assistente_ia/llm.py`, ou configurar blocos da Camada 7
> (`sales_flow`), ler
> [`docs/architecture/prompt-engineering-principles.md`](docs/architecture/prompt-engineering-principles.md)
> (princípios/critérios de escrita) e
> [`docs/prompts_llms.md`](docs/prompts_llms.md) (mapa técnico de cada prompt
> real e suas variáveis).

### Paridade Playground ↔ WhatsApp Real

> **Leia antes de alterar:** `routes/playground.py`, `services/whatsapp_inbound/inbound_handler.py`, `routes/executor.py` ou `services/ai_orchestrator/orchestrator.py`.
> Documentação completa: [`docs/architecture/playground-parity.md`](docs/architecture/playground-parity.md)

**Regra central:** todo campo novo do `ContextBundle` que afeta o comportamento do LLM deve ser adicionado via `enrich_context_bundle()` em `services/ai_orchestrator/orchestrator.py` — nunca diretamente em apenas um dos builders. Isso garante que o playground e o executor (agente real) recebam contexto equivalente.

### Serviços críticos de negócio

- **`services/qualification_state.py`** — extrai e persiste campos de qualificação do lead
- **`services/qualification_guardrails.py`** — bloqueia avanço de estágio se qualificação incompleta
  Campos obrigatórios vêm só do AI Profile (`qualification_required_fields`); sem configuração, nenhum campo é obrigatório. Não há mínimos fixos por modo
- **`services/followup_state.py`** — máquina de estado de follow-up, agenda próximo envio
- **`services/followup_reconciler.py`** — reconcilia estado de follow-up
- **`services/lead_category_policy.py`** — side-effects de movimentação de categoria
  Ex.: entrar em `closing` pode desabilitar o bot automaticamente
- **`services/agent_type.py`** — resolve tipo de agente (`agent_1`, `agent_3`) do lead
- **`services/jobs_service.py`** — fila de jobs com lease, retry e backoff

### Jobs (fila interna)
Tipos de job:
- `whatsapp.send.local` — envio de mensagem
- `whatsapp.inbound.n8n` — inbound via n8n
- `whatsapp.followup.tick` — tick de follow-up agendado
- `maps.search.local` / `maps.enrich.local` — prospecção Google Maps

### Categorias de lead (pipeline Kanban)
Estágios: lead entra na fila → qualificação → closing → arquivado
A movimentação entre estágios tem guardrails e side-effects definidos em `services/`.

### Tipos de agente (agent_mode)
- `consultivo` — atendimento consultivo aprofundado
- `agenda` / `sdr_scheduler` — foco em agendamento
- `direto` / `closer` — fechamento direto

### Variantes de apresentação
- `sales` — oferta direta
- `scheduler` — agendamento primeiro
- `hybrid` — combinação configurável via `hybrid_flow_style`

---

## backend-executors

**Stack:** FastAPI + workers assíncronos
**Responsabilidade:** executar jobs de envio WhatsApp desacoplado do CRM

### Estrutura
- `app/runners/whatsapp.py` — runner de envio
- `app/workers/whatsapp_worker.py` — worker que consome a fila
- `app/api/health.py` — health check
- `app/clients/` — clientes HTTP para UazAPI
- `app/contracts/` — contratos compartilhados (ex.: `qualification_contract.py`)

---

## frontend-crm

**Stack:** React 18 + TypeScript + Vite + TailwindCSS + shadcn/ui + Radix UI
**Porta dev:** 8080 (ou 5173)

### Páginas (`src/pages/`)
- `Index.tsx` — KanbanBoard principal (pipeline de leads)
- `Dashboard.tsx` — métricas e agenda do dia
- `AssistenteIA.tsx` — chat com IA
- `Prospeccao.tsx` — prospecção
- `Pesquisa.tsx` — busca de leads
- `AiProfile.tsx` — configuração do perfil de IA
- `Assinatura.tsx` — plano e assinatura
- `MinhaConta.tsx` / `UsoDoPlano.tsx` — conta e consumo

### Componentes chave (`src/components/`)
- `KanbanBoard.tsx` / `KanbanColumn.tsx` / `LeadCard.tsx` — pipeline visual
- `LeadCardDialog.tsx` — modal completo do lead
- `FollowUpTransitionModal.tsx` — modal de transição de follow-up
- `ScheduleAppointmentDialog.tsx` — agendamento
- `SearchAutocomplete.tsx` — busca

### Estado global
- `LeadsContext` (`src/contexts/`) — estado do Kanban, colunas, leads
- React Query — fetching/caching de dados assíncronos
- `src/services/api.ts` — cliente HTTP centralizado para o backend-crm

---

## frontend-admin

**Porta dev:** 5174
**Stack:** React 18 + TypeScript + Vite + TailwindCSS + shadcn/ui
**Responsabilidade:** painel SaaS admin completamente isolado do `frontend-crm`

Separado do frontend-crm para evitar colisões com o contexto de autenticação de usuário (o CRM redirecionava `/saas-admin` para `/login` por falta de token de usuário).

### Páginas (`src/pages/`)
Rotas e ordem da sidebar em `src/App.tsx` e `src/components/AdminLayout.tsx`.

| Rota | Página | O que faz |
|---|---|---|
| `/login` | `AdminLogin.tsx` | Login admin independente (fora do `AdminLayout`) |
| `/` | `AdminDashboard.tsx` | KPIs globais (`getStats`) e instâncias offline |
| `/instancias` | `AdminInstances.tsx` | Listar, reconectar e apagar instâncias WhatsApp |
| `/usuarios` | `AdminUsers.tsx` | Listar e criar usuários, atribuir plano, reembolsar, ligar extensões de pesquisa (`setExtensions` → `enabled_extensions`) |
| `/planos` | `AdminPlans.tsx` | Só leitura: limites por plano, separando os comerciais (`crm_start`, `crm_growth`, `crm_internal`) dos legados |
| `/agentes` | `AdminAgents.tsx` | Agentes, playbooks e diff de AI profile por usuário |
| `/pedidos` | `AdminPedidos.tsx` | Pedidos de correção: filtrar por estado, mudar estado, copiar o prompt do pedido |
| `/crescimento` | `AdminGrowth.tsx` | **Placeholder "em breve"** — churn, funil de conversão e feature adoption |
| `/financeiro` | `AdminFinancial.tsx` | **Placeholder "em breve"** — MRR/ARR, inadimplência e consumo excedente |
| `/configuracoes` | `AdminSettings.tsx` | **Placeholder "em breve"** — feature flags, rate limits e audit log |

As três últimas são ficheiros de 8 linhas com um título e uma frase: a entrada existe na
sidebar, o conteúdo não. Não as tratar como ecrãs a manter — o que falta em cada uma está em
[`docs/plans/admin-paginas-vazias.md`](docs/plans/admin-paginas-vazias.md).

### Estrutura
- `src/lib/admin-token.ts` — persist/read/clear/validate JWT admin
- `src/services/api.ts` — cliente admin-only (core + crm), sem LeadsContext
- `src/components/AdminGuard.tsx` — guard de autenticação via `<Navigate>`
- `src/components/AdminLayout.tsx` — sidebar com NavLink

### Env
- `VITE_CORE_BASE` — URL do backend-core
- `VITE_CRM_BASE` — URL do backend-crm

---

## website

**Stack:** React + TypeScript + Vite + i18next
**Idiomas suportados:** `en`, `pt`, `es`
**Roteamento:** prefixo de idioma (`/en`, `/pt`, `/es`)
Separado do frontend-crm; deploy independente.

---

## agent-local

**Stack:** Python standalone com `.venv` próprio
Agente de prospecção local (scraping, coleta de posts).
Configuração via `.env` e `.env.agent1` / `.env.agent2`.

---

## Variáveis de ambiente (backend-crm)

| Variável | Descrição |
|---|---|
| `CORE_API_BASE` | URL do backend-core (ex.: `http://localhost:8001`) |
| `CORE_SERVICE_TOKEN` | Token server-to-server para chamadas ao core |
| `CRM_WEBHOOK_SECRET` | Segredo para validar webhooks inbound da UazAPI |
| `CRM_PUBLIC_BASE_URL` | URL pública do CRM (ex.: `https://api.danielfranca.pt`) |
| `CRM_DB_PATH` | Caminho do SQLite CRM (ex.: `database/crm.db`) |
| `PRIVATE_ORIGINS` | Origins CORS do frontend-crm |
| `PUBLIC_ORIGINS` | Origins CORS do website |

---

## Convenções de código

### Backend (Python)
- Sem ORM no `backend-crm` — usar `get_connection()` e queries SQL manuais
- Sempre filtrar por `user_id` nas queries de dados de negócio
- Migrações via `ensure_column()` (idempotente) — não alterar schema diretamente
- Guardrails de negócio ficam em `services/`, não nas rotas
- Rotas devem ser finas — delegar lógica para `services/`

### Frontend (TypeScript/React)
- Componentes UI base via shadcn/ui (em `src/components/ui/`)
- Dados do servidor via React Query — não usar `useState` para dados remotos
- Estado de leads centralizado no `LeadsContext`
- Chamadas HTTP somente via `src/services/api.ts`

### Design visual (skill `frontend-design`) e shadcn/ui
A skill `frontend-design` orienta as escolhas visuais; a base shadcn/ui de cada frontend tem prioridade sobre ela.
- Compor ecrãs com os componentes de `src/components/ui/`. Uma variação visual entra por `className` ou por uma variante nova no `cva`, com as variantes, props e `ref` existentes intactos.
- `frontend-crm` e `website` (Tailwind v3): cores e fontes vêm dos tokens de `src/index.css` e `tailwind.config.ts`.
- **Área do Agente** (`/ai-profile/*` e Tipos de Agentes, dentro de `.orion-shell`): não usa esses tokens — tem o design system Orion próprio, em `frontend-crm/src/styles/orion.css`. Ler [`docs/architecture/orion-design-system.md`](docs/architecture/orion-design-system.md) antes de lhe mexer: um `var(--o-...)` inventado apaga a declaração inteira sem dar erro.
- `frontend-admin` (Tailwind v4, sem `components.json` nem tokens de tema, por isso `bg-primary` e afins não geram estilo): seguir as classes das páginas existentes.
- Direção visual nova (paleta, tipografia, tokens ou componentes base) só quando o pedido é um redesenho, verificando todos os ecrãs afetados.
- Componente em falta: criar só o ficheiro dele em `src/components/ui/`, na versão de Tailwind desse frontend. `shadcn init` e `shadcn add --overwrite` substituem configuração e componentes já ajustados.

### Painel Admin — Agentes e AI Profiles

**Regra obrigatória:** sempre que um novo campo for adicionado ao AI profile (`ai_profiles`) ou um novo estágio/variável de agente for introduzido no sistema, `docs/architecture/admin-agents-contract.md` deve ser atualizado. Verificar também se `AdminAgents.tsx` precisa capturar e exibir o novo campo.

Contexto: o painel admin em `frontend-admin/src/pages/AdminAgents.tsx` consome `GET /admin/agents/overview` e `GET /admin/agents/users/{id}` do backend-crm (montados sem o prefixo `/api/`). O contrato de campos está documentado em `docs/architecture/admin-agents-contract.md`.

**Regra obrigatória — os 3 agentes:** ao mudar a página Tipos de Agentes (`frontend-crm/src/pages/TiposAgentes.tsx`), os presets (`AGENT_PRESETS` em `frontend-crm/src/types/agente.ts`) ou o comportamento de um agente, atualizar o doc dele em `docs/architecture/agentes/` e rever as skills `.claude/skills/agente-0X-*`.

---

## Documentação de Arquitetura

Os arquivos abaixo descrevem a estrutura **atual** de cada área do sistema. Ler o arquivo relevante antes de trabalhar em uma área desconhecida.

| Arquivo | Cobre |
|---|---|
| [`docs/architecture/pipeline-phases.md`](docs/architecture/pipeline-phases.md) | Fases de qualificação, apresentação e fechamento por tipo de agente; guardrails anti-loop |
| [`docs/architecture/sales-flow.md`](docs/architecture/sales-flow.md) | Camada 7 — Fluxo de Venda: fases p0–p5, tipos de bloco, pipeline por agent_mode, execução backend |
| [`docs/architecture/followup.md`](docs/architecture/followup.md) | Arquitetura de follow-up: estados, reconciliador, jobs, modal |
| [`docs/architecture/llm-architecture.md`](docs/architecture/llm-architecture.md) | LLMs Mãe e Filhas, contratos, fluxo de decisão |
| [`docs/architecture/agents.md`](docs/architecture/agents.md) | Agentes locais e AI Profiles: campos, endpoints, ciclo de vida |
| [`docs/architecture/agentes/`](docs/architecture/agentes/) | Os 3 agentes da página Tipos de Agentes (01 SDR de Alto Ticket, 02 Vendedor Autônomo, 03 Assistente Comercial): preset, etapas da página ↔ sistema, prometido vs. código. Diagnóstico do agente de um cliente: skill `diagnosticar-agente`; montar e entregar o agente ao cliente: skill `configuracao-personalizada` ([guia](docs/ops/diagnostico-agentes.md)) |
| [`docs/architecture/webhooks.md`](docs/architecture/webhooks.md) | Webhook inbound WhatsApp: filtros, fluxo, grupos ignorados |
| [`docs/architecture/playground-parity.md`](docs/architecture/playground-parity.md) | Paridade Playground ↔ WhatsApp real (ContextBundle) |
| [`docs/architecture/admin-agents-contract.md`](docs/architecture/admin-agents-contract.md) | Contrato AdminAgents frontend ↔ backend |
| [`docs/architecture/prompt-engineering-principles.md`](docs/architecture/prompt-engineering-principles.md) | Princípios/critérios para escrever ou revisar prompts de Mãe/Filha (guardrail vs. prompt, positivo vs. negativo, few-shot, etc.) |
| [`docs/prompts_llms.md`](docs/prompts_llms.md) | Mapa técnico de todos os prompts reais do sistema: variáveis injetadas, blocos condicionais, regras críticas por prompt |

**Intenções futuras e roadmaps:** [`docs/plans/`](docs/plans/)
**Investigações antes de decidir (discovery) e metas do produto:** [`docs/discovery/`](docs/discovery/)
**Setup e operação:** [`docs/ops/`](docs/ops/)

---

## Como rodar localmente

```bash
# backend-core (porta 8001)
cd backend-core && pip install -r requirements.txt && uvicorn app.main:app --port 8001

# backend-crm (porta 8000)
cd backend-crm && pip install -r requirements.txt && uvicorn app:app --port 8000

# backend-executors
cd backend-executors && pip install -r requirements.txt && uvicorn app.main:app --port 8002

# frontend-crm
cd frontend-crm && npm install && npm run dev

# frontend-admin (porta 5174)
cd frontend-admin && npm install && npm run dev

# website
cd website && npm install && npm run dev
```

> O backend-crm depende do backend-core estar rodando primeiro.

---

## Git workflow

**Regra obrigatória:** após cada implementação concluída (nova funcionalidade ou correção), o Claude **deve** criar um commit na branch da implementação com a descrição da tarefa antes de encerrar a resposta.

### Estratégia de branch por implementação

Cada implementação (arquivo em `docs/implementations/`) vive na sua própria branch **e na sua própria worktree** — sempre, mesmo quando é a única implementação ativa no momento. Isso existe para que a pasta principal (`c:\crm-auto-digital`, a que fica aberta no editor) nunca seja tocada por trabalho de implementação, e assim duas sessões do Claude Code (ex.: uma no terminal, outra na extensão do VS Code) nunca colidam mexendo na mesma pasta ao mesmo tempo — mesmo que nenhuma das duas saiba que a outra está ativa.

**Onde as worktrees vivem:** `.claude/worktrees/<tipo>/<slug>` (ex.: `.claude/worktrees/feat/notificacoes-push`) — já coberto pelo `.gitignore` (`\.claude/`), não aparece no `git status` da pasta principal. `git worktree list` (ou listar essa pasta) é sempre a fonte de verdade de quais implementações estão ativas agora — vazio significa nada em andamento.

**Criação (implementação nova, a partir de `main`):**
- Ocorre logo após o plano ser aprovado no Plan Mode (Passo 0 do guia de implementações), antes de criar o arquivo `.md`.
- Nome: `fix/<slug>` ou `feat/<slug>` — o mesmo slug usado no nome do arquivo de implementação.
- Claude **propõe o nome e pede confirmação** antes de criar.
- Criação + entrada na worktree: `EnterWorktree(name="fix/<slug>")` (ou `feat/<slug>`) — cria a branch a partir de `origin/main` e já muda a sessão para essa pasta. Todo o trabalho da implementação (criar o arquivo `.md`, editar código, commitar cada fase) acontece dentro dela.
- **Antes de rodar testes de backend na worktree nova:** `.env` (e `.venv`) não são herdados por serem gitignored — ver [`docs/ops/local-dev.md`](docs/ops/local-dev.md), seção "Worktree nova precisa de `.env` copiado manualmente antes de testar backend".

**Branches aninhadas** (sub-implementação necessária dentro de uma branch de feature que não é `main`): a worktree do pai não é reaproveitada nem tem subpasta dentro dela — nasce uma worktree irmã, no mesmo `.claude/worktrees/<tipo>/`, nomeada `<slug-pai>--<slug-filho>`. Como a base não é `main`, a criação é manual (`git worktree add .claude/worktrees/<tipo>/<slug-pai>--<slug-filho> -b <tipo>/<slug-pai>--<slug-filho> <branch-pai>`), seguida de `EnterWorktree(path=...)` para entrar nela. O merge de volta é só para a branch pai, nunca direto para `main`. Evitar mais de 1 nível de aninhamento.

**Quando a implementação é graduada** (todos os checks validados, ver processo de graduação):
1. `ExitWorktree(action="keep")` — volta a sessão para a pasta principal, deixando a worktree e a branch intactas no disco.
2. Na pasta principal: `git merge` local da branch de feature na branch que a originou (merge direto, sem PR).
3. `git push` da branch original.
4. Limpeza final: `git worktree remove .claude/worktrees/<tipo>/<slug>` + `git branch -d <branch>` — a pasta some e a branch é apagada, já mergeada.

Merges são sempre sequenciais — nunca simultâneos. Se duas branches estiverem prontas ao mesmo tempo, mergear e dar push de uma primeiro; só depois mergear a segunda, resolvendo ali qualquer conflito que surja.

**Limpeza automática ao encerrar (evita worktree/branch esquecida):**

- Sempre que Claude oferecer um checkpoint de parada (ex.: "quer que eu rode os testes agora, ou paramos por aqui?") e o utilizador responder que quer parar: **antes de encerrar a resposta**, verificar se a implementação atual já passou pelos passos 1–3 do Passo 8 (merge feito, push feito) e se a worktree está sem mudanças pendentes. Se sim, completar a limpeza final ali mesmo (`git worktree remove` + `git branch -d`) — sem perguntar de novo, já está autorizado por esta regra.
- Se ainda houver trabalho não commitado, ou a branch ainda não foi mergeada/pushada, **não remover nada** — avisar claramente o que ficou pendente na worktree, para não haver risco de perda de trabalho.
- Claude não tem forma de agir sozinho enquanto nenhuma conversa está aberta (não existe temporizador que "acorda" uma sessão depois de N dias). O equivalente prático: **toda nova conversa que inspecionar o estado do repositório** (`git worktree list` ou similar) varre por worktrees cuja branch já esteja 100% mergeada em `main` e sem mudanças pendentes, e remove essas automaticamente — independente de há quanto tempo estão paradas, porque não há nada a perder nesse caso específico. Isso cobre o cenário de "sessão esquecida por dias" sem depender de um timer que Claude não tem.

**Resolução de conflitos:** a resolução de um conflito de `git merge` é sempre trabalho autónomo de Claude — o utilizador não é programador e não deve precisar interpretar diff, sintaxe, nem decidir qual lado manter.

Processo completo (classificação mecânico vs. comportamento, heurística de
decisão, comandos, casos especiais deste repo, validação e relatório
pós-merge): ver
[`docs/implementations/_guia-resolucao-conflitos.md`](docs/implementations/_guia-resolucao-conflitos.md)
— ler sempre que `git merge` reportar conflito.

Resumo:
- Claude resolve **sozinho, sempre** — tanto conflito mecânico quanto de comportamento/regra de negócio — aplicando a heurística de decisão documentada no guia (segurança primeiro, depois intenção mais recente). Nunca pausa no meio do merge para pedir ao utilizador que interprete código.
- **Única exceção:** risco real e irreversível de perda/corrupção de dados (ex.: migration que remove coluna com dados). Só aí Claude pausa — com uma pergunta concreta e não-técnica, já com uma opção padrão proposta.
- Depois de qualquer merge com conflito, Claude escreve **sempre** um relatório em português simples: o que conflitou, o que cada lado tentava fazer, o que foi decidido e por quê, e como reverter se não for o que o utilizador queria.

### Convenção de mensagem (Conventional Commits)

```
feat: <descrição curta do que foi adicionado>
fix: <descrição curta do que foi corrigido>
```

### Corpo do commit

Incluir no corpo:
- Arquivos alterados e o que mudou em cada um
- Motivação da mudança (contexto mínimo)

Exemplo:
```
feat: adicionar rota de exportação de leads

- backend-crm/routes/leads.py: nova rota GET /api/leads/export
- backend-crm/services/export_service.py: lógica de geração CSV
```

### Regras

- Commitar sempre na branch da implementação em curso (ver "Estratégia de branch por implementação" acima) — nunca trocar de branch no meio de uma fase sem commitar (ou stash) o que estiver pendente
- **Nunca** usar `--amend` em commits já publicados no remote
- Push automático só ocorre no passo de merge de volta de uma implementação graduada (ver "Estratégia de branch por implementação") e, numa sessão da fila automática, para a branch `claude/<slug>` do item (ver "Fila automática"); fora disso, **nunca** fazer push automático — somente commit local
- Usar `git add` nos arquivos específicos alterados (evitar `git add -A` com arquivos sensíveis)
- Se não houver alteração de código (apenas leitura/análise), **não criar commit**

### Manutenção de docs de arquitetura

Antes de criar o commit, verificar se alguma alteração afeta uma área documentada em `docs/architecture/`. Se sim:
- Abrir o arquivo correspondente
- Atualizar apenas as seções afetadas para refletir o estado atual
- **Sem histórico**: reescrever a seção, não acrescentar parágrafos de "agora passou a..."
- Se a funcionalidade for nova e não existir doc correspondente, criar `docs/architecture/<nome>.md`

O objetivo dos docs de arquitetura é ser um espelho do código atual — enxuto e confiável.

---

## Workflow de Implementação de Features

Todo pedido de nova funcionalidade ou correção não-trivial segue este ciclo obrigatório. Os arquivos guia estão em `docs/implementations/`.

### Ciclo de vida

```
1. Plan Mode (obrigatório antes de qualquer código)
   → ler _guia-documentar-implementacao.md
   → diagnóstico: já existe? o que construir? riscos?
   → aguardar aprovação do utilizador

2. Criar a branch + worktree da implementação (fix/<slug> ou feat/<slug>)
   → propor o nome e pedir confirmação antes de criar (ver "Estratégia de
     branch por implementação")
   → EnterWorktree(name="fix/<slug>") — sempre, mesmo sem outra implementação
     ativa; a pasta principal nunca é usada para trabalho de implementação
   → criar docs/implementations/<etapa>-<slug>.md dentro da worktree
   → preencher com template de _template-implementacao.md
   → branch + worktree + arquivo só criados APÓS aprovação do plano

3. Implementar fase a fase
   → cada fase = 1 commit
   → registar hash do commit no arquivo .md imediatamente após o commit
   → escrever relatório da fase em linguagem simples no .md + perguntar se
     quer teste automatizado agora — sempre acompanhado de um prompt de
     retomada pronto para colar (ver `_guia-documentar-implementacao.md`,
     secção "Antes de pedir validação ao utilizador")

4. Validar os checks — duas formas possíveis, conforme a resposta no passo 3
   → Se aceitou teste automatizado: Claude testa ao vivo via browser (MCP),
     com o utilizador acompanhando, e já marca [x] no arquivo com data
   → Se não (ou prefere manual): aguardar o utilizador testar e reportar —
     nesta conversa ou numa nova, usando o prompt de retomada do passo 3 —
     e então marcar [x] no arquivo com data
   → se teste revelar problema: nova fase no mesmo arquivo (Plan Mode novamente)

5. Graduação (só quando TODOS os checks estão [x])
   → seguir _processo-graduacao-implementacao.md
   → migrar informação arquitectural relevante para docs/architecture/
   → git rm do arquivo de implementação
   → commit único de graduação
   → ExitWorktree(action="keep") + merge da branch de volta para a que a
     originou + push + remover worktree/branch (ver "Estratégia de branch
     por implementação")
```

### Regras críticas

- **Nunca avançar para código sem plano aprovado.** Plan Mode não é opcional.
- **Nunca graduar com checks `[ ]` em aberto.** Checks marcados `[⏭️]` (pulados justificados) são permitidos.
- **O arquivo .md é o contrato vivo da feature** — deve reflectir sempre o estado real da implementação.
- **Cada fase tem exactamente 1 commit.** O hash é registado no .md logo após o commit.
- **O commit não é o fim da fase.** Nunca terminar a resposta só com o commit — escrever o relatório em linguagem simples e perguntar sobre teste automatizado (com prompt de retomada pronto) é parte obrigatória do fecho da fase, não um passo opcional do guia.
- Um arquivo de implementação com `Status: Em andamento` significa que há testes pendentes — não iniciar nova etapa sobreposta sem validar primeiro.

### Discovery — antes de plans/implementations

Quando um pedido ou levantamento traz **incerteza** (não se sabe se o problema é real, quão grande é, ou qual a melhor solução), o tema passa primeiro por [`docs/discovery/`](docs/discovery/): evidência no código + como o mercado faz + opções de solução + pontuação RICE ligada a [`_metas-produto.md`](docs/discovery/_metas-produto.md) → veredito do utilizador (implementations / plans / stand-by com gatilho / descartar). Bug confirmado com solução clara **não** passa pela discovery — vai direto para o Plan Mode. Processo: [`docs/discovery/_guia-discovery.md`](docs/discovery/_guia-discovery.md); comandos `/discovery-status`, `/discovery-levantar`, `/discovery-aprofundar`, `/discovery-decidir`.

### Arquivos de referência

| Arquivo | Propósito |
|---|---|
| [`docs/implementations/_guia-documentar-implementacao.md`](docs/implementations/_guia-documentar-implementacao.md) | Processo completo passo a passo |
| [`docs/implementations/_template-implementacao.md`](docs/implementations/_template-implementacao.md) | Template concreto preenchido |
| [`docs/implementations/_processo-graduacao-implementacao.md`](docs/implementations/_processo-graduacao-implementacao.md) | Como graduar para docs/architecture/ |
| [`docs/implementations/_guia-resolucao-conflitos.md`](docs/implementations/_guia-resolucao-conflitos.md) | Como resolver conflitos de merge (mecânico vs. comportamento) |


---

## Fila automática

Regras completas: [`docs/ops/fila-automatica.md`](docs/ops/fila-automatica.md) —
ler antes de trabalhar numa branch `claude/*` ou de mexer em qualquer peça da fila.

A fila de `docs/implementations/` (e os itens `Prioridade: ALTA` de `docs/plans/`)
pode ser executada sem o utilizador dar o "start": de noite, uma rotina na cloud
implementa um item e deixa-o numa branch `claude/<slug>`; de dia, no PC do
utilizador, o item é testado e um agente avaliador decide se vai para `main`.

**Uma sessão só é "da fila" quando foi lançada por um desses gatilhos.** Numa
conversa normal com o utilizador, todo o resto deste ficheiro vale sem exceções.

Numa sessão da fila, e só nela:

- o agente escreve o diagnóstico e o plano no `.md` e segue sem aprovação — ou
  pára em "só plano" quando há decisão de produto em aberto, mais de 3 fases, ou
  dependência por resolver;
- a branch é `claude/<slug-do-ficheiro>`, sem confirmação do nome;
- a triagem dos "Ajustes Possíveis" na graduação não faz perguntas: tudo vai para
  `docs/plans/` com `Prioridade: por definir`.

Regras que valem para **qualquer** sessão:

- `**Autonomia:** manual` no cabeçalho de um ficheiro de implementação tira-o da
  fila automática (sem a linha vale `noturna`). Ao começar à mão um item que estava
  na fila, pôr essa linha em `main` primeiro.
- Uma branch que toque numa categoria que sobe sempre (regras do próprio agente,
  pagamento, envio real a clientes, estrutura da base de dados, instruções da IA)
  nunca é mergeada sem o utilizador — quem decide é
  `python scripts/fila/categorias_que_sobem.py`, não a opinião de quem avalia.
- O "Poder de merge do avaliador", em `docs/ops/fila-automatica.md`, só é alterado
  com um "sim" explícito do utilizador nessa conversa.
