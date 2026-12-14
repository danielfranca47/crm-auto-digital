# Loading de esqueleto no Quadro Kanban

---

**Branch:** `feat/kanban-skeleton-loading`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

Ao abrir o CRM, o quadro Kanban (`/`) demora a aparecer e, durante esse tempo, o
utilizador vê o quadro **já montado mas vazio** — todas as colunas com contador `0`
e a frase de "Nenhum lead" de cada coluna (`emptyHint`). Isso parece uma conta sem
leads nenhuns, e não um carregamento em curso.

Causa raiz: o `LeadsContext` não expõe nenhum estado de carregamento. `columns`
começa como `[]` e só é preenchido quando `reloadAllLeads()` responde. O
`KanbanBoard` só distingue dois casos — erro (`leadsError`) ou dados — nunca
"ainda a carregar".

> Esta mudança melhora a *percepção* de velocidade, não o tempo real de resposta
> do `GET /api/leads`. Reduzir o tempo em si é trabalho separado (medir o endpoint
> no backend-crm) e não entra nesta implementação.

---

## Problemas Identificados (estado anterior)

1. **Sem estado de carregamento no contexto:** `frontend-crm/src/contexts/LeadsContext.tsx:184`
   — `columns` arranca em `[]` e a interface `LeadsContextType` não tem nenhum
   campo que distinga "vazio porque ainda não carregou" de "vazio porque não há leads".

2. **Colunas vazias enganam o utilizador:** `frontend-crm/src/components/KanbanColumn.tsx:111`
   — com `column.leads.length === 0` mostra sempre o `emptyHint` ("Nenhum lead"),
   mesmo durante o primeiro carregamento.

3. **`reloadAllLeads()` é chamado em muitos sítios** (polling de 30 s, `moveLead`,
   `addLead`, `pauseAllBots`) — qualquer flag de loading ingénua faria o esqueleto
   piscar a cada refresh em segundo plano.

---

## Abordagem

```
Abrir /  → LeadsProvider monta, leadsLoading = true
  → KanbanBoard mostra KANBAN_COLUMNS como colunas de esqueleto
     (título e cor reais, contador e cartões a pulsar)
  → reloadAllLeads() responde (sucesso OU erro) → leadsLoading = false (uma só vez)
     ├─ sucesso → colunas reais com os leads
     └─ erro    → Alert "Não foi possível carregar os leads" já existente
  → polling de 30 s e mutações chamam reloadAllLeads() de novo,
     mas leadsLoading nunca volta a true → sem piscar
```

---

## Plano de Implementação

### Fase 1 — Estado de loading + colunas de esqueleto

**Objetivo:** durante o primeiro carregamento, mostrar colunas com cartões em
esqueleto em vez de colunas vazias.

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/contexts/LeadsContext.tsx` | Novo estado `leadsLoading` (começa `true`); desligado num `finally` em `reloadAllLeads()` e nos early-returns do effect inicial; adicionado à interface e ao `value` |
| `frontend-crm/src/components/KanbanColumnSkeleton.tsx` | **Novo** — espelha a estrutura visual de `KanbanColumn` com `Skeleton` de `@/components/ui/skeleton` |
| `frontend-crm/src/components/KanbanBoard.tsx` | Consome `leadsLoading`; quando `true`, renderiza `KANBAN_COLUMNS` como esqueleto em vez de `filteredColumns` e dos arquivados |

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `e4f4a605` | loading de esqueleto no quadro Kanban |

**Detalhes do commit `e4f4a605`:**
- `frontend-crm/src/contexts/LeadsContext.tsx` — `leadsLoading` começa `true`;
  `reloadAllLeads()` ganhou um `finally` que só o desliga (nunca liga), e o effect
  inicial desliga-o nos casos em que nada é carregado (rota pública, sem token,
  sem plano ativo), para o esqueleto não ficar preso
- `frontend-crm/src/components/KanbanColumnSkeleton.tsx` — novo; `aria-hidden`,
  3 cartões em esqueleto, título e cor reais da coluna, `fullWidth` para o telemóvel
- `frontend-crm/src/components/KanbanBoard.tsx` — consome `leadsLoading` e troca
  as colunas reais pelas de esqueleto durante o primeiro carregamento

**Verificações feitas:** `npx tsc --noEmit` sem erros e `npm run build` a passar.

### Relatório da Fase 1 (linguagem simples)

Antes, ao abrir o CRM, o quadro aparecia vazio durante o tempo de carregamento:
todas as colunas com `0` e a frase "Nenhum lead". Parecia uma conta sem leads.

Agora, nesse mesmo tempo, aparecem as colunas com os nomes e cores certos e, dentro
delas, cartões cinzentos a pulsar — o sinal visual de "está a carregar". Quando os
dados chegam, os cartões cinzentos dão lugar aos leads reais. O cabeçalho, a pesquisa
e os botões continuam utilizáveis durante o carregamento.

Dois cuidados que ficaram tratados: o esqueleto não volta a aparecer a cada
atualização automática (de 30 em 30 segundos) nem ao arrastar um lead, e se o
servidor falhar o esqueleto some e aparece o aviso de erro que já existia.

⚠️ Isto deixa a espera *menos incómoda*, mas não torna o carregamento mais rápido.
Se o tempo em si for o incómodo principal, isso é um trabalho à parte: medir o
`GET /api/leads` no backend.

---

## Checks de Validação

### Cenário V1 — Esqueleto no primeiro carregamento
- [ ] Abrir `/` com o backend-crm a responder devagar (DevTools → Network → Slow 3G)
- [ ] Confirmar: colunas com cartões a pulsar, **não** "Nenhum lead"
- [ ] Confirmar: cabeçalho, título "Quadro Kanban" e botões continuam visíveis e clicáveis

### Cenário V2 — Esqueleto some quando os dados chegam
- [ ] Deixar o carregamento terminar
- [ ] Confirmar: esqueleto substituído pelos leads reais, contadores corretos

### Cenário V3 — Polling e mutações não fazem o esqueleto voltar
- [ ] Esperar mais de 30 s no quadro (polling) — esqueleto não reaparece
- [ ] Arrastar um lead entre colunas — esqueleto não reaparece

### Cenário V4 — Erro de rede
- [ ] Desligar o backend-crm e recarregar `/`
- [ ] Confirmar: aparece o `Alert` de erro e o esqueleto some (não fica preso)

### Cenário V5 — Telemóvel (coluna empilhada)
- [ ] Modo telemóvel do DevTools (ecrã estreito, vertical)
- [ ] Confirmar: esqueleto empilha na vertical, à largura toda, sem partir o layout

---

## Ajustes Possíveis Pós-Implementação

- Medir o `GET /api/leads` no backend-crm: o esqueleto trata do sintoma, não do
  tempo de resposta em si.
- O número de cartões em esqueleto por coluna é fixo (3). Poderia ser derivado do
  último contador conhecido, guardado em `localStorage`, para o layout "aterrar"
  mais perto do real.
