# Arquitetura de Follow-Up

## Visão geral

O follow-up automático tem 4 camadas:

```
[Frontend React]          Gatilho Kanban → Modal
       ↓
[Backend CRM]             POST /api/leads/start-followup → cria contrato
       ↓
[Reconciliador]           asyncio loop no lifespan do backend-crm (a cada ~60s)
       ↓
[backend-executors]       Worker polling → decision engine → LLM → WhatsApp
```

**Agent 2 (closer_agressivo)** não usa o fluxo assistido (modal de transição), mas tem **cart recovery automático** — iniciado pelo próprio bot ao enviar uma mensagem com link. Ver secção "Cart Recovery".

---

## Fluxo completo

### 1. Gatilho no Kanban

**Arquivo:** `frontend-crm/src/components/KanbanBoard.tsx`

Quando o usuário arrasta um card de `apresentation → follow-up`:
1. Frontend chama `api.core.getAiProfileMe()` para resolver o `agent_type`
2. Mapeamento `template_key → agent_type`: `hybrid_scheduler` → `agent_3`; `closer*` → `agent_2`; demais → `agent_1`
3. Se `agent_1` ou `agent_3`: abre `FollowUpTransitionModal`
4. Se `agent_2`: move o card diretamente sem popup

Se a qualificação estiver incompleta (backend retorna 409), o `LeadsContext` exibe toast actionable: *"Abra o card do lead e preencha os Critérios de Qualificação antes de avançar."* O operador pode ver e preencher os campos directamente no `LeadCardDialog` (secção Critérios de Qualificação).

---

### 2. Modal FollowUpTransitionModal

**Arquivo:** `frontend-crm/src/components/FollowUpTransitionModal.tsx`

Campos dinâmicos por tipo de agente:

#### Agent 1 — Reunião aconteceu (`yes`)
| Campo | Opções |
|---|---|
| "Como esse lead saiu da reunião?" | `hot`, `warm`, `cold`, `lost` |
| "Você enviou proposta?" | `yes`, `no` |
| "Objetivo do follow-up?" | `advance_closing`, `nurture`, `reschedule_conversation`, `register_only` |

#### Agent 1 — Reunião NÃO aconteceu
| Campo | Opções |
|---|---|
| "O que o bot deve fazer?" | `recover_and_reschedule`, `reengage`, `register_only` |

#### Agent 3 — Reunião aconteceu (`yes`)
| Campo | Condição |
|---|---|
| "Como terminou a sessão?" | `interested_not_closed`, `reschedule_needed`, `lost`, `converted` |
| "O que o bot deve fazer?" | `nurture_interest`, `prompt_reply`, `prepare_next_conversation` — só se `interested_not_closed` |
| "O bot deve remarcar?" | `yes`, `no` — só se `reschedule_needed`; a resposta vai em `proposal_sent` |

#### Agent 3 — Reunião NÃO aconteceu
| Campo | Opções |
|---|---|
| "O que o bot deve tentar?" | `recover_and_reschedule`, `reengage_conversation`, `register_only` |

**Respostas que não enviam** (`start_sends_messages` em `followup_state.py`; `startSendsMessages` em
`lib/followups.ts` para o botão): `register_only` e, no Agente 3, `reschedule_needed` com "remarcar? Não". O
botão passa a "Salvar sem enviar mensagens". `lost` e `converted` enviam: `converted` é o onboarding prometido na
página Tipos de Agentes.

---

### 3. POST /api/leads/start-followup

**Arquivo:** `backend-crm/routes/leads.py`

Validações:
- Lead existe e pertence ao usuário
- Lead está em `apresentation`, ou em `follow-up` **sem contrato** (movido à mão; iniciado pela Central). Em `follow-up` com contrato responde 409
- `agent_type` bate com o do banco (`agent_1` ou `agent_3`)
- Qualificação está completa (via `qualification_guardrails.py`)

**followup_contract salvo em `leads.followup_contract`:**
```json
{
  "phase": "follow-up",
  "version": 1,
  "followup_variant": "sdr_scheduler",
  "trigger": "manual_crm_transition",
  "status": "active",
  "attempts": 0,
  "max_attempts": 4,
  "next_followup_at": "<agora + offset>",
  "last_followup_at": null,
  "stop_reason": null,
  "meeting_or_session_happened": "yes",
  "outcome": "hot",
  "proposal_sent": true,
  "followup_goal": "advance_closing",
  "operator_note": "..."
}
```

**`trigger`:** `"manual_crm_transition"` (gesto manual, Kanban → modal) ou `"auto_inactivity"` (disparo automático — ver "Disparo Automático por Inatividade" e "Check-in Automático de Cliente Inativo" abaixo). A página Follow-ups mostra-o no painel, em "Como começou".

**Configuração via AI Profile** (substitui hardcodes quando presente):
- `followup_max_attempts` — sobrescreve o default por variante
- `followup_first_offset` — offset em minutos para o primeiro envio
- `followup_cadence` — lista de inteiros (minutos) entre tentativas

**Defaults hardcoded** (usados quando AI Profile não sobrescreve):

`max_attempts`: `sdr_scheduler=4`, `hybrid_scheduler=3`

**Offset do primeiro follow-up:**
| Variant | Condição | Offset |
|---|---|---|
| `sdr_scheduler` | qualquer | 30 min |
| `hybrid_scheduler` | reunião = `yes` | 120 min |
| `hybrid_scheduler` | `no_show`, `canceled`, `needs_reschedule` | 30 min |

**Atualização do lead:**
- `category = follow-up`
- `bot_disabled = 0` (reativado)
- `followup_status = active`
- `next_followup_at = agora + offset`

Após `start-followup`, é criado um job `whatsapp.followup.pregenerate` para pré-aquecer a primeira mensagem.

**Sem envios** (respostas acima): o contrato nasce `manually_paused`, com `stop_reason = "register_only"`,
`manually_paused_at` e sem `next_followup_at`; não há pré-geração e o log é `followup_registered_only`. A
categoria e o bot mudam como nos outros casos. A resposta traz `sends_messages`. Retomar
(`POST /{id}/followup/resume`) começa os envios: data do primeiro envio, `stop_reason` limpo e pré-geração.

---

### 4. Reconciliador — asyncio loop

**Arquivo:** `backend-crm/services/followup_reconciler.py`
**Iniciado em:** `backend-crm/app.py` — `_reconciler_loop()` como asyncio task no lifespan

A cada ciclo, o loop chama em sequência: `reconcile_due_followups()` (ticks de contratos
já activos — abaixo), `scan_inactive_leads_for_auto_followup()` e
`scan_inactive_clients_for_checkin()` (criação automática de novos contratos por
inatividade — ver "Disparo Automático por Inatividade" e "Check-in Automático de
Cliente Inativo" mais abaixo).

`reconcile_due_followups()`:
1. Busca leads com `followup_status='active'`, `next_followup_at <= agora` e
   `category IN ('follow-up', 'client-list')` — `client-list` cobre o check-in
   automático de cliente inactivo, que não move a categoria — ou um contrato
   `cart_recovery` em `CART_RECOVERY_CATEGORIES` (`apresentation`, `closing`; ver
   "Cart Recovery"). A variante lê-se em SQL com `CONTRACT_VARIANT_SQL`
   (`json_valid` + `json_extract`): contratos de outras variantes nessas colunas não
   ocupam o `LIMIT`, e um contrato estragado não parte a consulta
2. Para cada lead vencido, verifica `followup_reconcile_guard` (idempotência por `(lead_id, due_at)`)
3. Cria job do tipo `whatsapp.followup.tick`
4. Registra guard para evitar duplicação

**Janela de horário:** se o AI Profile do utilizador definir `followup_allowed_hours` (`HH:MM-HH:MM`), o reconciliador adia `next_followup_at` para o início da próxima janela em vez de enfileirar o job.

**Circuit breaker (falhas non-retryable):**
Quando o guard aponta para um job `failed`, o reconciliador lê `j.error.details.retryable`:
- `retryable: true` ou ausente → deleta guard e re-enfileira normalmente
- `retryable: false` → deleta guard, avança `next_followup_at` em 24h, regista `followup_circuit_breaker` em `prospection_logs`, não cria novo job

Previne loops infinitos quando a causa de falha é definitiva (ex.: conexão WhatsApp inativa). Após 24h o lead volta à janela elegível — se a causa persistir, novo cooldown de 24h é aplicado automaticamente.

---

### 5. Execução pelo backend-executors

**Arquivos:**
- `backend-executors/app/workers/whatsapp_worker.py` — polling loop
- `backend-executors/app/runners/whatsapp.py` — executor do job

O worker faz polling em `GET /internal/jobs/next` a cada 0.5–30s (backoff progressivo).

Para job `whatsapp.followup.tick`:
1. Claim do job (lease 300s)
2. Busca contexto: `crm_client.get_whatsapp_execution_context(job_id)` → lead, history, ai_profile, playbook, qualification_state
3. `_inject_followup_contract_context()` — extrai sinais do `followup_contract` e injeta em `metadata.followup_context`
4. `decision_engine.decide(context)` → LLM com prompt específico de follow-up
5. Envia via `core_client.send_whatsapp_message()`
6. `complete_job()` → aciona `progress_followup_after_auto_send()`

**`progress_followup_after_auto_send`:** incrementa `attempts` e recalcula `next_followup_at` (via `followup_cadence` do AI Profile ou defaults hardcoded abaixo) — **não cria job** directamente (recebe uma `conn` de transação alheia; ver invariante em [`agents.md`](agents.md), "Concorrência SQLite"). Quem chama (`executor.py::mark_outbound_sent`) cria o job `whatsapp.followup.pregenerate` para a próxima mensagem só depois do próprio `conn.commit()`, quando o retorno indica `reason == "progressed"`.

**Intervalos entre tentativas (defaults hardcoded em `followup_state.py`, substituíveis por `followup_cadence`):**

| Variant | Tentativa 1→2 | Tentativa 2→3 | Tentativa 3→4 |
|---|---|---|---|
| `sdr_scheduler` | +24h | +3 dias | +7 dias |
| `hybrid_scheduler` | +24h | +48h | — (max=3) |
| `cart_recovery` | +24h | +48h | — (max=3) |
| `client_checkin` | +3 dias | — (max=2) | — |

---

### 6. Parada do follow-up

**Arquivo:** `backend-crm/services/followup_state.py`

| Razão | Gatilho | Status final |
|---|---|---|
| `inbound_reply` | Lead respondeu via WhatsApp | `paused` |
| `handoff_human` | `bot_disabled = 1` | `paused` |
| `deal_closed` | Lead movido para `client-list` | `closed` |
| `explicit_rejection` | Lead movido para `prospect-refused` / `disqualified` | `closed` |
| `max_attempts_reached` | Tentativas atingiram `max_attempts` | `closed` |
| `manual_cancel` | Operador cancelou via UI | `closed` |
| `register_only` | Formulário com resposta que não envia (ver `start-followup`) | `manually_paused` |

`inbound_reply` e `handoff_human` não alteram contratos `closed` (encerrado é definitivo) nem o estado `manually_paused`; neste último, uma resposta do lead só descarta `scheduled_message`.

**Nota — `client_checkin`:** ao fechar por qualquer `stop_reason` exceto `inbound_reply`/
`handoff_human`, `_maybe_redisable_bot_after_checkin_close()` desactiva o bot de novo
(`bot_disabled_reason="category_checkin_closed"`) se o lead ainda estiver em
`client-list` — ver "Check-in Automático de Cliente Inativo" abaixo.

---

## Cart Recovery (Agent 2)

**Funções:** `maybe_start_cart_recovery()` → `start_cart_recovery_followup()` em `followup_state.py`

Começa sozinho quando o bot do Agent 2 (closer_agressivo) manda uma mensagem com **qualquer link** (`https?://`),
em qualquer parte dela. Não requer intervenção do operador.

**Arranque** (`mark_outbound_sent`, `routes/executor.py`, fora dos ticks):
- O executor calcula `has_link` na mensagem inteira, **antes** de a dividir em partes
  (`_split_message_by_punctuation`), e manda-o no `mark-sent`. O CRM guarda em `messages` só a primeira parte, e o
  link costuma ir num parágrafo à parte (a regra do link acrescenta-o com `\n\n`).
- Sem `has_link` (executor anterior), procura `http` na parte guardada.
- `maybe_start_cart_recovery`: só `agent_2`; não começa com um follow-up `active` nem `manually_paused` (um link
  novo não desfaz a pausa do operador); depois de `paused` (resposta) ou `closed`, recomeça do zero.

**Onde sai:** o lead fica na coluna onde estava quando o link saiu — `apresentation` ou `closing`
(`CART_RECOVERY_CATEGORIES`), além de `follow-up`. O reconciliador envia lá; o tick força a Filha de follow-up
(`_is_followup_tick_context`) e não muda a categoria (só os jobs inbound aplicam `suggested_category`). Uma
resposta do contato cai no fluxo de fechamento, como antes.

- Variante: `cart_recovery`
- Cadência: 2h (1ª tentativa), 24h (2ª), 48h (3ª)
- `max_attempts`: 3
- `followup_goal`: `cart_recovery`
- Pagamento confirmado (webhook → `client-list`) fecha o contrato (`deal_closed`)

---

## Disparo Automático por Inatividade (Agent 1/3)

Além do gesto manual (Kanban → modal), um lead silencioso em `apresentation` ou
`agendamento` pode iniciar um `followup_contract` por conta própria, sem ação do
operador. `pre-agendamento` fica fora — já tem recuperação dedicada via
`_schedule_preagendamento_checkin()` (`backend-crm/routes/executor.py`), disparada por
um sinal estruturado do LLM filho.

**Configuração no AI Profile** (ver [`agents.md`](agents.md)):
| Campo | Default | Descrição |
|---|---|---|
| `followup_auto_trigger_enabled` | `false` | Liga o disparo automático |
| `followup_auto_trigger_inactivity_days` | `3` | Dias de inatividade para disparar |

**Função:** `scan_inactive_leads_for_auto_followup()` (`followup_reconciler.py`), chamada a cada ciclo do `_reconciler_loop()`.

**Elegibilidade:**
- `category IN ('apresentation', 'agendamento')`, `bot_disabled = 0`, `is_playground = 0`
- Sem contrato de follow-up `active`/`scheduled`
- `agent_type` elegível: `agent_1 → sdr_scheduler`, `agent_3 → hybrid_scheduler` (`resolve_auto_inactivity_variant()`)
- Sinal de inatividade = `MAX(última mensagem inbound, leads.lastMovement)` ≥ `followup_auto_trigger_inactivity_days`
- Qualificação completa (mesmo guardrail do `start-followup` manual, `can_advance_from_qualification()`)
- Fora do cooldown: `leads.followup_auto_trigger_last_fired_at` (DATETIME) — evita re-disparo repetido sobre o mesmo lead

**`start_followup_for_inactivity()`** (`followup_state.py`): cria o contrato com
`trigger="auto_inactivity"` e defaults neutros (`meeting_or_session_happened=None`,
`outcome=None`, `proposal_sent=False`); `followup_goal` por variante: `"reengage"`
(`sdr_scheduler`), `"reengage_conversation"` (`hybrid_scheduler`); `max_attempts` por
variante: `4` (`sdr_scheduler`), `3` (`hybrid_scheduler`); offset do primeiro envio: 30
min. Move `category` para `follow-up` e reativa o bot, igual ao fluxo manual.

**Ordem commit → create_job:** o *scan* chama `create_job()` (fila `pregenerate`) sempre
depois do `conn.commit()` da própria transação — `create_job()` abre a sua própria
conexão SQLite, e chamá-lo antes do commit causa `database is locked`.

---

## Check-in Automático de Cliente Inativo (`client_checkin`)

Cliente já convertido (`category='client-list'`) sem sessão/contacto há N dias recebe
um check-in automático de relacionamento pós-venda — sem pressão de venda, sem reabrir
qualificação. Restrito a `agent_1`/`agent_3`; Agent 2 (`closer_agressivo`) fica fora —
seu bot não passa pelo mesmo side-effect de desactivação ao entrar em `closing`/
`client-list` (ver [`agents.md`](agents.md), "Toggle de Bot por Lead").

**Configuração no AI Profile** (ver [`agents.md`](agents.md)):
| Campo | Default | Descrição |
|---|---|---|
| `followup_checkin_auto_trigger_enabled` | `false` | Liga o check-in automático |
| `followup_checkin_inactivity_days` | `30` | Dias de inatividade para disparar |
| `followup_checkin_instructions` | `null` | Texto livre injectado no prompt da variante `client_checkin` |

**Função:** `scan_inactive_clients_for_checkin()` (`followup_reconciler.py`), chamada a cada ciclo do `_reconciler_loop()`.

**Elegibilidade:**
- `category = 'client-list'`, `is_playground = 0`, `agent_type IN ('agent_1', 'agent_3')`
- Sem contrato de follow-up `active`/`scheduled`
- Sinal de inatividade = `MAX(última appointment.start_at não cancelada, última mensagem inbound, leads.lastMovement)` ≥ `followup_checkin_inactivity_days`
- Fora do cooldown: mesma coluna `leads.followup_auto_trigger_last_fired_at` do disparo
  acima (`client-list` e `apresentation`/`agendamento` são mutuamente exclusivos para o
  mesmo lead, sem conflito de uso)
- **Sem** filtro de `bot_disabled` (cliente em `client-list` normalmente já está
  desligado) e **sem** guardrail de qualificação (o cliente já comprou)

**`start_client_checkin_followup()`** (`followup_state.py`): cria o contrato com
`followup_variant="client_checkin"`, `followup_goal="checkin"`, `max_attempts=2`,
`trigger="auto_inactivity"`, offset do primeiro envio 30 min. **Não** move `category`
(permanece `client-list` — evita confundir o Kanban de vendas com um cliente já
convertido "voltando"). Reativa o bot (`bot_disabled=0`, `bot_disabled_reason=NULL`)
porque o repouso normal de `client-list` é bot desligado.

**Re-desativação ao encerrar:** `_maybe_redisable_bot_after_checkin_close()` devolve o
bot a `bot_disabled=1`/`bot_disabled_reason="category_checkin_closed"` quando o
contrato fecha sem conversa activa e o lead ainda está em `client-list`. Chamado em
`stop_followup()` (para todo `stop_reason` exceto `inbound_reply`/`handoff_human`), no
branch `max_attempts_reached` de `progress_followup_after_auto_send()`, e em
`cancel_followup_manually()`.

**Personalização do prompt:** branch dedicado `client_checkin` em
`_build_child_prompt_follow_up()` (`decision_engine.py`) — ver "Personalização das
Mensagens de Follow-Up" abaixo.

---

## Controlo Manual (Pause / Resume / Cancel)

**Rotas** em `backend-crm/routes/leads.py`:

| Rota | Status resultante | Notas |
|---|---|---|
| `POST /api/leads/{id}/followup/pause` | `manually_paused` | Cancela jobs pendentes; preserva `attempts` e posição na cadência |
| `POST /api/leads/{id}/followup/resume` | `active` | A partir de `manually_paused` ou `paused`. Exige plano com follow-up e bot ligado (409 se desligado; nunca o religa) |
| `POST /api/leads/{id}/followup/cancel` | `closed` | Cancela jobs pendentes; `stop_reason = manual_cancel`; irreversível |

**Distinção de status:**
- `paused` — auto-pausado: lead respondeu (`inbound_reply`) ou bot desligado (`handoff_human`)
- `manually_paused` — pausado pelo operador, ou iniciado sem envios (`stop_reason = "register_only"`)

**Data ao retomar (`_resolve_resume_at`):** com N envios feitos, usa o intervalo a seguir ao N-ésimo; sem envios, o offset do primeiro; com cadência mais curta que `max_attempts`, repete o último intervalo. Grava sempre uma data: o reconciliador ignora contratos sem `next_followup_at`.

**Mensagem ao retomar de `paused`:** `scheduled_message` é descartada (o executor enviá-la-ia tal como está, escrita antes da resposta). Sem mensagem guardada, a rota enfileira `whatsapp.followup.pregenerate` depois do `commit`.

**Cancelamento de jobs pendentes (`_cancel_pending_jobs_for_lead`):** ao pausar/cancelar,
qualquer job `pending` guardado em `followup_reconcile_guard` para o lead é marcado
`status='completed'` com `result={"skipped": true, "reason": "followup_paused_or_cancelled"}`
— **nunca** `status='cancelled'` (valor fora do `CHECK` da tabela `jobs`, que só aceita
`pending/in_progress/completed/failed`; usar um valor fora do enum derruba a transação
inteira com `IntegrityError`). Mesmo padrão de `jobs_service.py::cancel_pending_appointment_jobs`.

---

## Job type de pré-geração

`whatsapp.followup.pregenerate` — criado em três momentos:
1. No `start-followup` com envios, para pré-aquecer a primeira mensagem
2. Após cada tick enviado (`progress_followup_after_auto_send`), para a próxima tentativa
3. Ao retomar sem mensagem guardada

Processado pelo executor em `backend-crm/routes/executor.py` juntamente com `whatsapp.followup.tick`.

---

## Página Follow-ups (UI)

`frontend-crm/src/pages/FollowUpCenter.tsx` compõe; os blocos ficam em `components/followups/` e as regras, em funções
puras, em `lib/followups.ts`. Lista os leads com estado diferente de `closed` (o estado vem do contrato quando a
coluna está vazia) em `category=follow-up`, mais os que saem noutras colunas: `cart_recovery` em `apresentation` ou
`closing` e `client_checkin` em `client-list`. Nesses, o painel mostra "No Kanban" com o nome da coluna
(`otherColumnText`, a partir de `KANBAN_COLUMNS`).

Cada lead cai numa **situação**, que decide o grupo, a frase e a ação da linha:

| Situação | Quando | Grupo | Ação |
|---|---|---|---|
| `replied` | `paused` por resposta | Precisam de atenção | Ver resposta |
| `late` | Data passada há mais de 10 min | Precisam de atenção | Ver mensagem |
| `no-date` | Ativo sem `next_followup_at` | Precisam de atenção | Reprogramar (pausa e retoma) |
| `sending`, `scheduled` | Data passada há até 10 min, ou futura | Programados, por dia | Editar (não em `sending`) |
| `paused` | `manually_paused` | Parados | Retomar |
| `registered` | `manually_paused` com `stop_reason = "register_only"` | Parados | Começar envios (retomar) |
| `bot-off`, `bot-back-on` | Bot desligado; parou por isso e já está ligado | Parados | Abrir contato; Retomar |
| `not-started` | Sem contrato, Agente 1 ou 3 | Parados | Iniciar follow-up (`FollowUpTransitionModal`) |
| `waiting-link`, `unknown-agent` | Sem contrato, Agente 2 ou agente desconhecido | Parados | Nenhuma; Abrir contato |

- **O bot desligado ganha à data:** com `bot_disabled` o reconciliador salta o envio, também na pausa geral.
- **A data é a da coluna** `leads.next_followup_at`: o reconciliador adia-a sem mexer no contrato.
- **Etiqueta só quando se sabe:** `outcome` indicado no formulário, ou variante `cart_recovery`/`client_checkin`.
- **Resposta na linha:** `last_reply` da lista (`services/followup_replies.py`), só para quem parou por responder.
- **O painel mostra só mensagens do contato:** das do agente fica guardada apenas a primeira parte do envio
  (`_split_message_by_punctuation`).
- **Só encerrar pede confirmação.** Retomar não religa o bot: com ele desligado, a linha abre o contato.
- **Agente sem `agent_type`:** vem do perfil da conta (`utils/agentType.ts`, partilhado com o Kanban).
- **`?leadId=`** abre o painel uma vez e é removido do endereço; sem follow-up em andamento, a página avisa.
  `/follow-ups/:leadId/edit`, o endereço da antiga página de edição, leva para aí.

**Editar a mensagem** (`components/followups/MessageEditor.tsx`), no painel, em `scheduled` e `late`:
- Salvar grava `scheduled_message` com `edited_by_user`: a pré-geração deixa de escrever por cima.
- "Pedir outra ao agente" (`POST /followup/regenerate`) só preenche o campo; `generated: false` = texto padrão.
- **Texto que já não serve:** a lista atualiza-se durante a edição. Se a mensagem saiu (`attempts` mudou), está a
  sair ou os envios pararam, o texto fica no campo mas não se salva (`editBlockReason`).
- **Sem anexos:** o envio programado só lê o texto. Os anexos gravados antes ficam no contrato sem efeito; o
  `app.py` continua a servir `/api/followup-media/` para não partir ligações antigas.
- **Sem variáveis:** nada troca `{{nome_lead}}` e afins. Com `{{ }}` não se salva (botão desativado; o `PUT`
  responde 422, `followup_state.has_placeholder`), e uma mensagem já guardada assim não sai: o executor usa a que
  o agente escreve no mesmo tick (`_PLACEHOLDER_RE` em `runners/whatsapp.py`). O painel avisa nos dois casos.
- Fechar com texto por salvar pede confirmação.

**Endpoints de suporte:**
- `GET /api/leads/followups/active` — a lista da página
- `PUT /api/leads/{id}/followup/scheduled-message`, `POST /api/leads/{id}/followup/regenerate` — editar no painel

---

## Qualificação no card (guardrail de transição)

**Arquivo:** `frontend-crm/src/components/LeadCardDialog.tsx`

Secção "Critérios de qualificação", na coluna principal do modal — carrega campos do AI Profile e valores já capturados pelo agente:
- Selo **"N pendentes"** / **"Completo"** ao lado do título
- Botão **"Preencher"** quando há obrigatórios em falta (senão "Editar"); edição inline com "Salvar critérios" próprio
- O operador pode preencher campos em falta directamente no card, antes de iniciar o follow-up

O mesmo modal tem a secção **Follow-up** quando o lead tem `followup_contract`: estado (Ativo, Pausado, Pausado por você, Só registrado, Encerrado), variante, "X de Y mensagens enviadas", "Última enviada", "Próxima" (só se ativo), motivo da parada e as últimas 5 mensagens com o autor (Lead ou Enviada). As horas usam `parseUtcTimestamp` + `formatAppointmentLabel` no fuso do negócio, como a página Follow-ups; "Ver em Follow-ups" abre `/follow-ups?leadId=<id>`.

O guardrail está no backend em ambos os pontos de entrada (`start-followup` e Kanban drag). Se a qualificação estiver incompleta, o `LeadsContext` exibe toast actionable apontando para esta secção.

---

## Personalização das Mensagens de Follow-Up

O prompt da Filha Follow-up (`_build_child_prompt_follow_up()` em `decision_engine.py`) tem 3 camadas de personalização por variante, em ordem de prioridade crescente:

```
[ABERTURA OBRIGATÓRIA — saudação calorosa e contextual]   ← hardcoded, default
[instrução hardcoded da variante]
[_goal_rule — por followup_goal, se configurado]           ← AI Profile
[_variant_operator_block — texto livre do operador]        ← AI Profile
[regras gerais de modo]
...
[custom_instructions — global]                             ← AI Profile
```

### Abertura calorosa (default para todos os agentes)

Todos os `variant_rule` têm instrução `ABERTURA OBRIGATÓRIA` que força uma saudação contextual antes de qualquer conteúdo comercial. `sdr_scheduler` e `hybrid_scheduler` sempre abrem com saudação; `cart_recovery` tentativa 1 abre com saudação, tentativas 2 e 3 são directas (urgência justifica).

### Campos configuráveis do AI Profile por variante

| Campo | Variante | O que faz |
|---|---|---|
| `followup_sdr_instructions` | `sdr_scheduler` | Texto livre injectado após a instrução hardcoded da variante |
| `followup_recovery_instructions` | `cart_recovery` | Texto livre injectado após a instrução hardcoded da variante |
| `followup_postsession_instructions` | `hybrid_scheduler` | Texto livre injectado após a instrução hardcoded da variante |
| `followup_goal_instructions` | `sdr_scheduler` | Dict por `followup_goal` — instrução específica para o goal activo |
| `cart_recovery_attempt_instructions` | `cart_recovery` | Lista de 3 strings — sobrescreve instrução hardcoded da tentativa correspondente |
| `followup_outcome_instructions` | `hybrid_scheduler` | Dict por `outcome` — sobrescreve instrução hardcoded do outcome correspondente |
| `followup_checkin_instructions` | `client_checkin` | Texto livre injectado após a instrução hardcoded da variante |

**Fallback:** quando o campo não está configurado ou a chave não existe, o comportamento hardcoded é mantido inalterado.

### Instruções hardcoded por variante (defaults)

**`sdr_scheduler`:** follow-up consultivo pós-reunião — reforçar valor, síntese do contexto, próximo passo.

**`cart_recovery` por tentativa:**
- T1: lembrete neutro — pedido reservado, sem pressão
- T2: benefício + objeção mais comum do nicho
- T3: urgência máxima — oferta expira, CTA directo

**`hybrid_scheduler` por outcome:**
- `interested_not_closed`: retomar contexto, remover objeção, propor nova data
- `reschedule_needed`: oferecer 2-3 horários, pergunta fechada
- `converted`: onboarding/boas-vindas, confirmar próximo passo

**`client_checkin`:** check-in de relacionamento pós-venda — abertura calorosa de quem
já é cliente, sem pressão de venda; objetivo único é perguntar como está e propor
agendar a próxima sessão (2-3 horários directos na mensagem, sem mudar de categoria);
nunca reabre qualificação antiga nem trata como lead novo.

---

## Arquivos críticos

| Arquivo | Responsabilidade |
|---|---|
| `frontend-crm/src/components/KanbanBoard.tsx` | Gatilho do popup na mudança de coluna |
| `frontend-crm/src/components/FollowUpTransitionModal.tsx` | Modal com campos dinâmicos por agent_type |
| `frontend-crm/src/components/LeadCardDialog.tsx` | Secção Critérios de Qualificação |
| `frontend-crm/src/pages/FollowUpCenter.tsx`, `components/followups/`, `lib/followups.ts` | Página Follow-ups: grupos, linhas, painel, edição e acções |
| `backend-crm/services/followup_replies.py` | Última resposta do contato, para a lista da página |
| `backend-crm/routes/leads.py` | Endpoints: `start-followup`, pause, resume, cancel, active, stats, qualification-fields |
| `backend-crm/services/followup_state.py` | Máquina de estado: start, stop, pause, resume, cancel, progress, cart_recovery, auto_inactivity, client_checkin |
| `backend-crm/services/followup_reconciler.py` | Detecta vencimentos, guard de idempotência, circuit breaker, janela de horário, disparo automático de novos contratos (inatividade/check-in) |
| `backend-crm/app.py` | `_reconciler_loop()` — loop asyncio no lifespan |
| `backend-crm/services/followup_channel_context.py` | Resolve a instância (`instance_id`/`provider`, pela ligação do utilizador) e o destino (`leads.phone` do contacto, nunca o número da ligação) de follow-up, pré-geração, check-in e lembrete |
| `backend-crm/services/agent_type.py` | Mapeamento template_key → agent_type |
| `backend-crm/services/lead_category_policy.py` | Side-effects de categoria (inclui parar follow-up) |
| `backend-crm/services/whatsapp_inbound/inbound_handler.py` | Para follow-up quando lead responde |
| `backend-executors/app/workers/whatsapp_worker.py` | Worker polling |
| `backend-executors/app/runners/whatsapp.py` | Executa job: contexto → LLM → WhatsApp |
| `backend-executors/app/services/decision_engine.py` | Motor de decisão + prompt de follow-up |
