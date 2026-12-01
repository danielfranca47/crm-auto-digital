# Kanban: só o quadro tem scroll horizontal

**Branch:** `fix/kanban-largura-ecra`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

No Kanban a página inteira deslizava para o lado e levava o `CrmHeader` atrás. O cabeçalho
deve ocupar a largura exata e só as colunas devem deslizar.

---

## Problemas Identificados (estado anterior)

1. **Página com 3024 px em qualquer computador:** a coluna de conteúdo do `AppShell` (`App.tsx`)
   era `flex-1` sem `min-w-0`.
2. **Texto `sr-only` fora do scroll:** introduzido no PR #150 (`LeadCard.tsx`); corrigindo só o
   ponto 1, a página ainda media 2508 px.
3. **Barra horizontal fora do ecrã:** em 1280×720 o quadro acabava em 821 px.
4. **Cabeçalho:** com a largura certa, a pesquisa ficava com cerca de 118 px em 1280 px.

---

## Abordagem

```
┌──────┬──────────────────────────────┐
│ menu │ CrmHeader (largura exata)    │
│      │ Quadro Kanban         botões │
│      │ [coluna][coluna][col →       │  só isto desliza
└──────┴──────────────────────────────┘
```

O texto do botão "Dashboard de Métricas" só aparece a partir de `2xl`: em `xl` (1280 px) voltaria
a apertar a pesquisa.

---

## Plano de Implementação

### Fase 1 — Largura e altura do quadro

**Objetivo:** página com a largura do ecrã e quadro com scroll próprio.

| Arquivo (`frontend-crm/src/`) | O que muda |
|---|---|
| `App.tsx` | `min-w-0` na coluna de conteúdo |
| `components/LeadCard.tsx` | `relative` no cartão |
| `components/KanbanBoard.tsx`, `KanbanColumn.tsx` | Quadro com a altura restante do ecrã; lista com scroll dentro da coluna |
| `components/CrmHeader.tsx`, `SearchAutocomplete.tsx` | Pesquisa com largura útil; não fixo em ecrãs baixos |

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `9766a9ae` | Largura, altura e cabeçalho |

### Relatório da Fase 1 — o que mudou na prática

**Antes:** para ver as últimas colunas, a página toda deslizava e o cabeçalho saía do ecrã.
**Agora:** cabeçalho e título ficam parados; só as colunas deslizam, com a barra sempre visível no
computador.
**Para validar:** Cenários P1 a P7 e C1.

### Fase 2 — Ajustes visuais (pedido de 30/11/2026)

**Objetivo:** barra de scroll visível, cartões com respiro no topo e pausa do bot com destaque de perigo.

| Arquivo (`frontend-crm/src/`) | O que muda |
|---|---|
| `index.css`, `components/KanbanBoard.tsx` | `.kanban-scrollbar`: 12px (era 6px), cor `primary` |
| `components/KanbanColumn.tsx` | 16px entre o título da coluna e o primeiro cartão |
| `components/CrmHeader.tsx` | Pausar o bot usa a variante `destructive` |

### Commits Fase 2

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `87b4fd7d` | Barra de scroll, espaço no topo e botão de pausar |

### Relatório da Fase 2 — o que mudou na prática

**Antes:** barra fina e cinzenta, cartões colados ao título e botão de pausar igual aos outros.
**Agora:** barra azul e mais alta, cartões com espaço no topo e botão de pausar vermelho. Com o bot
já pausado, o botão de retomar continua só com contorno vermelho, para os dois estados se distinguirem.
**Para validar:** Cenário P8.

### Fase 3 — Arrastar o fundo do quadro

**Objetivo:** deslizar o quadro arrastando uma zona livre, como no Trello.

| Arquivo (`frontend-crm/src/`) | O que muda |
|---|---|
| `hooks/useDragScroll.ts` (novo) | Gesto com o rato, com limiar de 4px e captura do ponteiro |
| `components/KanbanBoard.tsx` | `ref` e hook no contentor das colunas, só fora do modo empilhado |
| `index.css` | Cursor `grabbing` durante o gesto |

Decisões: sem inércia; listeners nativos e não do React, porque eventos de menus e diálogos em
portal borbulhariam até ao quadro; toque de fora, porque o deslize nativo já o cobre.

### Commits Fase 3

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `d677d645` | Arrastar o fundo do quadro |

### Relatório da Fase 3 — o que mudou na prática

**Antes:** o quadro só deslizava pela barra, pela roda do rato ou pelo touchpad.
**Agora:** basta pressionar uma zona livre e arrastar para o lado. Arrastar um cartão continua a
mover o lead.
**Para validar:** Cenários P9 a P14.

---

## Checks de Validação

### Cenário P8 — Ajustes visuais
- [x] Barra azul, espaço no topo das colunas e botão de pausar vermelho, nos dois temas e nos dois estados do bot
- **Validado em:** 30/11/2026, Chrome automatizado com API simulada: barra de 12px, 16px no topo; Firefox não testado

### Cenário P1 — Largura
- [x] 1920, 1280, 1024 e 812×375: página e cabeçalho com a largura exata; só o quadro desliza
- **Validado em:** 30/11/2026, Chrome automatizado com API simulada: inclui tema claro em 1280 px

### Cenário P2 — Altura
- [x] Sem scroll vertical da página no computador; barra visível; lista longa desliza na coluna
- **Validado em:** 30/11/2026, Chrome automatizado com API simulada: 1920, 1280 e 1024 px

### Cenário P3 — Retrato (375 px)
- [x] Empilhado e colapsar como antes
- **Validado em:** 30/11/2026, Chrome automatizado com API simulada: colapsar. Auto-expandir ao arrastar por toque não foi testado

### Cenário P4 — Arrastar
- [x] Para coluna visível e para uma fora da vista
- **Validado em:** 30/11/2026, Chrome automatizado com API simulada: o quadro deslizou 1744 px e a página 0; a categoria gravada foi a certa

### Cenário P5 — Cabeçalho
- [x] Pesquisa legível, sugestões por cima das colunas, botão do Dashboard por teclado
- **Validado em:** 30/11/2026, Chrome automatizado com API simulada: pesquisa com 345 px em 1280 px

### Cenário P6 — Menu e arquivados
- [x] Menu lateral fechado; "Ver Arquivados" ligado
- **Validado em:** 30/11/2026, Chrome automatizado com API simulada: 11 colunas, cartão arquivado sem barra de etapas

### Cenário P7 — Outras páginas
- [x] Nenhuma página do menu mais larga do que antes
- **Validado em:** 30/11/2026, Chrome automatizado com API simulada: 11 páginas em 1280 e 375 px. Dashboard, Prospecção e Follow-ups deixaram de transbordar em 375 px

### Cenário P9 — Deslizar pelo fundo
- [x] Espaço entre colunas, título e área vazia, nos dois sentidos e até aos limites; a página não se move
- **Validado em:** 30/11/2026, Chrome automatizado com API simulada: desliza 1:1, para em 0 e 1744 px, sem selecionar texto

### Cenário P10 — Cartões
- [x] Arrastar um cartão move o lead; deslocamento automático para colunas fora da vista mantém-se
- **Validado em:** 30/11/2026, Chrome automatizado com API simulada: categoria gravada certa; auto-deslocamento até 1744 px

### Cenário P11 — Controlos e diálogos
- [x] Clique no cartão, menu e WhatsApp funcionam; arrastar dentro de um diálogo não mexe no quadro
- **Validado em:** 30/11/2026, Chrome automatizado com API simulada: diálogo e menu abertos: quadro em 0. Os cliques em si foram validados na Fase 1 dos cartões e não mudaram

### Cenário P12 — Barras de scroll
- [x] Horizontal, vertical da coluna e roda do rato como antes
- **Validado em:** 30/11/2026, Chrome automatizado com API simulada: as três

### Cenário P13 — Fim do gesto
- [x] Largar fora termina; botões direito e do meio e clique simples não mexem
- **Validado em:** 30/11/2026, Chrome automatizado com API simulada: todos os casos, incluindo largar antes do limiar fora do quadro

### Cenário P14 — Sem efeito
- [x] 375 px em retrato, e quando tudo cabe no ecrã
- **Validado em:** 30/11/2026, Chrome automatizado com API simulada: retrato e ecrã de 3100 px; por toque em paisagem desliza como em main

### Cenário C1 — Conta real
- [ ] Quadro com leads reais: deslizar, arrastar e pesquisar, em computador e telemóvel

---

## Ajustes Possíveis Pós-Implementação

- Pesquisa (539 px) e Monitoramento (686 px) ainda transbordam em 375 px, por causas próprias.
- "Novo Lead" aparece no cabeçalho e no título do quadro.
