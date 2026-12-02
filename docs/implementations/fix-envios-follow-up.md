# Follow-up: envios que não seguiam o formulário

**Branch:** `fix/envios-follow-up`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

A auditoria da página Follow-ups (`feat-followups-simples`, PR #158) encontrou envios que não faziam o que o
formulário ou a página Tipos de Agentes prometem. Todos foram provados com as funções reais. O plano foi aprovado
a 02/12/2026.

---

## Problemas Identificados (estado anterior)

1. **"Apenas registrar" enviava na mesma:** `start_followup_transition` (`backend-crm/routes/leads.py`) criava
   sempre o contrato `active`, com data e pré-geração; nada no backend lia `register_only`. O mesmo acontecia no
   Agente 03 com "Precisa reagendar → o bot deve remarcar? Não" (guardado em `proposal_sent=false`), e o prompt
   mandava oferecer 2 ou 3 horários.
2. **O carrinho abandonado quase nunca começava:** `mark_outbound_sent` (`routes/executor.py`) procurava "http"
   só na primeira parte da mensagem. As outras partes saem depois, sem registo, e a regra do link acrescenta-o num
   parágrafo à parte. Com a função real `_split_message_by_punctuation`: link em parágrafo próprio → 2 partes, e a
   guardada sem link.
3. **Quando começava, o carrinho nunca saía:** o reconciliador só envia nas colunas `follow-up` e `client-list`;
   com o link de pagamento, o lead do Agente 02 está em `apresentation` ou `closing`.
4. **A página não mostrava** o carrinho fora de Acompanhamento nem o check-in em Lista de Clientes.
5. **Mensagem guardada com `{{ }}` saía como está:** a página antiga oferecia 6 variáveis e nada as troca.
6. **Rotas sem uso:** `send-now` cria um `whatsapp.send.local`, que o `agent-local` consome e envia pelo WhatsApp
   Web do computador onde corre, não pela conexão do CRM; `upload-media` (o envio ignora anexos),
   `GET scheduled-message` e `GET /followups/stats`.

Ficam como estão: "Perdido" do Agente 03 continua a enviar (decisão do utilizador); "Convertido" faz o onboarding
prometido na página Tipos de Agentes; "Perdido" do Agente 01 envia segundo o objetivo escolhido.

---

## Decisões do utilizador (02/12/2026)

- "Perdido" no Agente 03: mantém os envios.
- Carrinho: o lead continua em Fechamento e a mensagem sai com ele lá.
- O que começa o carrinho: qualquer link mandado pelo bot, em qualquer parte da mensagem.
- Limpezas (`{{ }}` e rotas antigas): entram como fase 3.

---

## Abordagem

```
Formulário "Iniciar follow-up"
  ├─ Apenas registrar / não remarcar → contrato manually_paused, stop_reason=register_only, sem data
  │     → página: Parados, "Só registrado"; "Começar envios" = retomar
  └─ resto → como hoje (active, data, pré-geração)

Agente 02 manda mensagem com link (qualquer parte)
  → executor: has_link no mark-sent → CRM: começa o carrinho (agent_2, sem contrato ativo nem pausado por si)
  → reconciliador envia o carrinho em apresentation/closing; a página mostra-o com "No Kanban: Fechamento"
```

---

## Plano de Implementação

### Fase 1 — "Apenas registrar" e "não remarcar" não enviam

**Objetivo:** o que o formulário diz que não envia, não envia; e pode começar a enviar depois.

| Arquivo | O que muda |
|---|---|
| `backend-crm/services/followup_state.py` | `STOP_REGISTER_ONLY`; `start_sends_messages()` |
| `backend-crm/routes/leads.py` | `start-followup` sem envio: `manually_paused`, sem data nem pré-geração; `sends_messages` |
| `backend-crm/tests/test_start_followup_transition.py` | Casos que enviam e que não enviam; retomar |
| `frontend-crm/src/lib/followups.ts` | Situação `registered`; `startSendsMessages()` |
| `frontend-crm/src/components/followups/` | Ação "Começar envios" e texto da situação |
| `frontend-crm/src/components/FollowUpTransitionModal.tsx` | Botão e aviso quando nada é enviado |
| `docs/architecture/followup.md`, `agentes/agente-01…`, `agente-03…` | Secções afetadas |

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `e4fc0622` | Início sem envios, situação "Só registrado", formulário, testes, docs e skills |

### Relatório da Fase 1 — o que mudou na prática

**Antes:** "Apenas registrar" (e, no Agente 03, "Precisa reagendar" com "não remarcar") começava um follow-up igual
aos outros: o contato recebia mensagens 30 minutos ou 2 horas depois.
**Agora:** nesses casos nada é enviado. O contato aparece na página Follow-ups, em Parados, como "Só registrado", e
"Começar envios" liga as mensagens quando quiser. O formulário avisa antes de salvar: "Salvar sem enviar mensagens".
**Para validar:** Cenários P1 a P4 (feitos) e C1.

### Fase 2 — O carrinho começa com o link em qualquer parte e sai em Fechamento

| Arquivo | O que muda |
|---|---|
| `backend-executors/app/runners/whatsapp.py` | `has_link` da mensagem inteira nos dois `mark-sent` |
| `backend-crm/routes/executor.py` | `has_link` no pedido; sem ele, a verificação antiga |
| `backend-crm/services/followup_state.py` | `maybe_start_cart_recovery()` |
| `backend-crm/services/followup_reconciler.py` | Carrinho também em `apresentation`/`closing` |
| `backend-crm/routes/leads.py` | Lista com carrinho fora de Acompanhamento e check-in |
| `frontend-crm/src/services/api.ts`, `FollowUpPanel.tsx` | `category`; "No Kanban: …" |
| `docs/architecture/followup.md`, `agentes/agente-02…`, skill `agente-02` | Secções afetadas |

Ajustes ao plano feitos durante a execução:

- **A variante do contrato lê-se em SQL** (`json_valid` + `json_extract`, `CONTRACT_VARIANT_SQL`) em vez de
  filtrar em Python: contratos de outras variantes esquecidos em Fechamento ocupariam o `LIMIT` do reconciliador.
- **O teste do executor corre sem pytest** (não está nos venvs): um substituto mínimo do `monkeypatch`, com a
  mesma proteção do `conftest.py`.

### Commits Fase 2

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `a5d57198` | `has_link` no executor, arranque e colunas do carrinho, lista da página, testes, docs e skill |

### Relatório da Fase 2 — o que mudou na prática

**Antes:** a recuperação do carrinho do Agente 02 quase nunca começava, porque o link costuma ir num bloco à parte
da mensagem; e, quando começava, nunca saía, porque o lead estava em Fechamento e não em Acompanhamento. A página
Follow-ups também não o mostrava.
**Agora:** qualquer link do bot, em qualquer bloco, começa o carrinho; as mensagens saem com o lead em Apresentação
ou Fechamento, e a página mostra-o (o painel diz "No Kanban: Fechamento"). O check-in de clientes também aparece.
**Para validar:** Cenários P5 e P6 (feitos) e C2.

### Fase 3 — Mensagens com `{{ }}` e rotas antigas

| Arquivo | O que muda |
|---|---|
| `backend-executors/app/runners/whatsapp.py` | Mensagem guardada com `{{…}}` não sai; vai a do agente |
| `backend-crm/routes/leads.py` | 422 ao salvar com `{{ }}`; saem as 4 rotas sem uso |
| `frontend-crm/src/components/followups/MessageEditor.tsx` | Salvar desativado com `{{ }}` |
| `docs/architecture/followup.md` | Endpoints e pré-geração |

Ajustes ao plano feitos durante a execução:

- **O aviso de `{{ }}` tem dois textos:** no editor pede para tirar as partes; numa mensagem já guardada diz que
  ela não sai e que vai a do agente.
- **O `app.py` continua a servir `/api/followup-media/`:** sem a rota de envio de anexos não entram ficheiros
  novos, mas os antigos não ficam com ligações partidas.
- **Sai também o modelo `SendNowPayload`**, que só a rota "enviar agora" usava.
- **Resolve o M4 de `docs/plans/seguranca-melhorias-futuras.md`** (o "enviar agora" fugia ao limite diário de
  envios): a rota deixou de existir. O item sai do plano pelo `/statusplans-verificar`.

### Commits Fase 3

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `a2981d90` | `{{ }}` não se salva nem sai; rotas sem uso removidas; testes e docs |

### Relatório da Fase 3 — o que mudou na prática

**Antes:** uma mensagem de follow-up guardada com `{{nome_lead}}` (a página antiga oferecia 6 variáveis) chegava
assim ao contato. E havia quatro rotas sem uso, uma delas capaz de mandar a mensagem pelo WhatsApp Web do agente
local de prospecção, sem contar para o limite diário.
**Agora:** com `{{ }}` a mensagem não se salva, e uma já guardada não sai: no envio vai a que o agente escrever.
As quatro rotas deixaram de existir.
**Para validar:** Cenário P7 (feito).

---

## Checks de Validação

Validados em 02/12/2026: P1 a P7 com as funções reais sobre bases temporárias, testes novos (backend-crm inteiro
com 352 testes; runner do executor com 7) e Chrome automatizado com API simulada (51 verificações novas; os testes
de ecrã da página anterior continuam a passar). Faltam C1 e C2, numa conta real.
`python scripts/fila/categorias_que_sobem.py`: **sobe** (skills dos agentes e envio real a clientes), por isso o merge
é do utilizador.

### Cenário P1 — Nada sai quando o formulário diz que não envia
- [x] "Apenas registrar" (Agentes 01 e 03) e "Precisa reagendar → não remarcar": contrato parado, sem data nem
  pré-geração; o reconciliador não envia
- **Validado em:** 02/12/2026 — funções reais sobre uma base temporária (4 casos, mesmo com a data no passado) e 3
  testes novos, que falham com a regra antiga

### Cenário P2 — Começar envios
- [x] Retomar a partir de "Só registrado" programa o primeiro envio e pede a mensagem
- **Validado em:** 02/12/2026 — fica ativo com o primeiro envio em 30 min e pré-geração; passada a data, o
  reconciliador envia

### Cenário P3 — O resto continua igual
- [x] Objetivos que enviam, "remarcar: sim", "Perdido" e "Convertido" continuam ativos
- **Validado em:** 02/12/2026 — os 4 casos enviam; suíte do backend-crm inteira a passar (345 testes)

### Cenário P4 — Página e formulário
- [x] "Só registrado" em Parados com "Começar envios"; botão "Salvar sem enviar mensagens" e aviso certo
- **Validado em:** 02/12/2026 — Chrome automatizado com API simulada (23 verificações, também com um backend
  anterior sem `sends_messages`); os testes de ecrã da página continuam a passar

### Cenário P5 — O carrinho começa
- [x] Link em qualquer parte da mensagem do Agente 02 começa o carrinho; executor antigo continua a funcionar;
  pausa do operador não é desfeita
- **Validado em:** 02/12/2026 — o runner real (link num parágrafo à parte: o CRM guarda a parte sem link e recebe
  `has_link`) e a rota `mark-sent` real sobre uma base temporária (Agentes 01 e 03 nunca; `active` e
  `manually_paused` não recomeçam; `paused` e `closed` recomeçam)

### Cenário P6 — O carrinho sai e aparece
- [x] Reconciliador envia o carrinho em Fechamento; a página mostra-o com "No Kanban: Fechamento"; check-in aparece
- **Validado em:** 02/12/2026 — reconciliador real (carrinho em Apresentação e Fechamento sai; outra variante em
  Fechamento, carrinho em Qualificação e contrato estragado não); a prova da auditoria repetida mostra o carrinho em
  Fechamento a aparecer e a sair; Chrome automatizado a 1440 e 375 px (20 verificações); backend-crm inteiro com 351
  testes

### Cenário P7 — `{{ }}` e rotas antigas (Fase 3)
- [x] Não se salva com `{{ }}`; uma guardada não sai assim; rotas removidas sem efeito na página
- **Validado em:** 02/12/2026 — `PUT` real responde 422 e não grava; runner real envia a mensagem do agente no
  lugar da guardada com `{{ }}` (e a guardada sem `{{ }}` tal como está); Chrome automatizado (8 verificações do
  editor); nenhuma referência às rotas removidas no código nem no frontend; backend-crm inteiro com 352 testes

### Cenário C1 — Conta real, Agente 01 ou 03
- [ ] "Apenas registrar": a página mostra "Só registrado" e nada chega ao WhatsApp

### Cenário C2 — Conta real, Agente 02
- [ ] Depois de o link sair, o carrinho aparece na página e a primeira mensagem chega cerca de 2 h depois

---

## Ajustes Possíveis Pós-Implementação

- Guardar todas as partes das mensagens do agente em `messages` (hoje só a primeira): mudaria o histórico que a
  IA lê, por isso fica à parte.
- O texto do Agente 03 para "Perdido" é o de quem faltou à sessão (`decision_engine.py`, ramo `else` do
  `hybrid_scheduler`); mudá-lo mexe no prompt.
- "Perdido" do Agente 01: a página Tipos de Agentes promete reativação em 30 a 60 dias; não existe.
- `[link]` sem URL quando a conta não tem link de pagamento guardado (nenhum ecrã o grava em `offer_pack`).
- Em `feat-followups-simples.md`, os ajustes resolvidos aqui ficam marcados na graduação dele.
