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

### Fase 1 — "💾 Guardar todos no CRM"

| Arquivo | O que muda |
|---|---|
| `agent-local/app/ui/main_screen.py` | Referência do botão (`_save_all_btn`), flag `_save_all_busy`, helper `_set_save_all_busy`, saída antecipada, `try/finally` no `_do` e escritas no label protegidas |
| `agent-local/tests/test_duplo_clique_lote.py` | Novo |

### Fase 2 — "📱 Prospectar agora →" / "📱 Prospectar seleccionados"

| Arquivo | O que muda |
|---|---|
| `agent-local/app/ui/main_screen.py` | `_prospect_selected` guarda `_bulk_prospect_dialog`; se houver um vivo, faz `lift()`/`focus()` em vez de criar outro |

---

## Checks de Validação

### Cenário A1 — Guardar todos no CRM
- [ ] Dois cliques seguidos → uma só thread; botão em "⏳ A guardar…" e desactivado
- [ ] Estado devolvido no fim (e no `finally`, mesmo com excepção) → clique seguinte funciona
- [ ] Popup fechado a meio → escritas no label não levantam nada, e o botão continua travado
- [ ] Lista de resultados vazia → não marca ocupado

### Cenário A2 — Prospectar
- [ ] Dois cliques seguidos → um só diálogo criado; o segundo faz `lift`/`focus` no que já existe
- [ ] Diálogo fechado → o clique seguinte cria um novo

### Cenário A3 — Nada partido à volta
- [ ] Os 77 testes já existentes continuam a passar
- [ ] Contraprova: com os ficheiros de `main`, os testes novos falham

### Cenário M1 — Na janela real
- [ ] Dois cliques no "💾 Guardar todos no CRM" verdadeiro → um só lote
- [ ] Fechar o popup a meio e voltar a carregar → continua a ser um só lote, sem erros na consola
- [ ] Dois cliques no "📱 Prospectar" verdadeiro → um só diálogo

---

## Ajustes Possíveis Pós-Implementação

- (a preencher no fim)
