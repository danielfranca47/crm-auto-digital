# Central de Follow-ups: ações que não funcionam

**Branch:** `fix/central-followup-acoes`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

Na Central de Follow-ups, os botões de ação falhavam ou pareciam não fazer nada. Cada botão deve funcionar, ou explicar porque não pode.

---

## Problemas Identificados (estado anterior)

1. **Lead sem follow-up iniciado:** a Central lista leads na coluna Follow-up sem `followup_contract` (arrastados sem passar por Apresentação, ou Agente 2). Só aparecia "Cancelar", que respondia 400.
2. **Retomar sem data:** `resume_followup_manually` procurava o intervalo de `attempts + 1`. Na última tentativa não existe: o follow-up ficava ativo sem data e nunca enviava.
3. **Lead respondeu (`paused`):** sem botão de retomar; contado em "Pausados" mas não listado.
4. **`?leadId=`:** o painel reabria depois de cada ação.
5. **Mensagem antiga:** o executor envia `scheduled_message` tal como está, mesmo escrita antes da resposta do lead.
6. **Bot desligado:** `paused` também cobre `handoff_human`, mas o ecrã dizia sempre "Lead respondeu".
7. **Encerrado reabria:** `stop_followup` não verificava o estado; um follow-up cancelado voltava a `paused` quando o lead respondia.

---

## Abordagem

```
Lead na coluna Follow-up
  ├─ sem contrato → "Sem follow-up iniciado"
  │    ├─ Agente 1/3 → "Iniciar follow-up" (mesmo popup do Kanban)
  │    └─ Agente 2   → aviso (arranca com o link de pagamento)
  ├─ ativo → Editar / Pausar / Cancelar
  └─ pausado → Retomar (bot ligado) / explicação (bot desligado) / Cancelar
```

Retomar nunca religa o bot: pode estar desligado de propósito (atendimento humano ou pausa geral).

---

## Plano de Implementação

### Fase 1 — Backend

**Objetivo:** retomar e iniciar com regras seguras e sempre com data de envio.

| Arquivo | O que muda |
|---|---|
| `backend-crm/services/followup_state.py` | `_resolve_resume_at`; `resume_followup_manually` aceita `paused`, recusa bot desligado e descarta a mensagem anterior à resposta; `stop_followup` não reabre encerrados |
| `backend-crm/routes/leads.py` | `resume` (plano, bot desligado, pré-geração após commit); `start-followup` aceita `follow-up` sem contrato; lista e métricas |
| `backend-crm/tests/test_followup_state.py` | Casos de retomar e de paragem |
| `backend-crm/tests/test_start_followup_transition.py` | Casos de iniciar, retomar (rota), lista e métricas |

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|

### Relatório da Fase 1 — o que mudou na prática

**Antes:** retomar na última tentativa dizia que tinha funcionado, mas a mensagem não saía; um follow-up cancelado podia voltar à lista quando o lead respondia.
**Agora:** retomar marca sempre a data do próximo envio, um cancelado continua cancelado, e já é possível iniciar o follow-up de um lead que foi só arrastado para a coluna.
**Para validar:** Cenários P1 a P5, depois da Fase 2 (os botões).

### Fase 2 — Frontend

**Objetivo:** mostrar em cada lead só as ações que funcionam, e porquê.

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/pages/FollowUpCenter.tsx` | Estados, botões, separadores e `?leadId=` |
| `frontend-crm/src/components/FollowUpTransitionModal.tsx` | `lead` pede só `id` e `agent_type` |
| `frontend-crm/src/utils/agentType.ts` | Inferência do agente pelo perfil, partilhada com o Kanban |
| `frontend-crm/src/components/KanbanBoard.tsx` | Usa a função partilhada |
| `docs/architecture/followup.md` | Secções afetadas |

---

## Checks de Validação

### Cenário P1 — Lead sem follow-up iniciado
- [ ] Arrastar um lead de Fechamento para Follow-up e abrir a Central
- [ ] Confirmar: estado "Sem follow-up iniciado", sem "Cancelar"
- [ ] Agente 1 ou 3: "Iniciar follow-up" abre o popup; ao gravar, o lead passa a Ativo com data
- [ ] Agente 2: aparece o aviso, sem botão

### Cenário P2 — Retomar
- [ ] Pausar e retomar um follow-up, incluindo um na última tentativa
- [ ] Confirmar: "Próximo envio" tem data

### Cenário P3 — Lead respondeu
- [ ] Com follow-up ativo, o lead responde; abrir a Central em "Pausados"
- [ ] Confirmar: o lead está na lista e "Retomar" funciona, sem a mensagem antiga
- [ ] Com o bot desligado: "Retomar" inativo, com explicação

### Cenário P4 — Abrir pelo cartão
- [ ] Abrir a Central pelo raio ⚡ de um cartão e pausar
- [ ] Confirmar: o painel fecha e não reabre

### Cenário P5 — Cancelado continua cancelado
- [ ] Cancelar um follow-up e fazer o lead responder
- [ ] Confirmar: não volta à Central

### Cenário C1 — Envio real
- [ ] Retomar o follow-up de um lead de teste que respondeu e esperar o envio
- [ ] Confirmar: chega uma mensagem nova, coerente com a resposta

---

## Ajustes Possíveis Pós-Implementação

- Cadência mais curta do que o máximo de tentativas também deixa o follow-up sem data no envio automático (`progress_followup_after_auto_send`). Corrigir muda quantas mensagens saem sem ação do operador: precisa de decisão própria.
- O Kanban ainda deixa arrastar leads para Follow-up sem o popup.
- Check-ins (`client-list`) e carrinhos abandonados fora da coluna Follow-up não aparecem na Central.
- Follow-ups já presos (ativos sem data) não mudam sozinhos: pausar e retomar destrava-os.
