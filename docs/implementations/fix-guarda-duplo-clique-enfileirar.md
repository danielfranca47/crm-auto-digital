# Fix — Guarda contra duplo-clique em "Enfileirar" (M2)

**Branch:** `fix/guarda-duplo-clique-enfileirar`
**Status:** Checks validados — pronto a graduar
**Autonomia:** manual
**Origem:** item M2 (Prioridade: ALTA) de `docs/plans/agent-local-melhorias-futuras-V3.md`

---

## Motivação

No Kanban do agent-local, clicar "📤 Enfileirar" duas vezes seguidas cria jobs
duplicados: 2 leads seleccionados passam a 4 jobs. O utilizador não tem como
perceber que a primeira chamada já estava a decorrer, porque o botão continua
normal e clicável.

Causa raiz: os dois handlers do botão lançam uma thread e não guardam estado de
"a correr". O único efeito visível é pôr o campo de mensagem em
`state="disabled"` — o botão fica livre, e a selecção (`self._kanban_selected`)
só é limpa no fim, já dentro do `_after`. Durante toda a chamada HTTP os mesmos
`lead_ids` estão disponíveis para um segundo envio.

---

## Problemas Identificados (estado anterior)

1. **Botão sem guarda (`agent-local/app/ui/main_screen.py:1858`):** o
   `CTkButton` de "📤 Enfileirar" é criado sem referência guardada e chama
   `_enqueue_selected_leads` (assinante) ou `_send_selected_local_leads`
   (local) sem qualquer verificação de chamada em curso.

2. **Janela de duplicação longa no modo local
   (`main_screen.py:2808`):** `_send_selected_local_leads` dorme 25–60 s entre
   leads, portanto a janela de duplo-clique dura minutos, não milissegundos.

3. **Estado preso após excepção (`main_screen.py:2818`):** o `_do` do modo local
   não tem `try/except`. Uma falha a meio do loop (ex.: Selenium) impede o
   `_after` de correr, e o campo de mensagem fica desactivado para sempre, sem
   aviso nenhum ao utilizador.

4. **Sem feedback de progresso:** o campo de mensagem a cinzento passa
   despercebido; nada no botão indica que o envio está a decorrer.

---

## Abordagem

Um único sinalizador de ocupado na `MainScreen`, partilhado pelos dois handlers
e sempre limpo num `finally`:

```
Clique em "📤 Enfileirar"
  → _bulk_enqueue_busy já True?  → return (não faz nada)
  → _set_bulk_enqueue_busy(True) → botão "⏳ A enfileirar…" + cinzento
                                   campo de mensagem desactivado
  → thread faz o trabalho
     ├─ sucesso → toast + recarregar Kanban
     └─ erro    → toast de erro
  → finally → _set_bulk_enqueue_busy(False)  (sempre, mesmo com excepção)
```

---

## Plano de Implementação

### Fase 1 — Guarda de ocupado nos dois handlers

**Objetivo:** um clique = um lote de jobs, com estado sempre devolvido

| Arquivo | O que muda |
|---|---|
| `agent-local/app/ui/main_screen.py` | `_build_prospectar`: inicializa `_bulk_enqueue_busy`, guarda `_bulk_enqueue_btn`; novo helper `_set_bulk_enqueue_busy`; guarda + `try/finally` em `_enqueue_selected_leads` e `_send_selected_local_leads` |

```python
# ANTES — nada impede o segundo clique
lead_ids = list(self._kanban_selected.keys())
if not lead_ids:
    return
...
if hasattr(self, "_bulk_msg_entry"):
    self._bulk_msg_entry.configure(state="disabled")

# DEPOIS — segundo clique sai sem efeito
lead_ids = list(self._kanban_selected.keys())
if not lead_ids:
    return
if getattr(self, "_bulk_enqueue_busy", False):
    return
self._set_bulk_enqueue_busy(True)
```

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `ca127a39` | guarda de duplo-clique nos dois handlers + 8 testes + doc de arquitectura |

---

## Checks de Validação

### Cenário A1 — Dois cliques criam só um lote (teste automatizado)
- [x] `python -m unittest tests.test_enqueue_guard` passa — 8/8
- [x] O teste prova: dois cliques seguidos → 1 thread criada (não 2), nos dois modos
- **Validado em:** 21/12/2026 — contraprova feita: com as duas linhas da guarda
  removidas do código, 3 dos 8 testes falham (`2 != 1`); repostas, voltam a passar

### Cenário A2 — Estado devolvido no fim
- [x] Depois do `finally`, `_bulk_enqueue_busy` volta a `False` e um novo clique passa
- [x] Com excepção na thread, o estado também é devolvido (não fica preso)
- **Validado em:** 21/12/2026 — `test_finally_devolve_estado_mesmo_com_excepcao`
  corre a thread a sério com `enqueue_whatsapp` a rebentar e confirma botão
  `normal` no fim

### Cenário M1 — Duplo-clique real no Kanban (assinante)
- [x] Seleccionar 2 leads, carregar duas vezes rápido em "📤 Enfileirar"
- [x] Confirmar: botão fica "⏳ A enfileirar…" e cinzento; segundo clique sem efeito
- [x] Confirmar: 1 só lote com os 2 leads (não 2 lotes), e os 2 leads movidos
      para "Em Andamento"
- **Validado em:** 21/12/2026, na janela verdadeira (CustomTkinter 6.0.0, venv da
  worktree). Os cliques foram disparados por código nos widgets reais
  (`CTkCheckBox.toggle()` e `CTkButton.invoke()`, que respeita o `state`), com
  `crm_client` substituído por duplos que contam as chamadas e demoram 2 s a
  responder — é dentro dessa janela que os cliques 2 e 3 entram. 8/8 verificações.
- **Contraprova no mesmo ecrã:** com o `main_screen.py` da versão anterior
  (`3fb40160`) em vez do novo, os 3 cliques deram **3 lotes** — o bug reproduz-se
  tal como descrito no M2.
- **Não coberto:** a contagem de jobs no CRM de produção. O `BACKEND_URL` por
  omissão aponta para o Railway de produção, e enfileirar ali com uma conta real
  envia mensagens reais a leads reais; por isso o lado do servidor ficou com
  duplos.

### Cenário M2 — Duplo-clique real no Kanban (conta local)
- [x] O mesmo na conta local (envio por WhatsApp Web)
- [x] Confirmar: botão bloqueado durante todo o envio, incluindo as pausas entre leads
- **Validado em:** 21/12/2026 — mesma técnica, com `app.whatsapp_client` falso e a
  pausa entre leads encurtada. 3 cliques → **2 envios** (1 por lead), botão
  bloqueado do princípio ao fim e devolvido ao normal no final. 6/6 verificações.

---

## Relatório da Fase 1 (21/12/2026)

O botão "📤 Enfileirar" passou a bloquear-se a si próprio. Ao primeiro clique
muda para "⏳ A enfileirar…", fica cinzento e deixa de aceitar cliques até o
lote acabar; o campo de mensagem continua bloqueado como antes. Um segundo
clique durante esse tempo não faz nada — é por isso que deixam de aparecer jobs
a dobrar.

Quando o lote termina (com sucesso ou com erro), o botão volta sempre ao normal.
Essa volta está garantida em dois sítios ao mesmo tempo, de propósito: no fim
normal e numa rede de segurança que corre mesmo que algo rebente a meio. Antes,
uma falha no envio local deixava o campo de mensagem desactivado para sempre e
sem aviso nenhum; agora aparece um aviso de erro, como já acontecia na conta de
assinante.

Falta só confirmar na app a correr (os dois cenários manuais abaixo).

---

## Ajustes Possíveis Pós-Implementação

- O mesmo padrão aplica-se a "💾 Guardar todos no CRM" (Pesquisa) e a
  "📱 Prospectar agora →", que também não têm guarda — fora do âmbito do M2.
- M1 (timeout agressivo do cliente HTTP em `crm_client.py`) continua por
  resolver e é o item vizinho de prioridade ALTA no mesmo plano.
