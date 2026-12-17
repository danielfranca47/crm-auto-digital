# Tokens Orion inexistentes nos restantes ecrãs do Agente

**Branch:** `fix/tokens-orion-inexistentes`
**Status:** Checks todos validados — pronto a graduar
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
| 1 | `f7df0b4d` | 26 trocas de token em 9 ficheiros |

### Fase 2 — Grupo B (cores literais fora da paleta)

4 ficheiros: `AgentExportImportPanel` (18), `CamadaFluxoVenda` (2), `CamadaIdentidade` (2),
`CustomVariablesManager` (2).

### Commits Fase 2

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `b2114c80` | 29 trocas em 5 ficheiros, com as cores literais retiradas |

### Fase 3 — não planeada: o sublinhado continuava apagado

Medir no DOM real mostrou que a Fase 1 não chegava ao caso principal. Em
`AgentExportImportPanel.tsx` o objecto de estilo tinha `borderBottom` declarado
**duas vezes**, com `border: 'none'` pelo meio. Em JavaScript a chave repetida
mantém a posição da primeira e fica com o valor da última, por isso o sublinhado
era aplicado **antes** do `border: 'none'` — e apagado por ele.

Já estava assim em `origin/main`, e o TypeScript até o assinalava
(`TS1117: An object literal cannot have multiple properties with the same name`),
sem que ninguém o tivesse corrigido. Sem esta fase, a troca de token neste ecrã
não produzia efeito nenhum.

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `a5745d8a` | chave repetida removida, `borderBottom` depois do `border: 'none'` |

---

## Checks de validação

Medidos com `puppeteer-core` sobre o Chrome instalado, nos dois temas, comparando a `main`
(porta 5173, o servidor do utilizador) com o ramo (porta 8080).

- [x] **Varredura do grupo A a zero** — nenhum `var(--o-...)` sem recurso por definir *(17/12/2026)*
- [x] **Varredura do grupo B a zero** — e apanhou um ficheiro que a lista inicial não tinha, `CamadaQualificacao.tsx`, com `--o-error` na forma com recurso *(17/12/2026)*
- [x] **Separador activo volta a ter sublinhado** — `0px / none` → `2px solid`, `rgb(126,207,184)` no escuro e `rgb(12,110,82)` no claro; o inactivo fica `2px solid transparent` *(17/12/2026)*
- [x] **Cartões deixam de ser transparentes** — cartão de gatilho da Camada 7: `rgba(0,0,0,0)` → `rgb(14,14,26)`; cartões de Tipos de Agentes: `rgba(0,0,0,0)` → `rgb(14,14,26)` no escuro e `rgb(255,255,255)` no claro *(17/12/2026)*
- [x] **As caixas de aviso/sucesso seguem o tema** — das 16 expressões medidas, **13 tinham a cor presa** (idêntica nos dois temas: 4 transparentes, 9 em cores fixas do Chakra); **depois, as 16 seguem o tema** *(17/12/2026)*
- [x] **O diff é só troca de nome** — Fase 1: 26 linhas removidas, 26 adicionadas; Fase 2: 16 e 16. Verificação mecânica (apagar cada `var(...)`, incluindo parênteses aninhados, e comparar): **zero** alterações fora de um `var()` *(17/12/2026)*
- [x] **TypeScript** — ramo 60 erros, `main` 62. As duas diferenças estão explicadas: `TS1117` em `AgentExportImportPanel.tsx` é o erro da chave repetida que a Fase 3 **corrigiu**; `TS2739` em `KanbanBoard.tsx` (ficheiro não tocado, byte a byte igual nos dois) aparece só na `main` porque o `node_modules` dela está danificado — o `@dnd-kit/core` tem 108 ficheiros `.d.ts` contra 130 numa instalação limpa, com directórios inteiros em falta *(17/12/2026)*
- [x] **Antes/depois** dos ecrãs afectados, nos dois temas — capturas da Camada 7, do painel Exportar/Importar e de Tipos de Agentes *(17/12/2026)*

---

## Ajustes Possíveis

- **O `node_modules` do `frontend-crm` do utilizador está incompleto.** Três sintomas
  independentes: falta `@alloc/quick-lru` (o Vite não arranca — "Failed to load PostCSS
  config"), falta a pasta `.bin`, e o `@dnd-kit/core` está truncado. O servidor em 5173
  só funciona porque já estava a correr antes; um reinício falha. Resolve-se com um
  `npm ci` — não é alteração de código, é manutenção da máquina.
- Os ecrãs do Agente estão escritos com estilos em linha, não com as classes `.o-*` do
  sistema, que já trazem borda, raio, foco e os dois temas. Foi isso que permitiu que
  estes tokens inventados passassem despercebidos tanto tempo. Passar os ecrãs para as
  classes do sistema é um trabalho de apresentação à parte, com âmbito próprio.
