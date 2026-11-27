# Opt-out funcional e avisos ao dono

**Branch:** `feat/opt-out-e-avisos`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

Um contacto que pede para parar tem de deixar de receber mensagens automáticas, e o dono tem de saber.
Nos testes de 26/11/2026 o pedido foi ignorado em 9 de 9 conversas. Serve as metas M2 e M1; a política do
WhatsApp manda respeitar todos os pedidos de opt-out.

## Problemas Identificados (estado anterior)

1. **Nada lê o opt-out:** os campos `opt_out_*` do ecrã vão para `offer_pack` e não têm leitor.
2. **O bot desligado não serve de registo:** `appointment_outcomes.py`, `followup_state.py`,
   `meeting_scheduler.py` (executor) e `routes/leads.py` voltam a ligá-lo.
3. **Prospeção não verifica** o bot desligado (`jobs_service.enqueue_whatsapp_jobs`).
4. **O aviso no CRM não é um aviso:** qualquer notificação aparece no cartão como "Lead respondeu ao
   follow-up" (`LeadCard.tsx`).
5. **Transferência sem aviso:** só grava em `prospection_logs`.

## Decisão — registo próprio por telefone, verificado antes de cada envio

**Contexto:** decidido pelo agente consultor; tabela nova aprovada pelo utilizador em 27/11/2026.
**Decisão:** tabela `contact_opt_outs` (conta + telefone), fonte da verdade; regra fixa de deteção;
confirmação com texto fixo; os lembretes param; o bot não volta sozinho.
**Alternativas consideradas:**
- Motivo `opt_out` no bot desligado — rejeitada: vários caminhos repõem o bot.
- Evento em `prospection_logs` — rejeitada: frágil de consultar e sem revogação.
- Ligar o texto e as palavras do ecrã — rejeitada no MVP: textos sem efeito só valem depois de revisão
  conta a conta, e a lista por omissão ("CANCELAR", "NÃO QUERO") gera falsos positivos.

**Consequências:** quem envia mensagens automáticas tem de perguntar a `services/opt_out.py`.

---

## Plano de Implementação

| Fase | Objetivo |
|---|---|
| 1 | Tabela, regra de deteção e testes |
| 2 | Entrada das mensagens (WhatsApp e Playground) |
| 3 | Nenhum envio automático para quem pediu para parar |
| 4 | Ecrã: avisos no Kanban, reativação, cartão informativo |
| 5 | Prospeção em massa do agent-local (só se for usada) |

### Fase 1 — Registo e deteção

| Arquivo | O que muda |
|---|---|
| `backend-crm/database.py` | Tabela `contact_opt_outs` (só acrescenta) |
| `backend-crm/services/opt_out.py` | Novo: deteção, registo, revogação, "pode enviar?" |
| `backend-crm/tests/test_opt_out.py` | Novo |

Um número gravado sem indicativo do país é reconhecido quando é o fim do número registado (9 dígitos ou
mais).

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `2f99329` | Tabela, regra e testes |

### Relatório da Fase 1 — o que mudou na prática

**Antes:** não havia onde guardar quem pediu para parar.
**Agora:** o sistema reconhece o pedido e tem onde o registar; ainda não age sobre ele.
**Para validar:** Cenário P1.

### Fase 2 — Entrada das mensagens

| Arquivo | O que muda |
|---|---|
| `backend-crm/services/whatsapp_inbound/inbound_handler.py` | `_handle_opt_out` corre antes do limite do plano, da pausa, do bot desligado e da junção; mídia de quem pediu para parar não tem resposta |
| `backend-crm/services/opt_out_actions.py` | Novo: regista, desliga o bot, encerra follow-up, fecha tarefas, avisa o dono |
| `backend-crm/services/owner_notifications.py` | Novo: um aviso por contacto e tipo em 12 h |
| `backend-crm/services/jobs_service.py` | `is_automatic_contact_job`, `cancel_pending_automatic_jobs` |
| `backend-crm/services/followup_state.py` | Motivo de paragem `opt_out` |
| `backend-crm/routes/playground.py` | Mesmo comportamento no teste; "reiniciar" volta a ligar o bot |
| `backend-crm/tests/test_opt_out_inbound.py` | Novo |

A confirmação só é enviada quando o agente estaria a responder (sem pausa geral e sem bot desligado, ou
em gestão de reunião). Vai por envio direto, porque a fila passa a recusar mensagens para o contacto.

### Relatório da Fase 2 — o que mudou na prática

**Antes:** "PARAR" era tratado como outra mensagem qualquer.
**Agora:** o contacto recebe a confirmação uma vez, o agente cala-se, as tarefas pendentes são fechadas e o
dono recebe um aviso. Falta bloquear envios criados depois (fase 3) e mostrar o aviso no ecrã (fase 4).
**Para validar:** Cenários P1, P2 e P3.

---

## Checks de Validação

### Cenário P1 — Testes automáticos
- [ ] `pytest tests` do backend-crm sem falhas novas
- [ ] Pedidos de paragem detetados; frases normais ("posso cancelar a marcação?") não

### Cenário P2 — Playground, 3 agentes
- [ ] "PARAR" recebe a confirmação uma vez
- [ ] A mensagem seguinte não tem resposta
- [ ] "Qual é o horário de atendimento?" não é tratado como opt-out

### Cenário P3 — Envios (ambiente local)
- [ ] Prospeção, follow-up e lembrete não saem para quem pediu para parar
- [ ] Com marcação ativa, o opt-out vence
- [ ] Com pausa global ou bot já desligado: regista e avisa, sem confirmação

### Cenário P4 — Ecrã (ambiente local)
- [ ] O cartão do contacto mostra o motivo do aviso
- [ ] Reativar pede confirmação e volta a permitir envios

### Cenário C1 — Produção (antes de publicar, só leitura)
- [ ] Há quem use a prospeção em massa do agent-local, e com "Registar no CRM" desligado?

### Cenário C2 — Produção (depois de publicar)
- [ ] "PARAR" de um número de teste: confirmação, cartão com aviso, sem mais mensagens

---

## Ajustes Possíveis Pós-Implementação

- Formulações livres ("deixem-me em paz") ficam para `fix/travoes-handoff` (sinal da IA).
- Pedidos parciais ("não quero mensagens de promoção, só o lembrete") não são tratados.
