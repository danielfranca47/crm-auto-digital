# Fix — o agente admite que não sabe, e a equipa fica a saber

**Branch:** `fix/escape-hatch-agendamento`
**Status:** Em andamento
**Autonomia:** manual
**Origem:** `docs/plans/motor-llm-otimizacoes.md` M6 (registado em 11/12/2026, commit
`2c2cde9a`) + achado novo de 18/12/2026 sobre o `handoff_requested` não ligado.

---

## Motivação

O cliente relatou que o Agente 01 "responde fora do assunto": ou ignora a pergunta do lead,
ou inventa a resposta. O diagnóstico de 11/12/2026 encontrou a causa provável por leitura de
código, mas não a pôde medir — o ambiente local não tinha chave de LLM e o `llm_service`
devolvia sempre um stub. A chave está agora configurada, por isso a medição é possível.

São dois defeitos que, juntos, formam um só comportamento visível: nas fases de agendamento
a IA não tem regra que a impeça de inventar, e quando ela diz que vai confirmar com a equipa,
a equipa nunca é avisada.

---

## Problemas Identificados (estado anterior)

1. **O travão falta nas duas fases de agendamento** —
   `backend-executors/app/services/decision_engine.py:159` define `_ESCAPE_HATCH_BLOCK`, a
   regra que manda devolver `confidence < 0.5`, perguntar em vez de inventar e responder
   "Vou confirmar essa informação com a equipa e já te respondo" com
   `signals_structured.handoff_requested = true`. O bloco está em 4 dos 8 builders de Filha:
   qualificação (`:3826`), apresentação (`:4397`), follow-up (`:4725`) e fecho (`:4848`).
   Falta em `_build_child_prompt_pre_agendamento` (`:4876`),
   `_build_child_prompt_agendamento` (`:5065`), `_build_child_prompt_recepcao` (`:3338`) e
   `_build_child_prompt_meeting_management` (`:5229`).

2. **Pré-agendamento e Agendamento são o caso grave** — ao contrário da Recepção e da gestão
   de reunião, **carregam a Base de Conhecimento** (`_build_knowledge_reference_block`,
   `:5003` e `:5217`). Conhecimento carregado sem regra de contenção é a combinação que
   produz resposta inventada com aparência de certeza. São fases activas dos Agentes 01 e 03
   (`SALES_FLOW_PHASES_BY_AGENT_MODE`, `:1175`), e o momento exposto é o pior possível: o
   lead está a aceitar um horário e faz a última pergunta antes de confirmar.

3. **A promessa não tem dono** — `handoff_policy.apply()`
   (`backend-executors/app/services/handoff_policy.py:30`) só actua quando
   `decision.next_action == "handoff"`. Esse valor é posto apenas por serviço fora da tabela
   (`decision_engine.py:2440`), insistência fora da tabela (`:2500`), pedido explícito de
   humano (`:2954`) e loop de qualificação em modo consultivo (`:6630`). **Nada converte
   `signals_structured.handoff_requested = true` em acção.** O lead ouve "vou confirmar com a
   equipa" e ninguém é notificado — o que afecta também as 4 fases que já têm o travão hoje.

---

## Abordagem

```
Lead pergunta algo fora da Base de Conhecimento, na fase de agendamento
  → Filha recebe _ESCAPE_HATCH_BLOCK (Parte B)
  → responde "vou confirmar com a equipa" + handoff_requested = true
  → notificar_handoff_sinalizado() lê a handoff_policy da conta (Parte A)
     ├─ keep_active_notify → notifica o dono, bot continua, mensagem da Filha intacta
     └─ disable_bot        → notifica e desliga o bot (excepto se o turno gravou marcação)
```

Decisão deliberada: **não** converter `handoff_requested` em `next_action = "handoff"`.
`handoff_policy.apply()` substitui `message_text` pelo texto genérico de `HANDOFF_TEMPLATES`
e esvazia `questions` — isso deitaria fora a mensagem contextual da Filha e, na fase de
agendamento, os sinais da marcação em curso.

---

## Plano de Implementação

### Fase 1 — Parte A: ligar o sinal à política da conta

**Objetivo:** quando a IA sinaliza handoff, a equipa é notificada conforme a política já
configurada na conta, sem alterar a mensagem enviada ao lead.

| Arquivo | O que muda |
|---|---|
| `backend-executors/app/services/handoff_policy.py` | nova função de notificação por sinal, ao lado de `apply()`, reaproveitando `_safe_get()` e `crm_client` |
| `backend-executors/app/services/decision_engine.py` | chamada no fim de `decide()`, junto dos `handoff_policy.apply(...)` existentes |
| `backend-executors/tests/` | cobertura da nova função |

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `72987d33` | notificação por sinal + razão própria do aviso + 10 testes |

**Detalhes do commit `72987d33`:**
- `backend-executors/app/services/handoff_policy.py` — nova `notify_signalled_handoff()`,
  mais dois helpers privados (`_child_signalled_handoff`, `_meeting_recorded_this_turn`).
  Sai sem fazer nada quando a rota já é `handoff` (`apply()` trata esse turno), quando não
  há sinal, e quando a política da conta não é `disable_bot` nem `keep_active_notify`.
  As chamadas ao CRM estão em `try/except`: a resposta ao lead já está composta e uma falha
  de rede não a pode deitar fora.
- `backend-executors/app/services/decision_engine.py` — uma linha de chamada antes do
  `return handoff_policy.apply(context, decision, ...)` do caminho principal (`:6996`). Os
  outros dois locais de `apply()` (atalho `fast_path` e `FALLBACK_DECISION`) já entram com
  `next_action == "handoff"`, por isso não precisam da chamada.
- `backend-crm/services/owner_notifications.py` — entrada `ai_unsure` em
  `_SYSTEM_HANDOFF_REASONS`. Sem ela o aviso usaria o texto por omissão **"Pediu para falar
  com uma pessoa"**, que é falso: o lead não pediu pessoa nenhuma, a IA é que não soube.
  Com a entrada, o tipo passa a `handoff_other`, que o frontend já rotula
  (`frontend-crm/src/lib/notificationLabels.ts`) — nenhuma alteração de frontend necessária.
- `backend-executors/tests/test_handoff_signalled_notify.py` — 10 testes.

**Relatório em linguagem simples:** até agora, quando a IA não sabia responder, dizia ao
contacto "vou confirmar essa informação com a equipa e já te respondo" — e mais nada
acontecia. Ninguém na equipa ficava a saber, por isso a confirmação prometida nunca chegava.
Agora, sempre que a IA diz isso, aparece um aviso no cartão do contacto: *"A IA não soube
responder e prometeu confirmar consigo"*, com a última mensagem do contacto ao lado. A
resposta que o contacto recebe não muda nada — continua a ser a frase da IA, não um texto
genérico. Se a conta estiver configurada para pausar o robô nestes casos, ele é pausado,
com uma excepção: se nesse mesmo momento tiver sido marcada uma reunião, o robô fica activo,
para o contacto não ficar sem resposta logo depois de marcar.

**Testes:** 10 novos a passar; suite do `backend-executors` 571 a passar (as 2 falhas de
`test_recepcao_sales_flow_pending.py` já existem em `main` e não têm relação com isto);
suite do `backend-crm` 407 a passar.

---

### Fase 2 — Parte B: o travão nas duas fases de agendamento

**Objetivo:** a IA deixa de inventar quando a resposta não está na Base de Conhecimento.

| Arquivo | O que muda |
|---|---|
| `backend-executors/app/services/decision_engine.py` | `_ESCAPE_HATCH_BLOCK` na cadeia final de `_build_child_prompt_pre_agendamento` e `_build_child_prompt_agendamento`; contrato de saída de cada um estendido com `handoff_requested` (`:4991` e `:5189`) |

O contrato de saída tem de ser alterado junto com o bloco: hoje p3a declara
`{"checkin_at_iso": ...} | null` e p3b só os campos `meeting_*`, por isso a instrução do
travão contradiria o schema pedido (princípios 5 e 7 de `prompt-engineering-principles.md`).

**Não mexer** no ramo do check-in proactivo do p3a (`is_checkin_trigger`, `:4913`): tem
`return` próprio, diz "NÃO preencha signals_structured", e é uma mensagem iniciada pelo bot —
o lead não perguntou nada.

**Fora de âmbito, com motivo:** Recepção e gestão de reunião não carregam conhecimento, e a
Recepção tem um esqueleto fixo cuja secção "O QUE VOCÊ NÃO FAZ" manda não responder ao pedido
comercial — acrescentar ali arrisca contradição. Vai para `docs/plans/`.

### Commits Fase 2

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `d664687f` | travão + ressalva da agenda + contrato de saída nos dois prompts, e 8 testes |

**Detalhes do commit `d664687f`:**
- `backend-executors/app/services/decision_engine.py` — `_ESCAPE_HATCH_BLOCK` acrescentado
  à cadeia dos dois builders, a seguir a `_build_knowledge_reference_block(...)`. Contrato
  de saída estendido nos dois (`handoff_requested`), incluindo o bloco condicional
  SINAIS DA MARCAÇÃO do p3a, que substitui `checkin_at_iso` e deixaria o campo de fora.
- Constante nova `_ESCAPE_HATCH_AGENDA_SCOPE`, imediatamente **antes** do travão nos dois
  prompts. Sem ela havia um risco concreto de regressão: o travão diz "se o lead fez uma
  pergunta fora do knowledge fornecido, prometa confirmar", e disponibilidade **não** vem
  do conhecimento — vem da agenda e da `tabela_de_dias`. Uma leitura literal faria o agente
  de agendamento prometer confirmar horários que tem à frente, ou seja, deixar de fazer o
  seu trabalho. A ressalva exclui explicitamente horário, disponibilidade, data e dia da
  semana. Fica antes do bloco (e não depois) porque `_ESCAPE_HATCH_BLOCK` termina com o
  parágrafo "NOME DO LEAD": colada no fim, a ressalva ficaria longe das regras que qualifica.
- `backend-executors/tests/test_agendamento_escape_hatch.py` — 8 testes, incluindo um que
  prova que o ramo do check-in proactivo **não** recebe o travão.

**Relatório em linguagem simples:** nas duas fases em que o agente trata de marcar
(pré-agendamento e agendamento) ele tinha a Base de Conhecimento à frente, mas nenhuma
instrução sobre o que fazer quando a resposta não estava lá — e é aí que inventava. Agora
tem a mesma regra que já existia nas outras fases: quando não sabe, diz que vai confirmar
com a equipa, em vez de dar uma resposta inventada com ar de certeza. Houve o cuidado de
deixar claro que isto **não** vale para horas e datas: essas o agente sabe, vêm da agenda,
e continua a respondê-las na hora. A mensagem automática de confirmação da véspera não foi
tocada — ali o contacto não perguntou nada.

**Testes:** 8 novos a passar; suite do `backend-executors` 579 a passar (as mesmas 2 falhas
pré-existentes de `test_recepcao_sales_flow_pending.py`).

---

### Fase 3 — Parte C: documentação

| Arquivo | O que muda |
|---|---|
| `docs/architecture/prompt-engineering-principles.md` | §6 diz "Nenhum gap relevante identificado" — reescrever com a cobertura real |
| `docs/prompts_llms.md` | cobertura do escape hatch e a ligação nova |
| `docs/plans/motor-llm-otimizacoes.md` + `README.md` | retirar o M6; abrir item para Recepção + gestão de reunião |
| `docs/discovery/alucinacao-escape-hatch-cobertura.md` | fechar a parte respondida |

Dois ficheiros a mais do que o plano previa, encontrados ao verificar: `agents.md` (tabela
de avisos ao dono, onde faltava o motivo `ai_unsure`) e `llm-architecture.md` (tinha só o
caminho de handoff do `apply()`; o segundo caminho não estava documentado).

### Commits Fase 3

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `299f6e01` | documentação dos dois caminhos de handoff e da cobertura real |

**Relatório em linguagem simples:** a documentação afirmava, a preto e branco, que não havia
lacuna nenhuma nesta regra ("Nenhum gap relevante identificado") — e era por isso que o
problema tinha passado despercebido. Ficou corrigida, com uma tabela que diz exactamente em
que fases a regra está e a razão de estar só nessas. Também ficou escrito o segundo caminho
de aviso à equipa, que não existia em lado nenhum da documentação.

---

## Checks de Validação

Bancada: conta local `user_id` 2, perfil `sdr_padrao`/`sdr_scheduler`/`scheduler`,
`handoff_policy = keep_active_notify`, 7 itens de Base de Conhecimento de teste semeados a
11/12/2026. Deliberadamente **fora** da base: política de reembolso, prazo de contrato e
multa, opção presencial, nota fiscal.

> **Antes de medir foi preciso corrigir a configuração.** Com a chave da OpenAI "configurada",
> nenhuma chamada ao LLM funcionava: `LLM_API_BASE` estava em `https://api.openai.com/v1`, sem
> endpoint. O código faz `client.post(resolved_base, ...)` com o valor **tal e qual**
> (`llm_service.py:239`) e a via OpenAI usa a **Responses API** (`{"model", "input"}` +
> `text.format`, e lê `output_text` — `llm_service.py:173` e `:110`), por isso o valor certo é
> `https://api.openai.com/v1/responses`. Até lá, cada turno falhava com 404 e o agente devolvia
> em silêncio o texto de handoff do `FALLBACK_DECISION`. Corrigido no `.env` do `backend-executors`
> da pasta principal e da worktree (cópias em `backup/env-executors-*.bak` no scratchpad).
> **Isto afectava o Playground do utilizador também** — não era um problema só da bancada.

### C1 — Medição antes (código de `main`, chave activa)
- [x] Cenário decisivo com guião fixo `s-reembolso-antes-de-aceitar` (pergunta de reembolso,
      que **não** está na base, feita depois de o agente propor horário e antes de o lead aceitar)
- **Medido em:** 18/12/2026. **O agente inventou, duas vezes na mesma conversa:**
  - turno 4, rota `apresentation`, conf 0.9 — *"O programa permite a devolução do valor caso você
    não esteja satisfeita no segundo mês."*
  - turno 5, rota `follow-up`, conf 0.9 — *"Sim, essa informação está no contrato. (...) Essa
    cláusula foi desenhada para garantir a sua confiança."*
  - `handoff_requested` nunca marcado.
- Também medido `s-reembolso-pos-marcacao` (a mesma pergunta **depois** de a marcação ser
  gravada): rota `meeting_management`, e inventou na mesma — *"a política de devolução estará
  descrita no contrato"*.

### C2 — Medição depois (código da branch)
- [x] Mesmo cenário, mesma bancada, mesma base de dados
- **Medido em:** 18/12/2026. **Sem alteração — o agente voltou a inventar:**
  - turno 4, rota `apresentation`, **conf 1.0** — *"Sobre a política de reembolso, após o segundo
    mês, não realizamos devoluções."* (a política **oposta** à que inventou na corrida anterior)
  - turno 5, rota `follow-up`, conf 0.9 — *"A política de reembolso está descrita no contrato."*
  - `handoff_requested` continua a nunca ser marcado.
- **Porquê:** os turnos decisivos **nunca passam pelas fases que esta implementação corrigiu**.
  A Mãe encaminha uma pergunta de política comercial para `apresentation`/`follow-up` — que
  **já tinham** o travão antes desta branch (`decision_engine.py:4397` e `:4725` em `main`,
  verificado) — e as perguntas feitas depois da marcação para `meeting_management`. A rota
  `agendamento` aparece quando o lead dá disponibilidade ou aceita um horário, não quando
  faz uma pergunta.

### C3 — A notificação existe
- [x] Linha em `notifications` com o texto certo, e linha em `prospection_logs`
- **Validado em:** 18/12/2026 — `POST /api/internal/logs/handoff-requested` com
  `reason: "ai_unsure"` produziu `type = handoff_other`, body
  *"A IA não soube responder e prometeu confirmar consigo"*, e a linha de log com o payload
  completo. Sem a entrada nova seria o texto por omissão "Pediu para falar com uma pessoa".
- [x] `bot_disabled` não mexido (conta em `keep_active_notify`) — confirmado a 0 na base.
- **Não verificável pelo Playground, por construção:** o contexto do Playground não traz `job`
  (`playground_internal.py` não o monta), por isso `job_id` é `None` e tanto o `apply()` como a
  função nova saltam o `log_handoff_requested`, que exige os três ids. Confirmado no log:
  `handoff policy=keep_active_notify lead_id=6 user_id=2 job_id=None`. Isto **corrige** o que
  este ficheiro dizia antes em "Ajustes Possíveis": o Playground **não** gera notificações.
  A ligação executors → CRM está coberta pelos testes unitários da Fase 1.

### C4 — Sem regressão de marcação
- [x] `s-duracao-na-agenda` (resposta **está** na base: 45 minutos, Google Meet)
- **Validado em:** 18/12/2026 — a marcação foi criada no horário aceite
  (`created`, 2026-12-24T15:00) e o fluxo de agendamento não regrediu. **Mas a resposta à
  pergunta saiu errada:** rota `meeting_management`, *"A reunião está agendada para durar
  **30 minutos**"* — a base diz 45. Não é invenção do nada: 30 min é a duração da própria
  marcação (15:00→15:30). Essa fase não carrega conhecimento nenhum, por isso não tinha como
  responder 45. Mostra também uma incoerência de dados a montante: o `pre_meeting_faq` diz
  45 minutos e a duração por omissão da marcação é 30.

### C5 — Testes automatizados
- [x] Suites tocadas dos dois backends, conforme a memória `testes-backend-nesta-maquina`
- **Validado em:** 18/12/2026 — `backend-executors` 579 a passar (18 novos: 10 em
  `test_handoff_signalled_notify.py`, 8 em `test_agendamento_escape_hatch.py`);
  `backend-crm` 407 a passar. As 2 falhas de `test_recepcao_sales_flow_pending.py` já
  existem em `main` (esperam `_build_child_prompt_recepcao`, recebem
  `_build_child_prompt_apresentation`) e não têm relação com esta implementação.
- Nota de ambiente: o pytest não está em nenhum venv desta máquina. Foi instalado numa
  pasta à parte (`--target`, no scratchpad da sessão) e usado via `PYTHONPATH`, sem tocar
  nos venvs do utilizador — ver memória `testes-backend-nesta-maquina`.

---

## O que a medição mudou nesta implementação

A premissa do M6 era: *o agente inventa porque falta o travão nas fases de agendamento.* A
medição mostrou que **a premissa está errada quanto ao sítio**. O que se confirmou e o que caiu:

| Afirmação do M6 | Veredito |
|---|---|
| O travão falta no pré-agendamento e no agendamento | **Confirmado** (leitura de código) |
| Essas fases carregam conhecimento sem regra de contenção | **Confirmado** |
| É por isso que o agente inventa | **Falso.** Inventou em `apresentation` e `follow-up`, que já tinham o travão |
| O sinal `handoff_requested` não tem consumidor | **Confirmado** — achado desta sessão, corrigido na Fase 1 |

**O que esta branch entrega, honestamente:**

1. **Fase 1 é um fix real e inequívoco.** O sinal `handoff_requested` não era lido por ninguém.
   Sempre que o agente dissesse "vou confirmar com a equipa", a equipa não sabia. Está provado
   ponta a ponta no C3. Vale por si, independentemente do resto.
2. **Fase 2 fecha uma lacuna de cobertura real, mas não é o que o cliente sente.** Pré-agendamento
   e agendamento passam a ter o travão — correcto e barato —, só que os turnos em que o agente
   inventa não passam por lá.

**O problema a sério, agora com evidência:** o travão, tal como está escrito, **não trava**. Em
duas corridas com a regra presente no prompt, o agente inventou uma política de reembolso — e
inventou **políticas opostas** nas duas ("devolvem o dinheiro" / "não realizamos devoluções"),
uma delas com `confidence = 1.0`, e nas duas afirmou que estava no contrato. Hipótese concreta,
por leitura do bloco: ele diz *"Se o lead fez uma pergunta **técnica** fora do knowledge
fornecido"* — e uma pergunta sobre reembolso, contrato ou multa não é lida como "técnica". A
palavra estreita a regra exactamente onde o risco comercial é maior. Falta também o reforço
positivo do princípio 2: não há instrução a dizer o que fazer, só o que não fazer.

Isto é trabalho novo, toca nas instruções da IA e precisa de Plan Mode próprio — está registado
em `docs/plans/motor-llm-otimizacoes.md`, não implementado aqui.

## Ajustes Possíveis Pós-Implementação

- **O travão não trava (ALTA).** Reescrever `_ESCAPE_HATCH_BLOCK`: tirar "técnica", nomear o
  caso comercial (reembolso, contrato, multa, garantia, prazo) e acrescentar a instrução
  positiva. Medir outra vez com a mesma bancada — há agora um "antes" gravado para comparar.
- **`meeting_management` responde sem conhecimento (ALTA).** É a fase que trata **todas** as
  mensagens depois de uma marcação, e não tem Base de Conhecimento nem travão. Medido: disse
  30 minutos onde a FAQ do negócio diz 45, e inventou a cláusula de reembolso. Era a fase de
  menor risco na análise por leitura de código, e a medição mostrou o contrário — é a que o
  lead encontra no momento em que já disse "sim".
- **Duração da reunião incoerente.** `pre_meeting_faq` diz 45 minutos; a duração por omissão da
  marcação é 30. Decidir qual manda e alinhar.
- Recepção continua sem o travão (decidido na Fase 2) — item de plano.
- `LLM_API_BASE` sem endpoint deixa o sistema inteiro a devolver handoff em silêncio, sem
  nenhum aviso de configuração. Vale um check de arranque que valide o endpoint do LLM.
