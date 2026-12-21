# Fix — Falsos "erros" por timeout do cliente HTTP (M1)

**Branch:** `fix/timeout-falsos-erros-crm-client`
**Status:** Checks validados — pronto a graduar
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

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `0d46992c` | timeouts nomeados + `_request_idempotent` + 14 testes |

### Fase 2 — Os dois ecrãs passam a dizer a verdade

| Arquivo | O que muda |
|---|---|
| `agent-local/app/ui/main_screen.py` | `_save_all_to_crm`: separa "erro real" de "sem resposta a tempo" e regista o motivo; `_enqueue_selected_leads`: em timeout mostra aviso e recarrega em vez de "✗ Erro" |
| `agent-local/tests/fake_ctk.py` | Novo: customtkinter falso partilhado, widgets que registam texto/estado |
| `agent-local/tests/test_timeout_feedback.py` | Novo: 10 testes do que o utilizador vê nos dois ecrãs |

### Commits Fase 2

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `68b9d0a8` | contagem honesta nos dois ecrãs + 10 testes + fake_ctk partilhado |

---

## Checks de Validação

### Cenário A1 — Repetição no idempotente (teste automatizado)
- [x] `create_lead` com 2 timeouts e sucesso à 3.ª → 1 lead, sem exceção, 3 chamadas
- [x] `create_lead` com erro HTTP → 1 chamada só (não repete)
- [x] `create_lead` **sem telefone** → não repete (não há deduplicação que o torne seguro)
- [x] `enqueue_whatsapp`/`enqueue_email`/polling com timeout → 1 chamada só e propaga
- **Validado em:** 21/12/2026 — `tests.test_crm_client_timeouts`, 14/14

### Cenário A2 — Nenhuma chamada sem timeout
- [x] Varredura do módulo: nenhum `timeout=<número>` solto; todas as chamadas passam
      uma constante nomeada; `_T_READ ≤ _T_WRITE ≤ _T_HEAVY`
- **Validado em:** 21/12/2026 — `TimeoutsDeclaradosTest`, incluído nos 14 acima

### Cenário A3 — Contagem honesta no "Guardar todos no CRM"
- [x] Timeout persistente → resumo diz "sem resposta a tempo (pode ter sido guardado)"
- [x] Erro HTTP real → continua erro, agora com o motivo (ex.: "HTTP 400")
- [x] Lote misto → "✓ 1 guardado · ⟳ 1 já existia · ⚠ 1 sem resposta" em vez de "✗ 1 erro"
- **Validado em:** 21/12/2026 — `tests.test_timeout_feedback`, 10/10
- **Contraprova:** com o `main_screen.py` de `main` (84568928), 6 destes testes
  falham — o timeout aparecia como `✗ 1 erro`, e o lote misto como
  `✓ 1 guardado   ⟳ 1 já existia   ✗ 1 erro`

### Cenário M1 — Na janela real
- [x] "Guardar todos no CRM" com 2 timeouts seguidos acaba em `✓ 2 guardados`
      (4 chamadas HTTP — o cliente repetiu sozinho), sem nenhum erro no resumo
- [x] Enfileirar com timeout persistente mostra
      `⚠ Sem resposta a tempo — pode ter sido enfileirado`, **não** repete o
      enfileiramento (1 chamada) e recarrega o Kanban
- **Validado em:** 21/12/2026, janela verdadeira (CustomTkinter 6.0.0), cliques
  disparados nos widgets reais e `requests.request` substituído por um duplo que
  estoura por timeout. 9/9 verificações.
- **Não coberto:** o comportamento contra o backend de produção a arrancar a frio
  — é precisamente o que os timeouts maiores pretendem absorver, mas depende de
  uma conta real e envia dados reais.

---

## Ajustes Possíveis Pós-Implementação

- `app/auth.py` tem os mesmos 15 s em todas as chamadas (login, refresh). Mesmo
  risco de arranque a frio, mas fora do âmbito do M1 (fluxos de dados).
- Reutilizar uma `requests.Session` em `crm_client.py` (hoje é um
  `requests.request` solto por chamada) pouparia o aperto de mão TLS em lotes
  grandes.
