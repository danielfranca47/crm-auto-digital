# Pipeline de Fases por Tipo de Agente

## Visão geral

O pipeline de vendas tem três fases comuns a todos os agentes: **Qualification → Presentation → Closing**. Para os templates de agendamento (`sdr_padrao`, `hybrid_scheduler` — `_SCHEDULING_AGENT_TEMPLATES`), existem duas fases intermédias entre Presentation e Closing: **Pré-agendamento → Agendamento** (e "Closing" fica desactivado por design — ver secção própria abaixo). A transição entre fases é controlada por guardrails no `backend-executors` e persistida via `backend-crm`. O comportamento do LLM em cada fase vem de uma "LLM Filha" especializada.

---

## Campos do AI Profile que chegam ao LLM

Prompt construído em `backend-executors/app/services/decision_engine.py`:

| Campo | Status | Observação |
|-------|:---:|---|
| `brand_name` | ✅ | Sempre |
| `tone_of_voice` | ✅ | Sempre |
| `niche` | ✅ | Sempre |
| `target_audience` | ✅ | Sempre |
| `offer_description` | ✅ | Sempre |
| `goals` | ✅ | Sempre |
| `custom_instructions` | ✅ | Sempre |
| `agent_mode` (normalizado) | ✅ | consultivo/agenda/direto |
| `offer_pack` (resumo) | ✅ | Via `_build_offer_pack_summary()` |
| `identity_mode` | ✅ | Sempre |
| `handoff_policy` | ✅ | Sempre |
| `handoff_custom_text` | ✅ | Sempre |
| `presentation_variant` | ✅ | Resolvido no orchestrator |
| `followup_cadence` | ⚠️ | Usado no followup_state, não no prompt de qualificação/apresentação |
| `hybrid_flow_style` | ⚠️ | Campo existe, execução parcial no decision_engine |
| `qualification_questions` | ❌ | Não existe — hardcoded em `ai_playbooks/__init__.py` |
| `lead_origin` (computado) | ✅ | `_classify_lead_origin()` no orchestrator: `"outbound"` só quando `lead.origin` (após trim/lower) é exatamente `"outbound"`; qualquer outro valor — incluindo canais reais como `whatsapp_inbound`, `Formulário Website`, `Manual`, `Planilha` — é `"inbound"` por default seguro |
| `origin_inbound_opener` / `origin_outbound_opener` | ✅ | Injectado no início do prompt das Filhas consoante `lead_origin` |

`leads.acquisition_channel` (canal de marketing — Facebook Ads, Indicação, Website...) é um campo
separado, de texto livre, preenchido na criação/edição manual do lead. Não é lido por
`orchestrator.py` nem por `decision_engine.py` — só `leads.origin` afeta o comportamento da IA.

---

## Backfill manual de interação passada (bypass de saudação forçada)

Endpoint `POST /api/leads/{lead_id}/interactions/backfill` (`backend-crm/routes/leads.py`)
permite ao operador pré-cadastrar um histórico de conversa (pares lead/operador)
que aconteceu fora do pipeline automatizado, antes do primeiro contacto real via
WhatsApp — caso de uso principal: lead que já trocou mensagens com o operador
humano antes de o agente de IA ser ligado para aquele número.

**Guardrail:** só aceite em leads sem nenhuma mensagem (`SELECT COUNT(*) FROM
messages WHERE lead_id = ?`) — `409` se já houver histórico, para não corromper
uma conversa real em andamento. A checagem e os `INSERT`s seguintes correm
dentro da mesma transação `BEGIN IMMEDIATE` (mesmo padrão usado em
`claim_job_internal` em `routes/executor.py` e `fetch_next_job` em
`services/jobs_service.py`), serializando chamadas concorrentes para o mesmo
`lead_id`: a segunda só adquire a transação depois da primeira commitar, e
nesse ponto já enxerga o histórico gravado e cai no `409` em vez de escrever
por cima. Payload `BackfillInteractionsPayload.turns` (`BackfillTurn`, 1–40
itens), cada turno com `sender` (`"lead"|"me"`), `body` (1–4000 caracteres) e
`occurred_at` opcional.

**Gravação:** cada turno insere uma linha em `messages` (`model='inbound'` se
`sender='lead'`, `'outbound'` se `sender='me'`) — mesmo contrato de `model`
produzido pelo pipeline real, exigido por `_enforce_greeting_first` (ver
"Estágio de aquecimento" em Presentation, abaixo). Quando `occurred_at` está
ausente, o timestamp é gerado artificialmente a partir de `utcnow()`,
incrementando 1s por turno, sempre no passado, para preservar a ordem
cronológica. Cada turno também grava uma linha em `prospection_logs`
(`action='manual_backfill'`) para auditoria.

**Efeito no guardrail de saudação:** `get_recent_history()`
(`backend-crm/services/ai_orchestrator/history.py`) lê a mesma tabela
`messages` sem distinguir origem manual de real — depois do backfill,
`outbound_count >= 1`, então `_enforce_greeting_first()`
(`backend-executors/app/services/decision_engine.py`) deixa de forçar
`route_to="recepcao"` no primeiro turno real do lead.

**UI:** `frontend-crm/src/components/LeadCardDialog.tsx`, secção "Registrar
conversa anterior", a última da coluna principal do modal — visível apenas quando o
lead ainda não tem nenhuma mensagem (`hasExistingMessages`, resolvido via
`api.assistenteIA.mensagens(leadId, true)`); some do dialog depois de salvar
com sucesso. Cada mensagem tem um seletor Lead/Eu e o texto; "Adicionar mensagem"
acrescenta uma linha e o ícone de lixo remove-a.

**Fora do escopo:** não extrai qualificação automaticamente do texto do
backfill — os campos de "Critérios de Qualificação" continuam 100% manuais.

---

## Qualification

### Implementado (comum a todos os agentes)

- Campos obrigatórios — `backend-crm/services/qualification_guardrails.py` (`required_fields_for_mode`) e `backend-executors/app/contracts/qualification_contract.py`:
  - Fonte única: `ai_profile.qualification_required_fields`. Sem configuração = lista vazia = nenhum campo obrigatório (não há mínimos fixos por `agent_mode`)
  - Ao criar um AI Profile, o backend-core sugere uma lista inicial editável por modo (`_DEFAULT_QUAL_FIELDS`, `backend-core/app/api/ai_profiles.py`); cada campo em `qualification_fields` tem `mode: "required"|"optional"` — só os `required` entram em `missing_fields`
- Bloqueio de avanço: HTTP 409 se campos faltantes — `backend-crm/routes/leads.py`
- Extração heurística de campos por regex/keywords — `backend-executors/app/contracts/qualification_contract.py`
- Persistência em `lead_qualification_state` com histórico de perguntas (max 3/campo) —
  `upsert_qualification_state()` (`backend-crm/services/qualification_state.py`) lê e
  grava dentro da mesma transação `BEGIN IMMEDIATE` (mesmo padrão de `claim_job_internal`/
  `fetch_next_job` — ver "Backfill manual" acima), eliminando lost-update entre a extração
  automática do bot e a edição manual do card para o mesmo lead
- Evitar repetição de perguntas via SequenceMatcher

**`missing_fields` é o único sinal que decide se a LLM Mãe entra em qualification** — está
escrito literalmente no prompt dela (`_build_mother_prompt`, `decision_engine.py`: "se
missing_fields não estiver vazio... route_to DEVE ser qualification"). Um perfil sem nenhum
campo `required` (só `optional`/custom) nunca aciona a entrada automática em qualification
para uma pergunta comercial direta, independentemente do score configurado (ver "Gate de
score" abaixo, que só actua depois de o lead já estar em qualification).

### Extração de respostas — `field_extractor.py` (LLM dedicada)

`backend-executors/app/services/field_extractor.py::extract_fields_llm()` é uma chamada LLM
isolada (não é a Mãe nem uma Filha) que interpreta a resposta do lead e preenche
`lead_qualification_state.data_json`.

- **Campos capturados:** união de `required_fields` + todos os campos activos de
  `qualification_fields` (`optional`/custom incluídos) — `_get_active_fields_for_extraction()`
  em `decision_engine.py`. Um campo `optional` respondido é salvo e aparece no card do lead,
  mas nunca entra em `missing_fields` nem bloqueia avanço sozinho.
- **Pergunta real no prompt:** `_field_questions()` injecta o texto de `question`/`label`
  configurado de cada campo — sem isso, a LLM via só o nome da chave (ex.:
  `custom_pergunta_de_endereco`) e associava qualquer texto tematicamente próximo à pergunta.
- **Filtro de confiança (fail-closed):** `extracted` só é aceito se
  `confidence[key] >= threshold` — chave sem `confidence` numérica é tratada como reprovada.
  Sem este filtro, uma menção tangencial ao produto podia ser interpretada como resposta a
  qualquer pergunta aberta.
- **Tolerância configurável:** `ai_profile.qualification_extraction_tolerance`
  (`"flexivel"|"equilibrado"|"rigoroso"`, default `"equilibrado"`) resolve os thresholds via
  `_TOLERANCE_THRESHOLDS`/`_resolve_tolerance()`. `"equilibrado"` (0.4 campos do perfil / 0.6
  campos de contexto padrão) é o comportamento histórico em produção. `"flexivel"` baixa os
  thresholds e afrouxa os enums fechados (`decision_role`, `urgency` → aceitam texto livre em
  vez de só os valores do enum) via `_loosen_enum_schema()`. `"rigoroso"` sobe os thresholds.

### Gate de score — `qualification_guardrails.py`

`ai_profile.qualification_score_threshold` (score mínimo dos "4Ps" — `decision_role`,
`urgency`, `budget_or_price_acceptance`, `availability_window`, calculado em
`backend-crm/services/qualification_state.py::compute_4p_scores()`) é aplicado em dois
caminhos:

- **Manual** — `can_advance_from_qualification()`, usado no drag do Kanban
  (`routes/leads.py`) e no `PATCH /api/leads/{id}`. Verifica campos obrigatórios **e** score.
- **Automático (bot)** — `can_advance_score_gate()`, chamado antes de mover um lead para fora
  de `qualification` em `jobs_service.apply_suggested_category()` (WhatsApp real) e em
  `routes/playground.py` (antes de `_update_lead_category()`, incluindo a 2ª chamada síncrona
  da "saudação composta"). Só verifica score — campos obrigatórios já são aplicados antes disso
  por `decision_engine.py`, então não repete essa checagem (decisão de "audit: Fase 5 — isolar
  guardrail de qualificação", commit `511d9c9`). `QUALIFICATION_GATED_CATEGORIES =
  {"apresentation", "pre-agendamento", "agendamento", "follow-up", "closing"}`.

**Limitação conhecida:** o score só pontua as 4 chaves clássicas acima
(`_4P_SCORABLE_KEYS`). Um perfil sem nenhuma dessas chaves **activa** em
`qualification_fields` — ausente, ou presente só com `mode: "off"` — pula o gate de
score inteiramente (`_score_below_threshold` retorna `True` sem checar nada). Campos
`mode: "off"` não contam como "configurados" para este efeito propositalmente: como o
bot nunca pergunta um campo desligado, o score dessa chave nunca sairia de 0, travando
o lead para sempre em `qualification` se o gate continuasse activo. Ver
`docs/plans/qualificacao-score-generalizado-melhorias-futuras.md` para o desenho de
generalização a campos custom (não implementado).

O trace do Playground (`DecisionTrace`) expõe `required_fields`, `missing_fields`,
`qualification_total_score`, `qualification_score_threshold`,
`qualification_advance_blocked` e `qualification_advance_blocked_reason` — ver
[`playground-parity.md`](playground-parity.md).

### Guardrails anti-loop

**Regra 1 — `missing_fields == [] → nunca ask_qualification`**
- Cobertura: parcial. Quando `route_to=qualification` e `missing_fields` vazio e `lead_current_category=qualification`, há auto-promoção para `apresentation`.
- Gap: se a categoria atual já estiver fora de qualification, a trava não dispara.
- Desde `sales-flow-fase-pendente-guardrail.md`: a auto-promoção também exige
  `not _phase_pending_sequential_triggers("p1", ...)` — se houver um gatilho sequencial
  (`kw_trigger`/`intent_trigger` com `fire_once`) configurado em p1 que ainda não disparou, a
  promoção não acontece mesmo com `missing_fields` vazio (ver `sales-flow.md`, "Guardrail de
  gatilhos pendentes bloqueia avanço automático de fase").

**Regra 2 — campo já preenchido não é reperguntado**
- Cobertura: boa. `missing_fields` = `required_fields - filled_fields`; o campo `current_field` aponta para `missing[0]`, então campos preenchidos saem da fila.
- Gap: sem sanitizer rígido que bloqueie se o LLM "desobedecer" a instrução.

**Regra 3 — após promoção, não volta para qualification**
- Cobertura: completa. No início de `decide()`, quando `mother_decision.route_to=="qualification"` (e não é um tick de follow-up), verifica se a categoria actual do lead já é uma fase posterior (`apresentation`/`pre-agendamento`/`agendamento`/`follow-up`/`closing`) ou se não há `missing_fields` — nesse caso força `route_for_child="apresentation"` independentemente do que a Mãe decidiu (`decision_trace.anti_loop_rule3_applied=True`, log `event=qualification_anti_loop_rule3`).
- Este mecanismo **não usa palavras-chave/texto livre** — decide só por estado (categoria actual + missing_fields). Um override por palavras-chave em português que partilhava este mesmo bloco condicional (sobrescrevia para `pre-agendamento`/`agendamento` quando o texto batia com uma lista de termos de agendamento) foi removido por ser frágil e acoplado a nicho/idioma — a homologação de categoria (abaixo) já cobre o mesmo caso de forma estrutural.
- O ramo "categoria já é fase posterior" (`is_upper_stage`) promove incondicionalmente — não
  é gateado por gatilhos pendentes de p1 (o lead já não está saindo de p1 agora). Só o ramo
  "`missing_fields` vazio" exige `not _phase_pending_sequential_triggers("p1", ...)`.

**Localização:** `backend-executors/app/services/decision_engine.py` — funções `compose_decision_output` e `decide`.

### LLM Filha de Qualification

- Prompt: `_build_child_prompt_qualification` em `decision_engine.py`
- Instrução: gerar 1 pergunta por turno; não agendar reunião; usar `tone_of_voice`, `brand_name`, `niche`
- **Perguntas configuráveis via `qualification_fields`** — quando presentes no AI Profile, substituem os defaults hardcoded. Cada campo tem `question` (pergunta direta), `passive_hint` (captura silenciosa), `qualify_if` e `disqualify_if` (critérios opcionais de qualificação/desqualificação)
- **Abertura de qualificação (`qual_opener`):** bloco especial de tipo `orientacao` com flag `qual_opener: true` na fase p1 do `sales_flow`. Quando presente e `asked_questions_json` está vazio, injeta instrução de abertura antes da primeira pergunta (ex: "Posso te fazer algumas perguntas rápidas?"). Condição de activação: `qualification_fields` com pelo menos 1 campo ativo + `response_style="active"` + primeira mensagem da fase
- **Reação contextual (`_natural_reaction_block`):** instrução injectada quando `response_style="active"` e há `qualification_fields` activos — orienta o LLM a comentar brevemente sobre a resposta do lead antes de avançar para a próxima pergunta, usando `qualify_if`/`disqualify_if` para calibrar o tom (conexão vs. compreensão breve)

### Edição manual da qualificação

A secção "Critérios de qualificação" no `LeadCardDialog` (coluna principal, depois da Agenda e do Follow-up) permite editar manualmente os campos de qualificação capturados pela IA:
- **Fonte:** `GET /api/leads/{lead_id}/qualification-fields` — lê `lead_qualification_state.data_json`
- **Edição:** `PATCH /api/leads/{lead_id}/qualification-fields` — atualiza campos individualmente. O botão chama-se "Preencher" quando há obrigatórios em falta e "Editar" quando não há; grava com "Salvar critérios"
- Selo "N pendentes" (ponto amarelo) indica `required_fields` sem valor; selo "Completo" (ponto verde) quando todos preenchidos. Os obrigatórios levam `*`, e a descrição da secção explica que são precisos para avançar o lead no Kanban
- A secção renderiza apenas quando o AI Profile tem `qualification_fields` configurados
- **Auto-refresh:** enquanto o dialog está aberto, os campos são rebuscados a cada 15s
  (`setInterval`), pausado enquanto o operador está editando (`isEditingQualif=true`) —
  reflete extrações feitas pelo bot em segundo plano sem precisar fechar/reabrir o dialog

---

## Presentation

### Implementado (comum a todos os agentes)

- Variantes `"sales"` e `"scheduler"` resolvidas no orchestrator
- `offer_pack` injetado no prompt via `_build_offer_pack_summary()`
- Guardrail de reversão: modo agenda sem horário volta para qualification
- `hybrid_flow_style` definido no AI Profile (`offer_then_schedule` / `schedule_then_offer`) — campo existe, branches no decision_engine parcialmente implementados

### LLM Filha de Presentation

- Prompt: `_build_child_prompt_apresentation` em `decision_engine.py`
- Instrução: lidar com agendamento (pedir dia/horário, confirmar, reagendar, enviar link)
- Para SDR: confirma horário e indica que enviará link; para closer: mantém postura de avanço comercial

### Estágio de aquecimento e `appointment_mode` (só `hybrid_scheduler`)

Restrito a `template_key="hybrid_scheduler"`. Controlado pelo campo `appointment_mode`
do AI Profile (coluna de topo — ver [`agents.md`](agents.md)):

- **`"exploratory"`** (padrão): sessão sem compromisso de compra — aquece e propõe
  a sessão directamente.
- **`"commercial"`**: injeta um bloco "MODO COMERCIAL" no prompt — prova social,
  TABELA DE SERVIÇOS/PREÇOS (`knowledge_items["service_pricing_table"]`, pode haver
  mais de uma tabela — ver [`knowledge-base.md`](knowledge-base.md)), objeções,
  diferenciais, condição especial e política de pagamento (sempre presencial — nunca
  link de checkout). Objectivo: obter o compromisso verbal com um serviço/pacote
  específico antes de propor o agendamento.

**Gate de disparo (`_auto_promoted_from_qual`):** o bloco de aquecimento (comercial
ou exploratório) só é injectado no turno em que a qualificação é dada como concluída
e a apresentação é alcançada — não em todos os turnos de apresentation. Dispara
quando `missing_fields` está vazio **e** `mother_decision.route_to` é um dos dois
caminhos que levam a essa transição:
1. `"qualification"` — caminho directo: a Mãe roteou para qualification, mas já não
   há campos em falta (Regra 3 anti-loop promove para apresentation).

Quando a 1ª mensagem do lead já chega completa (nome + interesse + pedido de serviço),
`_enforce_greeting_first()` força `route_to="recepcao"` nesse turno (saudação é sempre
obrigatória no 1º contacto) — a Filha Recepção só cumprimenta e extrai o pedido pendente,
que é reencaminhado como um novo turno (ver "Saudação composta" em
[`llm-architecture.md`](llm-architecture.md)). O bloco de aquecimento não dispara no turno
da saudação; dispara no turno seguinte (o pedido reencaminhado), pelo caminho 1 acima, se
essa mensagem já trouxer campos suficientes para a Mãe rotear `"qualification"` com
`missing_fields` vazio.

Fora desses dois caminhos (ex.: lead já está em apresentation há vários turnos e a
Mãe devolve `route_to="apresentation"` directamente), o bloco de aquecimento não é
reinjectado — é um aquecimento de transição única, não recorrente.

**Conhecimento comercial fora do turno único:** a sequência proativa de
aquecimento (prova social + apresentação completa da tabela) não repete, mas o
conteúdo das mesmas 6 categorias comerciais (`service_pricing_table`,
`commercial_objections`, `service_differentials`, `active_promotion`,
`payment_policy`, `pre_commitment_faq`) continua disponível à Filha em qualquer
turno, pelo bloco único de referência (`knowledge_reference`, ver
[`knowledge-base.md`](knowledge-base.md#base-de-conhecimento-de-referência--knowledge_reference)).
No turno de aquecimento, essas categorias saem do bloco de referência
(`_COMMERCIAL_INJECTION_CATEGORIES`) para não repetir o que o "MODO COMERCIAL" já
mostra. Nos turnos seguintes do modo comercial fica só a regra de modo "pagamento
sempre presencial, sem link de checkout".

---

## Pré-agendamento e Agendamento (só `_SCHEDULING_AGENT_TEMPLATES`)

Fases intermédias entre Presentation e Closing, usadas só por `sdr_padrao` e `hybrid_scheduler`. Não existem para outros templates — um lead fora destes templates nunca tem `category` nestes valores.

### Pré-agendamento

- Prompt: `_build_child_prompt_pre_agendamento` em `decision_engine.py`
- Distingue intenção **tentativa** ("vou ver", "semana que vem" → fica em pré-agendamento, negocia) de intenção **firme** (dia+hora específicos)
- **Homologação automática para Agendamento:** quando a mensagem do lead já tem dia+hora específicos, a filha devolve `recommended_next_category="agendamento"`. `compose_decision_output()` lê esse campo e avança a categoria do lead directamente para `agendamento` no mesmo turno — sem isto, a filha tratava um pedido com horário já definido como interesse tentativo sem data (resposta sem sentido tipo "posso mandar mensagem amanhã para confirmar?").

### Agendamento

- Prompt: `_build_child_prompt_agendamento` em `decision_engine.py`
- Confirma o horário pedido contra `calendar_busy_slots` (conflitos reais) e a disponibilidade configurada no AI Profile
- Devolve `signals_structured.meeting_datetime_candidate` (data/hora exacta da reunião, ISO) — `meeting_scheduler.py` usa este campo como fonte primária (`event=meeting_datetime_source source=structured_candidate`); só cai no fallback heurístico de extracção por texto (`extract_start_at`, que usa o instante de execução como base e é impreciso) quando o candidato estruturado está ausente ou inválido (`event=meeting_datetime_candidate_invalid`)
- **Homologação directa:** quando `effective_route_to=="agendamento"`, `compose_decision_output()` força `suggested_category="agendamento"` directamente — ignora o clamp de salto único de `apply_mother_category_guardrails()` (que bloquearia, por exemplo, um salto de `apresentation` para `agendamento` sem passar por `pre-agendamento`). Sem isto, a categoria do lead ficava presa na fase anterior mesmo depois de uma confirmação real, e o gate `is_phase_entry` (ver [`llm-architecture.md`](llm-architecture.md)) nunca via a categoria alcançar `agendamento` — bloqueando a criação do appointment indefinidamente.
- **Estilo de oferta de horário (`scheduling_offer_style` no AI Profile — ver [`agents.md`](agents.md)):** controla a instrução de oferta de horário no prompt desta filha. Default `"offer_alternatives"` sempre propõe 2-3 horários concretos, mesmo quando o horário pedido pelo lead está livre (tática comercial deliberada de escassez). `"confirm_exact"` substitui essa instrução por uma regra de confirmação directa: se o horário pedido não constar em `calendar_busy_slots`, confirma sem oferecer alternativas — só propõe alternativas quando há conflito real ou o lead não especificou horário. Quando a agenda está completamente livre, o bloco `calendar_busy_slots` declara isso explicitamente em vez de ficar omitido do prompt — ver "Agenda vazia" em [`agenda.md`](agenda.md#calendar_busy_slots--a-ia-consulta-disponibilidade-real-antes-de-proporconfirmar-horário). Configurável na UI em "Camada de Apresentação" → secção "Disponibilidade de horários".

### Verificação do horário pedido (agenda + horário de atendimento)

Quando a mensagem do lead traz uma hora inequívoca, as filhas de Pré-agendamento, Agendamento e gestão pós-confirmação recebem, no **fim** do prompt, o bloco "VERIFICAÇÃO DO HORÁRIO PEDIDO" com um veredicto decidido em código (`_build_agenda_fact_block()` em `decision_engine.py`). Sem isto, com serviço + dia + hora na mesma mensagem, a LLM dizia "não está disponível" com a agenda vazia em ~metade dos casos — e, quando lhe foi pedido para conferir o horário de atendimento sozinha, errava a conta ao contrário (aceitava sessões que acabavam depois do fim).

1. **Horário pedido** (`requested_slot.find_requested_slot`): uma única hora na mensagem atual ("às 11h", "14h30", "15:00"; não contam durações como "de 1h" nem limites como "depois das 19h" / "a partir das"); o dia é a palavra de dia da mensagem atual ou, sem ela, o último dia falado na conversa (mesma leitura de `meeting_date_guard`); a duração é a dita pelo lead ("60 minutos", "de 1h30", "uma hora") ou `default_session_duration_minutes`. Sem hora inequívoca, ou no passado, não há bloco.
2. **Agenda**: `calendar_busy_slots` + `meeting_scheduler._has_conflict` (exclui compromissos do próprio lead). Colide → o bloco manda dizer que está ocupado e propor outro.
3. **Horário de atendimento** (`professional_hours.py`): o texto do perfil (`professional_availability`, quando existir, + `custom_instructions`) é convertido por uma chamada à LLM (`llm_service.generate_professional_hours`) numa tabela profissional → dia da semana → intervalos, com o fim = hora a que as sessões têm de acabar. Leitura por consenso, uma vez por texto diferente: 2 leituras em paralelo (`temperature=0`); se diferirem, uma 3.ª desempata e vale a tabela que coincide com outra (leitura falhada não conta). Só a tabela com acordo fica em cache em memória (por hash do texto); sem acordo fica sem tabela e a leitura repete-se na mensagem seguinte. Logs: `event=professional_hours_extracted` (tabela, `reads`, `agreed`) e, quando houve 3.ª leitura, `event=professional_hours_disagreement` com as três. `check()` diz se a sessão cabe (no profissional nomeado pelo lead, ou em qualquer um) e, se não cabe, o início mais próximo que cabe. Sem tabela (texto sem horários, leitura falhada), o bloco diz só "agenda livre" e pede à filha que confira o horário de atendimento.

Veredictos: **livre e cabe** → "aceite-o, sem oferecer outro horário nem dizer que está ocupado"; **fora** → "diga que está fora do horário de atendimento (com os horários desse dia) e proponha <início que cabe> com <profissional>"; **ocupado** → "diga que está ocupado e proponha <início que cabe> com <profissional>"; **dia sem atendimento / sem alternativa livre** → "proponha outro dia".

A alternativa de "fora" e de "ocupado" vem de `professional_hours.nearest_free_start()`: inícios de 15 em 15 min (mais o último possível) dentro dos intervalos desse dia do profissional nomeado (ou de qualquer um), a sessão inteira tem de caber e estar livre em `calendar_busy_slots` (`_has_conflict`, excluindo o próprio lead); escolhe o mais próximo da hora pedida, em empate o mais tarde. Sem tabela de horários, o caso "ocupado" mantém "proponha o horário livre mais próximo que caiba no horário de atendimento" (conta da filha).

Limite: um erro igual em duas leituras ficaria em cache até o texto mudar ou o processo reiniciar (cada processo — Playground e worker — tem a sua leitura) — o log mostra a tabela.

### Resolução de datas relativas e nomes de dia da semana

Duas camadas — a tabela ajuda a LLM a acertar; o guardrail de código garante que a data gravada é a do dia pedido.

1. **`tabela_de_dias` no prompt** (`_calendar_lookup_table_pt(tz_name=ai_profile.timezone)` em `decision_engine.py`), para as filhas de Presentation, Pré-agendamento, Agendamento e gestão pós-confirmação: hoje + 14 dias no fuso do perfil, uma linha por dia como `sexta-feira, 30/10 → 2026-10-30`, com `[hoje]`/`[amanhã]`/`[depois de amanhã]`. Sozinha não chega: com `gpt-4o-mini` a LLM escolhe bem o dia da semana mas completa a data de memória (ex.: "Dia: 28/10 (sexta-feira)", sendo 28/10 uma quarta).
2. **Guardrail `meeting_date_guard.py`** — `_apply_meeting_date_guard()` corre em `compose_decision_output()` e em `_decide_post_meeting_management()`, antes de `meeting_scheduler.py` ler `child_signals_structured`. A filha devolve, junto de `meeting_datetime_candidate`, `meeting_day_reference` (as palavras da conversa que identificam o dia: "amanhã", "sexta-feira", "30/10"); sem esse sinal, usa o dia da semana ou "amanhã/hoje" escrito junto da data em `message_text`. Conversão determinística: "hoje/amanhã/depois de amanhã" → hoje+0/1/2; dia da semana → a data do candidato se já cair nesse dia, senão a próxima ocorrência (amanhã…+7); `dd/mm` → essa data. Duas defesas contra o próprio sinal: um `dd/mm` só vale se o lead o escreveu (senão é a data calculada pela LLM, e vale a última palavra de dia do lead); e no turno de confirmação (`meeting_scheduled=true`) o dia tem de já ter sido falado na conversa (lead ou agente) — senão vale o último dia falado (ex.: o agente propôs só horários de terça, o lead disse "sim, confirmo", a LLM confirmou "quarta-feira"). Se não bater com o candidato, troca a data (mantém hora/offset) e reescreve a data e o dia da semana errados no texto, para o lead ver o mesmo dia que é gravado. Rasto em `decision_trace.meeting_date_guard`; log `event=meeting_date_corrected`. Sem referência reconhecível, nada muda.

Limites: a tabela cobre 14 dias; "terça da próxima semana" com a LLM a escrever uma terça errada é corrigido para a terça mais próxima.

Quando a Mãe dá `meeting_scheduled=true` e o lead **já estava** na fase (não é entrada — na entrada o `meeting_scheduler` adia a criação, gate M3), as filhas de Agendamento e Presentation (variante ≠ `scheduler`, que tem o "modo recibo") recebem, no fim do prompt, o bloco "MARCAÇÃO JÁ GRAVADA NESTE TURNO": a marcação é criada neste turno, por isso a resposta é a confirmação final no formato das instruções da conta — não um novo pedido de confirmação. Na entrada da fase o bloco não entra: a Filha pede confirmação e a marcação é criada no turno seguinte.

---

## Closing

### Implementado (comum a todos os agentes)

- Bot desabilitado ao entrar em closing para agentes de agenda (Agent 1, 3)
- Bot permanece ativo para Agent 2 (`presentation_variant = "sales"`)
- Parada de follow-up ao mover para `"client-list"`, `"prospect-refused"`, `"disqualified"`
- Appointments com outcomes (`completed`, `no_show`, `rescheduled`)
- Registro de temperatura pós-reunião via `FollowUpTransitionModal`

### LLM Filha de Closing

- Prompt: `_build_child_prompt_closing` em `decision_engine.py` (identidade da Filha, tom, modo e
  `presentation_variant`, resposta à saudação quando a Mãe indica `greet`) + blocos `orientacao` de p5 do
  Fluxo de Venda
- Na prática só o Agente 02 (`direto`) chega aqui com o bot ativo: os templates de agendamento têm closing
  desligado para o bot. Detalhe por agente em [`agentes/`](agentes/)

---

## Mapeamento de tipos de agente para fases

| `template_key` | Tipo de agente | Agente lógico |
|---|---|---|
| `sdr_padrao`, `consultor_especialista` | SDR/Scheduler | `agent_1` |
| `closer_agressivo` | Closer | `agent_2` |
| `hybrid_scheduler` | Híbrido agendador | `agent_3` |

### Agent 2 (closer_agressivo)
- Não entra no fluxo de follow-up automático (intencional)
- Bot permanece ativo em closing

### Agent 3 (hybrid_scheduler)
- Playbook específico ausente: cai no fallback `sdr_padrao` em `ai_playbooks/__init__.py`

### Agentes de agendamento (`sdr_padrao`, `hybrid_scheduler`) — "Closing" desativado por design

`_SCHEDULING_AGENT_TEMPLATES = {"sdr_padrao", "hybrid_scheduler"}` em `decision_engine.py`
agendam sessões/reuniões sem etapa comercial de fechamento — confirmar um
horário não é uma venda fechada. Nota: `sdr_padrao` partilha o agente lógico
`agent_1` com `consultor_especialista` na tabela acima, mas esta regra aplica-se
só a `sdr_padrao` (não a `consultor_especialista`, que não tem fases de
pré-agendamento/agendamento).

`_enforce_scheduling_agent_no_closing()` intercepta a decisão da Mãe antes de
`route_for_child`/`_is_sdr_escalate_closing()`: sempre que `route_to`/
`perceived_category` seria `"closing"` para um destes templates, redireciona
para a categoria atual (se já em `agendamento`/`pre-agendamento`) ou
`apresentation`. Reativar "closing" para negociação de pacotes/recorrência em
follow-up é melhoria futura, ainda não implementada.

---

## Camada 7 — Fluxo de Venda

O Fluxo de Venda permite configurar comportamentos determinísticos por fase via blocos tipados. Corre **antes da construção do prompt filho** em cada job processado.

**Função:** `_evaluate_sales_flow_phases(context, effective_route_to, message_text)` em `decision_engine.py`

Três efeitos produzidos:
1. **`prompt_injections`** — blocos `orientacao` são injectados como instrução adicional no prompt filho da fase
2. **`pre_send_media`** — blocos `midia` geram itens enviados antes da mensagem de texto
3. **`system_actions`** — blocos `mensagem` e `avancar_fase` geram ações executadas pelo executor do CRM

`avancar_fase` → mapeado via `_PHASE_ID_TO_CATEGORY` → chama `apply_suggested_category()` para mover o lead no Kanban.

Ver [`docs/architecture/sales-flow.md`](sales-flow.md) para detalhes completos sobre fases, tipos de bloco e fluxo de execução.

---

## Hardcodes identificados (comportamentos não configuráveis pelo usuário)

| Hardcode | Localização |
|---|---|
| Perguntas de qualificação (fallback sem `qualification_fields`) | `backend-crm/services/ai_playbooks/__init__.py` |
| Overrides de comportamento por `agent_mode` (`max_chars`, `qualification_depth`) | `backend-crm/services/ai_orchestrator/orchestrator.py` |
| Estratégia de cart recovery (Agent 2) | `backend-crm/services/ai_playbooks/__init__.py` |
| Estratégia de follow-up pós-sessão por outcome (Agent 3) | `backend-crm/services/ai_playbooks/__init__.py` |

---

## Arquivos críticos

| Arquivo | Responsabilidade |
|---|---|
| `backend-crm/services/qualification_guardrails.py` | Campos obrigatórios (do AI Profile; vazio = nenhum) |
| `backend-crm/services/ai_playbooks/__init__.py` | Playbooks e hardcodes por template |
| `backend-crm/services/ai_orchestrator/orchestrator.py` | Monta ContextBundle, aplica overrides por mode |
| `backend-executors/app/services/decision_engine.py` | Motor de decisão, prompts das filhas, guardrails anti-loop |
| `backend-crm/routes/leads.py` | Guardrail HTTP 400/409 por qualificação incompleta; `GET /{lead_id}/qualification-fields` e `PATCH /{lead_id}/qualification-fields`; `POST /{lead_id}/interactions/backfill` |
| `backend-crm/services/ai_orchestrator/history.py` | `get_recent_history()` — lê `messages` para montar histórico e `outbound_count` (inclui turnos de backfill) |
| `backend-crm/services/lead_category_policy.py` | Side-effects de mudança de categoria |
| `backend-executors/app/services/meeting_scheduler.py` | Criação de appointment a partir de `meeting_scheduled`; gate `is_phase_entry` (M3) |
