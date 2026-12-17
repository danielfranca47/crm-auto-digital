# Tokens Orion inexistentes nos restantes ecrãs do Agente

**Branch:** `fix/tokens-orion-inexistentes`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

No `orion.css` existe um conjunto fechado de variáveis. Quando um ecrã escreve
`var(--o-naoexiste)` sem valor de recurso, a declaração fica inválida em tempo de cálculo e o
**browser descarta-a inteira, em silêncio** — sem erro na consola, sem aviso no build, sem
nada que o TypeScript veja. O comportamento está documentado em
[`docs/architecture/orion-design-system.md`](../architecture/orion-design-system.md).

A varredura desse doc mostra que a área do Agente tem o defeito em 10 ficheiros, em duas
famílias com sintomas diferentes.

### Grupo A — 26 declarações apagadas (sem valor de recurso)

| Token | Vezes | O que fica apagado |
|---|---|---|
| `--o-bg2` | 11 | fundo dos cartões da Camada 7 — **transparentes** sobre `--o-bg` |
| `--o-surface` | 5 | fundo dos cartões da página Tipos de Agentes — idem |
| `--o-active-b` | 4 | a borda que marca um item activo — fica **sem borda** |
| `--o-accent` | 3 | sublinhado do separador activo (`2px solid` → **0px**) e a cor de um link |
| `--o-card` | 1 | fundo do cartão de preset de agente |
| `--o-error` | 1 | cor do erro de upload de média |
| `--o-muted` | 1 | fundo da etiqueta de caso de uso |

O caso mais visível é o `AgentExportImportPanel.tsx`: o separador activo distingue-se **só**
por aquele sublinhado, que não chega a existir.

### Grupo B — 27 declarações com cor fixa (têm valor de recurso)

Funcionam, e é isso que as torna fáceis de não ver: o valor de recurso é uma cor literal,
igual nos dois temas e fora da paleta. São tons do Chakra UI, de um painel escrito para fundo
claro:

```
color:      var(--o-warning-text, #7b4f12)    ← castanho escuro
background: var(--o-warning-bg, #fffbeb)      ← creme quase branco
border:     1px solid var(--o-warning-border, #f6e05e)
```

Caixas quase brancas dentro da app escura. O mesmo em sucesso (`#f0fff4` / `#276749`), em erro
(`--o-danger, #e53e3e`, `--o-red, #f87171`) e num índigo `rgba(99,102,241,0.08)`.

---

## Abordagem

Só valores de estilo. O `orion.css` **não é tocado** — todos os substitutos já existem lá.

### Grupo A

| Inexistente | Passa a | Porquê |
|---|---|---|
| `--o-bg2`, `--o-surface`, `--o-card` | `--o-s1` | é o fundo de cartão do sistema (`.o-card`, `.o-stat-card`, `.o-layer-card`) |
| `--o-active-b` | `--o-act-b` | o nome certo da mesma família — ao lado dele, em `ServicePricingTables.tsx`, já está `--o-hot-b`, que existe |
| `--o-accent` | `--o-active` | é o acento do sistema |
| `--o-error` | `--o-hot` | é a cor de erro do sistema |
| `--o-muted` | `--o-s3` | superfície mais à frente, para a etiqueta assentar sobre o cartão |

### Grupo B

As famílias de estado do Orion têm exactamente as três partes de que estas caixas precisam
(texto · fundo ténue · borda):

| Inexistente | Passa a |
|---|---|
| `--o-warning-text` · `--o-warning-bg` · `--o-warning-border` | `--o-warn` · `--o-warn-dim` · `--o-warn-b` |
| `--o-success-text` · `--o-success-bg` · `--o-success-border` | `--o-active` · `--o-act-dim` · `--o-act-b` |
| `--o-danger`, `--o-red` | `--o-hot` |
| `--o-active-bg` (índigo) | `--o-act-dim` |

O valor de recurso sai junto com o nome: `var(--o-danger, #e53e3e)` passa a `var(--o-hot)`,
não a `var(--o-hot, #e53e3e)`. Deixar a cor literal lá dentro é o que mantém o problema vivo.

**O que fica igual de propósito:** nenhuma lógica, estrutura, texto ou classe. Só o nome
dentro de `var()`.

---

## Plano de Implementação

### Fase 1 — Grupo A (declarações apagadas)

9 ficheiros: `CamadaFluxoVenda` (12), `TiposAgentes` (5), `AgentExportImportPanel` (2),
`CamadaIdentidade` (2), e 1 em cada um de `CamadaApresentacao`, `CamadaConhecimento`,
`CamadaConhecimentoWizard`, `KnowledgeIngestPanel`, `ServicePricingTables`.

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | _(a registar)_ | |

### Fase 2 — Grupo B (cores literais fora da paleta)

4 ficheiros: `AgentExportImportPanel` (18), `CamadaFluxoVenda` (2), `CamadaIdentidade` (2),
`CustomVariablesManager` (2).

### Commits Fase 2

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | _(a registar)_ | |

---

## Checks de validação

- [ ] **Varredura do grupo A a zero** — nenhum `var(--o-...)` sem recurso que não exista
- [ ] **Varredura do grupo B a zero** — nenhum `var(--o-...)` com cor literal de recurso
- [ ] **Separador activo volta a ter sublinhado** — `border-bottom-width` de `0px` para `2px`
- [ ] **Cartões deixam de ser transparentes** — Camada 7 e Tipos de Agentes com `background-color` ≠ `rgba(0,0,0,0)`
- [ ] **Borda de item activo distingue-se da inactiva** — `border-color` diferente
- [ ] **As caixas de aviso/sucesso seguem o tema** — medem diferente no escuro e no claro (hoje medem igual, por estarem presas ao valor de recurso)
- [ ] **O diff é só troca de nome** — verificação mecânica: cada linha alterada difere da original apenas dentro de um `var(...)`
- [ ] **TypeScript** — mesma contagem de erros da `main`, zero nos ficheiros tocados
- [ ] **Antes/depois** dos ecrãs afectados, nos dois temas

---

## Ajustes Possíveis

_(a preencher no fim)_
