# Follow-up enviado para o número do próprio negócio

**Branch:** `fix/destino-follow-up`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

Um teste interno de 07/12/2026, com o fornecedor de WhatsApp simulado, mostrou que o follow-up automático de um
contacto era enviado para o número do próprio negócio. O plano foi aprovado nessa data.

## Problema

`resolve_followup_tick_channel_context` devolvia em `phone` o `phone_e164` da ligação WhatsApp, e
`whatsapp_execution_context` usava-o como destino de follow-ups, check-in e lembretes.

## Fase 1 — destino é o telefone do contacto

- `backend-crm/services/followup_channel_context.py`: `phone` vem de `leads.phone` (filtrado por `user_id`); a
  ligação só escolhe a instância. Sem telefone no contacto, o envio fica sem destino e falha.
- `backend-crm/tests/test_followup_channel_context.py`: ligação com `phone_e164` preenchido. Falhava antes da
  correção; os testes de follow-up do `backend-crm` passam depois (50).

**Commit:** `bfccf8a`

### Checks

- [x] Teste automatizado falha antes e passa depois (07/12/2026)
- [ ] Num WhatsApp real, um follow-up automático chega ao contacto

## Fora do âmbito (por corrigir)

- **Lembretes de marcação não são enviados:** `_execute_appointment_reminder_pipeline`
  (`backend-executors/app/runners/whatsapp.py`) só regista o outbound como `reserved` e conclui o job; nunca chama
  `core_client.send_whatsapp_message`. A mensagem aparece na conversa sem ter saído.
- **Check-in de pré-agendamento:** `whatsapp.preagendamento.checkin` não está na lista por omissão de
  `WHATSAPP_WORKER_TYPES` (`backend-executors/app/workers/whatsapp_worker.py`). Falta confirmar o valor em produção.
