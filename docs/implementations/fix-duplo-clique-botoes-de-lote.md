# Fix — Guarda de duplo-clique nos outros botões de lote (M15)

**Branch:** `fix/duplo-clique-botoes-de-lote`
**Status:** Em andamento
**Autonomia:** manual
**Origem:** item M15 (Prioridade: MÉDIA) de `docs/plans/agent-local-melhorias-futuras-V3.md`,
nascido da graduação do M2

---

## Motivação

O M2 pôs guarda de duplo-clique no "📤 Enfileirar" do Kanban. O plano registou que
"💾 Guardar todos no CRM" e "📱 Prospectar agora →" tinham ficado de fora.

Ao ler o código, o diagnóstico do plano **não se confirma tal como estava
escrito** — os dois botões não "lançam a thread sem bloquear o botão". Os buracos
reais são outros, e estão descritos abaixo.

---

## Problemas Identificados (estado anterior)

1. **"💾 Guardar todos no CRM" — o popup trava, o "Fechar" destrava.**
   `_save_all_to_crm` abre um popup com `grab_set()`, que de facto trava o segundo
   clique… até o utilizador carregar em "Fechar". Esse botão está activo desde o
   primeiro segundo, com a thread ainda a correr. Fechar o popup a meio solta o
   `grab` e deixa o botão do header clicável outra vez → **segundo lote em
   paralelo com o primeiro**. Como `create_lead` só deduplica quando há telefone,
   os leads sem telefone entram duplicados.

2. **O mesmo gesto já rebenta sem haver segundo clique.** Depois de
   `popup.destroy()`, a thread continua a fazer `lbl.configure(...)` via
   `self.after(0, ...)` sobre um widget destruído — `TclError` na consola a cada
   lead restante.

3. **"📱 Prospectar agora →" não lança thread nenhuma.** Chama
   `_prospect_selected`, que abre o `BulkProspectDialog`; o envio real só começa
   noutro botão, dentro do diálogo. O risco aqui não é lote a dobrar, é **dois
   diálogos empilhados** sobre os mesmos leads. O mesmo handler serve o botão
   "📱 Prospectar seleccionados" da Pesquisa, por isso a guarda vai no handler.

---

## Abordagem

```
Fase 1 — "Guardar todos no CRM": guarda de ocupado, no padrão do M2
  _save_all_busy + _set_save_all_busy(busy)  →  botão "⏳ A guardar…", desactivado
  _do em try/finally                          →  estado sempre devolvido
  escritas no label protegidas por _widget_alive → fechar o popup a meio não rebenta

Fase 2 — "Prospectar agora →" / "Prospectar seleccionados": guarda por referência
  _bulk_prospect_dialog vivo  →  lift() + focus() e sai (não cria o segundo)
  (ocupado temporal não serve: o diálogo pode ficar aberto minutos)
```

---

## Plano de Implementação

### Fase 1 — "💾 Guardar todos no CRM" ✅ (commit `00cb6baa`)

| Arquivo | O que muda |
|---|---|
| `agent-local/app/ui/main_screen.py` | Referência do botão (`_save_all_btn`), flag `_save_all_busy`, helper `_set_save_all_busy`, saída antecipada, `try/finally` no `_do` e escritas no label protegidas |
| `agent-local/tests/test_duplo_clique_lote.py` | Novo |

### Fase 2 — "📱 Prospectar agora →" / "📱 Prospectar seleccionados" ✅ (commit `612fc0bb`)

| Arquivo | O que muda |
|---|---|
| `agent-local/app/ui/main_screen.py` | `_prospect_selected` guarda `_bulk_prospect_dialog`; se houver um vivo, faz `lift()`/`focus()` em vez de criar outro |

---

## Checks de Validação

### Cenário A1 — Guardar todos no CRM
- [x] Dois cliques seguidos → uma só thread; botão em "⏳ A guardar…" e desactivado *(2026-12-21)*
- [x] Estado devolvido no fim (e no `finally`, mesmo com excepção) → clique seguinte funciona *(2026-12-21)*
- [x] Popup fechado a meio → escritas no label não levantam nada, e o botão continua travado *(2026-12-21)*
- [x] Lista de resultados vazia → não marca ocupado; botão destruído também não rebenta *(2026-12-21)*
- [x] Header reconstruído a meio do lote (pesquisa nova) → o botão novo nasce já travado *(2026-12-21)*

### Cenário A2 — Prospectar
- [x] Dois cliques seguidos → um só diálogo criado; o segundo faz `lift`/`focus` no que já existe *(2026-12-21)*
- [x] Diálogo fechado → o clique seguinte cria um novo; os leads seleccionados chegam lá *(2026-12-21)*

### Cenário A3 — Nada partido à volta
- [x] 86 testes a passar (14 novos + 72 já existentes) *(2026-12-21)*
- [x] Contraprova de comportamento: com o `main_screen.py` de `main`, dois cliques dão **2 lotes** e **2 diálogos**; com a correcção, 1 e 1 *(2026-12-21)*

### Cenário M1 — Na janela real
- [x] Dois cliques no "💾 Guardar todos no CRM" verdadeiro → um só lote (3 leads, 3 chamadas) *(2026-12-21)*
- [x] Fechar o popup a meio e voltar a carregar → continua a ser um só lote, sem erros na consola *(2026-12-21)*
- [x] Dois cliques no "📱 Prospectar" verdadeiro → um só diálogo; fechado, o seguinte abre *(2026-12-21)*
- [⏭️] Contraprova **na janela real**: não é possível com este guião — o código de `main` não guarda referência do botão, por isso não há o que carregar programaticamente. A contraprova de comportamento (A3) cobre o mesmo *(2026-12-21)*

### Como foi testado

**Automático:** `tests/test_duplo_clique_lote.py` (14 testes: 9 do guardar, 5 do
prospectar), mais os 72 já existentes dos itens anteriores — 86 no total.
`tests/test_timeout_feedback.py` teve de receber as peças novas que
`_save_all_to_crm` passou a tocar.

**Contraprova:** guiões que contam lotes e diálogos sem depender dos nomes novos
— com o ficheiro de `main`, dois cliques dão 2 e 2; com a correcção, 1 e 1.

**Janela real** (CustomTkinter 6.0.0, `create_lead` e `BulkProspectDialog`
substituídos): 8/8, incluindo o gesto que motivou a fase 1 — fechar o popup a
meio do lote e voltar a carregar no botão.

**Nota:** `tests/test_bulk_prospect.py::test_subscriber_crm_saved_on_success`
falha — e falha igual em `main`, com o código desta branch fora. Não foi tocada
aqui.

## Ajustes Possíveis Pós-Implementação

- **O popup do "Guardar todos" não dá para cancelar.** O botão "Fechar" só
  esconde o progresso — a thread continua até ao fim. Dava para ter cancelamento
  a sério, como o `BulkProspectDialog` já tem (`_cancel_flag`).
- **`test_bulk_prospect.py::test_subscriber_crm_saved_on_success` está vermelho
  em `main`.** Não é desta branch; ninguém reparou até agora, o que sugere que
  esses testes não são corridos de propósito.
- **"✨ Gerar copies (local)" trava o botão mas não tem a guarda de entrada.**
  Usa `_gen_local_copies_btn.configure(state="disabled")` directamente; funciona,
  mas é o terceiro padrão diferente no mesmo ficheiro.
