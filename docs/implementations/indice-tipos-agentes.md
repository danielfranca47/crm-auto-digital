# Índice fixo na página Tipos de Agentes

---

**Branch:** `feat/indice-tipos-agentes`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

A página **Tipos de Agentes** (`/agentes-info`) é longa: tem 7 secções e os 3 agentes com pipelines que abrem e fecham. Para navegar só existiam 2 botões no topo e os 3 cartões do início. O utilizador pediu um índice fixo à direita com as secções, que destaque a secção que está a ser lida.

---

## Problemas Identificados (estado anterior)

1. **Sem navegação pela página:** `frontend-crm/src/pages/TiposAgentes.tsx`. Para chegar ao Glossário ou a um agente era preciso rolar à mão por milhares de píxeis.
2. **Secções sem âncora:** o início e a secção "Pipeline completo por tipo de agente" não tinham `id`.
3. **`sticky` não funciona nas páginas Orion:** o `.orion-shell` (`frontend-crm/src/styles/orion.css`) tem `overflow-x: hidden`, que anula `position: sticky`. Isso também faz a topbar desta página sair do ecrã ao rolar (já acontecia antes; fica nos Ajustes Possíveis).

---

## Abordagem

```
scroll (listener que já existia para a barra de progresso)
  → findActiveTocId(): última secção cujo topo passou da linha 80px
    (topbar 56px + folga); no fim da página, "Perguntas frequentes"
  → activeId
  → <PageIndex>: link ativo com aria-current="location"
                 marcador de 2px desliza até ele, na cor da secção
                 (cor do agente nos 3 agentes; --o-active nas outras)
```

O índice é `position: fixed` (não `sticky`, ver problema 3) dentro de um `<aside className="hidden xl:block">` de 200px ao lado da coluna de 960px. Abaixo de 1280px fica escondido e a página fica igual à anterior.

Design: só tokens Orion existentes (`--o-b1`, `--o-sub`, `--o-text`, `--o-active`) e as cores dos agentes já usadas na página, que aparecem só no marcador e nos pontos, nunca em texto. Título "Nesta página" em minúsculas, sem números nas entradas.

---

## Plano de Implementação

### Fase 1 — Índice com secção ativa

**Objetivo:** índice fixo à direita, com destaque da secção lida e clique que leva à secção.

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/pages/TiposAgentes.tsx` | `AGENT_COLOR` e `TOC` ao nível do módulo; `findActiveTocId()`; componente `PageIndex`; estado `activeId` no listener de scroll; `id="s-topo"` e `id="s-pipelines"`; contentor flex com o `<aside>` |

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | _(a registar)_ | feat: índice fixo com secção ativa na página Tipos de Agentes |

---

## Checks de Validação

Teste automatizado com puppeteer-core e Chrome, num Vite próprio (porta 5191) que serve a página da branch com a API simulada: 100/100 verificações.

### Cenário P1 — Índice visível à direita em ecrã largo, fixo ao rolar
- [x] A 1440px o índice aparece à direita
- [x] Ao rolar por todas as secções, o índice fica a 96px do topo
- **Validado em:** 11/12/2026 (automatizado), nos temas escuro e claro

### Cenário P2 — Destaque acompanha a secção lida
- [x] Ao abrir: "Visão geral" ativa
- [x] Rolar até cada uma das 8 secções seguintes muda o ativo e o marcador alinha com o link
- [x] Nos 3 agentes o marcador fica com a cor do agente e "Os 3 agentes em detalhe" fica destacado como pai
- [x] No fim da página: "Perguntas frequentes" ativa
- **Validado em:** 11/12/2026 (automatizado), nos temas escuro e claro

### Cenário P3 — Clicar numa entrada leva à secção certa
- [x] Glossário, Assistente Comercial, Inbound e outbound, SDR de Alto Ticket e Visão geral: a secção fica no topo e a entrada fica ativa
- [x] A rota continua `/agentes-info`, sem `#` no endereço
- [x] Foco por teclado visível
- **Validado em:** 11/12/2026 (automatizado)

### Cenário C1 — Ecrã estreito (<1280px)
- [x] A 1100px o índice não aparece e a coluna de conteúdo mantém 960px
- **Validado em:** 11/12/2026 (automatizado)

### Cenário C2 — Tema claro legível
- [x] Screenshot no tema claro revisto: texto em `--o-sub`/`--o-text` e marcador verde-escuro
- **Validado em:** 11/12/2026 (automatizado + revisão do screenshot)

---

## Relatório da Fase 1 — o que mudou na prática

Num ecrã largo (a partir de 1280px), a página **Tipos de Agentes** passa a ter à direita uma lista "Nesta página" que acompanha a rolagem. Mostra as secções da página e, dentro de "Os 3 agentes em detalhe", os três agentes, cada um com o ponto da sua cor. A secção que está a ser lida fica em destaque, com uma barrinha ao lado. Nos agentes, a barrinha ganha a cor do agente. Clicar numa entrada leva direto a essa secção. Em ecrãs mais pequenos a lista não aparece e a página fica como antes.

---

## Ajustes Possíveis Pós-Implementação

- A topbar desta página (e das outras páginas Orion) devia ficar fixa ao rolar, mas o `overflow-x: hidden` do `.orion-shell` anula o `sticky`. Trocar por `overflow-x: clip` em `orion.css` resolveria, mas mexe em todas as páginas Orion e tem de ser verificado em cada uma.
- Em ecrã estreito, o índice podia virar um menu compacto no topo.
