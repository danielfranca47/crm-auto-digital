# Fix — Falsos "erros" por timeout do cliente HTTP (M1)

**Branch:** `fix/timeout-falsos-erros-crm-client`
**Status:** Em andamento
**Autonomia:** manual
**Origem:** item M1 (Prioridade: ALTA) de `docs/plans/agent-local-melhorias-futuras-V3.md`

---

## Motivação

O backend responde `200 OK`, o cliente desiste antes por timeout, e o utilizador
é informado de que houve erro. Já aconteceu reportar "3 erros" num lote de 20 em
que todas as chamadas tinham corrido bem no servidor.

Causa raiz: nenhuma camada distingue *"falhou"* de *"não sei se falhou"*. O
timeout chega como exceção, é contado como erro e o detalhe perde-se.

---

## Problemas Identificados (estado anterior)

1. **Exceção engolida sem distinção (`agent-local/app/ui/main_screen.py:577`):**
   `_save_all_to_crm` faz `except Exception: errors += 1`. Um timeout num POST
   que o servidor completou conta como erro, e nem o motivo é registado — não vai
   para o `logger` nem é mostrado.

2. **Timeouts curtos e espalhados (`agent-local/app/crm_client.py`):** 15 s em
   quase todas as escritas, com o número repetido à mão em cada chamada. O
   Railway de produção arranca a frio; a primeira chamada de um lote é a que
   estoura. Nada impede uma chamada nova de nascer sem timeout nenhum.

3. **Repetir é seguro nuns sítios e perigoso noutros, e o código não distingue:**
   - `POST /api/leads` é idempotente por telefone (`backend-crm/routes/leads.py`
     procura `user_id + phone` e devolve `status: "exists"`), por isso repetir é
     seguro — desde que o lead tenha telefone.
   - `POST /api/prospeccao/whatsapp/enqueue` **não** é: só ignora job já pendente
     quando `(lead_id, message_id)` coincide, e uma mensagem escrita à mão cria
     `message_id` novo a cada chamada — repetir cria job a dobrar (a mesma raiz
     do M2, do lado do servidor).

---

## Abordagem

```
Chamada ao CRM
  ├─ é idempotente (GET, create_lead com telefone, PATCH categoria)?
  │    → timeout → repete 2x (1 s, 3 s) → quase sempre acaba em sucesso ou "exists"
  └─ não é (enqueue de WhatsApp/Email)?
       → timeout → NÃO repete → "sem resposta a tempo, pode ter sido enfileirado"
                                 + recarregar Kanban/Pendentes (verdade do servidor)
```

---

## Plano de Implementação

### Fase 1 — Timeouts centralizados + repetição só no idempotente

**Objetivo:** o cliente deixa de desistir cedo, e repete só onde é seguro

| Arquivo | O que muda |
|---|---|
| `agent-local/app/crm_client.py` | Constantes `_T_READ`/`_T_WRITE`/`_T_HEAVY`; timeout por omissão no `_request`; novo `_request_idempotent` com 2 repetições em timeout/erro de ligação |
| `agent-local/tests/test_crm_client_timeouts.py` | Novo: repete o idempotente, não repete o enqueue, não repete erro HTTP |

### Fase 2 — Os dois ecrãs passam a dizer a verdade

| Arquivo | O que muda |
|---|---|
| `agent-local/app/ui/main_screen.py` | `_save_all_to_crm`: separa "erro real" de "sem resposta a tempo" e regista o motivo; `_enqueue_selected_leads`: em timeout mostra aviso e recarrega em vez de "✗ Erro" |

---

## Checks de Validação

### Cenário A1 — Repetição no idempotente (teste automatizado)
- [ ] `create_lead` com 2 timeouts e sucesso à 3.ª → 1 lead, sem exceção, 3 chamadas
- [ ] `create_lead` com erro HTTP → 1 chamada só (não repete)
- [ ] `enqueue_whatsapp` com timeout → 1 chamada só e propaga (não duplica job)

### Cenário A2 — Nenhuma chamada sem timeout
- [ ] Varredura do módulo: todas as chamadas HTTP têm timeout, e as escritas usam `_T_WRITE`

### Cenário A3 — Contagem honesta no "Guardar todos no CRM"
- [ ] Timeout persistente num lead → resumo diz "sem resposta", não "erro"
- [ ] Erro HTTP real → continua a aparecer como erro, com motivo registado

### Cenário M1 — Na janela real
- [ ] Popup de "Guardar todos no CRM" com 2 timeouts seguidos acaba em "guardados", não em erros
- [ ] Enfileirar com timeout mostra o aviso e recarrega o Kanban

---

## Ajustes Possíveis Pós-Implementação

- `app/auth.py` tem os mesmos 15 s em todas as chamadas (login, refresh). Mesmo
  risco de arranque a frio, mas fora do âmbito do M1 (fluxos de dados).
- Reutilizar uma `requests.Session` em `crm_client.py` (hoje é um
  `requests.request` solto por chamada) pouparia o aperto de mão TLS em lotes
  grandes.
