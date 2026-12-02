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

### Fase 3 — Mensagens com `{{ }}` e rotas antigas

| Arquivo | O que muda |
|---|---|
| `backend-executors/app/runners/whatsapp.py` | Mensagem guardada com `{{…}}` não sai; vai a do agente |
| `backend-crm/routes/leads.py` | 422 ao salvar com `{{ }}`; saem as 4 rotas sem uso |
| `frontend-crm/src/components/followups/MessageEditor.tsx` | Salvar desativado com `{{ }}` |
| `docs/architecture/followup.md` | Endpoints e pré-geração |

---

## Checks de Validação

### Cenário P1 — Nada sai quando o formulário diz que não envia
- [ ] "Apenas registrar" (Agentes 01 e 03) e "Precisa reagendar → não remarcar": contrato parado, sem data nem
  pré-geração; o reconciliador não envia

### Cenário P2 — Começar envios
- [ ] Retomar a partir de "Só registrado" programa o primeiro envio e pede a mensagem

### Cenário P3 — O resto continua igual
- [ ] Objetivos que enviam, "remarcar: sim", "Perdido" e "Convertido" continuam ativos

### Cenário P4 — Página e formulário
- [ ] "Só registrado" em Parados com "Começar envios"; botão "Salvar sem enviar mensagens" e aviso certo

### Cenário P5 — O carrinho começa
- [ ] Link em qualquer parte da mensagem do Agente 02 começa o carrinho; executor antigo continua a funcionar;
  pausa do operador não é desfeita

### Cenário P6 — O carrinho sai e aparece
- [ ] Reconciliador envia o carrinho em Fechamento; a página mostra-o com "No Kanban: Fechamento"; check-in aparece

### Cenário P7 — `{{ }}` e rotas antigas (Fase 3)
- [ ] Não se salva com `{{ }}`; uma guardada não sai assim; rotas removidas sem efeito na página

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
