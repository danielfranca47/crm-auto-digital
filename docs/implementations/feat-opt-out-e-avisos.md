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
