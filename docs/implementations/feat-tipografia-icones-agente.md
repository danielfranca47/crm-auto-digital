# Tipografia e ícones da área do Agente (Orion)

**Branch:** `feat/tipografia-icones-agente`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

Pedido do utilizador: **melhorar a legibilidade da tipografia** da área do Agente
(`/ai-profile`, dentro do `<OrionShell>`) e **trocar os números ①②③ por ícones de
alta qualidade** que representem cada página.

Causa raiz dos dois problemas, encontrada no código:

- **Uma entrelinha só, para todos os tamanhos.** O `.orion-shell` fixa `font-size: 14px`
  e não declara `line-height` — só seis seletores em 839 linhas o fazem. O resto herdava
  o `1.5` que o preflight do Tailwind põe no `<html>`, aplicado por igual a tudo: um
  título de 26px ficava com **39px** de entrelinha (solto de mais para uma linha de
  display) e um rótulo de 12px com 18px.

  > **Correção ao diagnóstico inicial (16/12/2026).** O plano dizia que tudo herdava o
  > `normal` do browser (≈1,2). A medição do "antes" no servidor da `main` mostrou que
  > não: era 1.5 herdado do preflight. O problema existe na mesma, mas é outro — um
  > rácio único em vez de nenhum. O comentário no `orion.css` está corrigido.
- Os **①–⑧ são caracteres escritos dentro do texto do rótulo**. O IBM Plex Sans não
  traz os glifos U+2460–2467, por isso o Windows cai para a Segoe UI Symbol: outro
  peso, outra linha de base, outra altura de maiúscula do que o resto da barra. E
  dentro de uma barra de 12px o algarismo dentro do anel fica com ~6px — o sistema
  tem um piso de 12px escrito em comentário e é aqui que o viola.

---

## Problemas Identificados (estado anterior)

1. **A navegação é o texto mais pequeno e mais apagado da página:**
   `frontend-crm/src/styles/orion.css:190-205` — os 10 itens da `.o-subnav` usam
   `--o-fs-xs` (12px, o piso) e `--o-dim`, o terceiro nível de texto, que existe para
   dados secundários. O mesmo 12px serve botões, rótulos de cartão, selos e contagens:
   tudo o que é funcional vive no piso.

2. **Sem entrelinha própria:** `frontend-crm/src/styles/orion.css:67` — `font-size: 14px`
   sem `line-height`. Não havia tokens de entrelinha no sistema, e o 1.5 herdado do
   preflight do Tailwind servia de igual modo um título de display e um rótulo de 12px.

3. **Glifos numerados que a fonte não tem:** `frontend-crm/src/pages/AiProfile.tsx:324-336`
   — `'① Identidade'` … `'⑧ Follow-up'` escritos no rótulo.

4. **Barra de navegação que esconde que continua:**
   `frontend-crm/src/styles/orion.css:179-188` — `overflow-x: auto` com
   `::-webkit-scrollbar { display: none }`. Dez itens não cabem em 1366px e nada o diz.

5. **Três vozes tipográficas:** a Playfair Display aparece a 17–22px em títulos de
   cartão e modais (17 usos em 7 ficheiros) — tamanhos onde o contraste alto dela
   perde os traços finos sobre `#080810`.

6. **Maiúsculas espacejadas na marca:** `frontend-crm/src/pages/AiProfile.tsx:449` —
   `uppercase` + `letterSpacing: 1.5` a 12px, mais lento de ler do que caixa de frase
   e sem informação acrescentada.

---

## Abordagem

Duas vozes tipográficas em vez de três (a Literata diz o conteúdo, o IBM Plex Sans diz
os controlos), uma escala com entrelinha a sério, e um mapa único de ícones partilhado
pela navegação e pelo Resumo — para que o mesmo glifo signifique sempre a mesma camada.

```
Escala revista (nomes dos tokens iguais: nada parte)
  --o-fs-display  26 → 28     --o-lh-tight  1.2   (novo)
  --o-fs-xl       19 → 18     --o-lh-snug   1.4   (novo)
  --o-fs-lg       16          --o-lh-body   1.6   (novo, global no .orion-shell)
  --o-fs-base     14 → 15     --o-lh-long   1.7   (novo)
  --o-fs-sm       13
  --o-fs-xs       12   PISO — fica só com selos e contagens
  --o-fs-nav      14   (novo) a navegação sai do piso

Navegação: --o-dim → --o-sub (sobe o contraste nos dois temas)
Controlos de altura fixa (.o-btn .o-badge .o-num-badge .o-chip .o-subnav-item):
  line-height: 1 explícito, para a entrelinha global não lhes crescer a caixa
```

Decidido com o utilizador antes de implementar: o **número da camada fica, por extenso,
fora da navegação** (`Camada 3 de 8` no cabeçalho do painel; o Resumo continua a dizer
`Camada 3 — Pipeline`), e a **Playfair Display é cortada**.

### Ícones — `lucide-react`, que já é dependência

Já usado nesta página (`Sun`/`Moon`). A 15px, `strokeWidth` 1.75 em repouso e 2 no item
ativo, `aria-hidden` porque o rótulo ao lado já diz tudo. Sem dependência nova.

| Secção | Ícone | Porquê este |
|---|---|---|
| Resumo | `LayoutGrid` | o painel com todas as camadas |
| Camada 1 · Identidade | `Fingerprint` | quem o agente é — não um avatar genérico |
| Camada 2 · Qualificação | `Filter` | o funil; o produto já chama "Filtros 1–3" a este passo |
| Camada 3 · Pipeline | `Kanban` | as colunas do Kanban, que é o que esta camada configura |
| Camada 4 · Conhecimento | `BookOpen` | a base que ele consulta |
| Camada 5 · Apresentação | `Presentation` | como se apresenta |
| Camada 6 · Oferta | `Tag` | o preço e o pacote |
| Camada 7 · Fluxo de Venda | `Route` | o caminho p0 → p5 |
| Camada 8 · Follow-up | `CalendarClock` | voltar mais tarde, à hora marcada |
| Conexão | `Smartphone` | o número de WhatsApp |

### O que foi recusado, e porquê

- **Uma cor por camada** (10 cores): colapsava a regra de que neste sistema a cor é
  **estado** (`--o-active` completo, `--o-warn` parcial, `--o-hot` em falta), não identidade.
- **Redesenhar o anel numerado em SVG:** mantinha o algarismo de 6px. O problema não era
  a fonte do anel.
- **Separadores só com ícone e tooltip:** trocava exatamente a legibilidade que o pedido
  quer ganhar.
- Nada de paleta nova, movimento novo, raios de canto novos ou maiúsculas espacejadas.

---

## Plano de Implementação

### Fase 1 — Escala e entrelinha

**Objetivo:** a navegação sai do piso de 12px e do nível de texto apagado; nada volta a
herdar `line-height: normal`.

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/styles/orion.css` | tokens de tamanho revistos, 4 tokens de entrelinha, `line-height` global, `line-height: 1` nos controlos, `.o-subnav-item` a `--o-fs-nav`/`--o-sub` |
| `frontend-crm/src/pages/AiProfile.tsx` | marca do topbar em caixa de frase (sai `uppercase` + `letterSpacing`) |

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 0 | `614bd38b` | docs: este ficheiro de implementação |
| 1 | `1469b373` | feat: escala tipográfica e entrelinha do Orion |

**Detalhes do commit `1469b373`:**
- `orion.css` — `--o-lh-tight/snug/body/long` novos e `line-height: var(--o-lh-body)`
  no `.orion-shell`; `--o-fs-display` 26→28, `--o-fs-xl` 19→18 (deixa de ser
  "reservado"), `--o-fs-base` 14→15, `--o-fs-nav` 14px novo; `.o-card-label`,
  `.o-panel-eyebrow` e `.o-btn` saem do piso para `--o-fs-sm`; `line-height`
  explícito em `.o-btn`, `.o-badge`, `.o-num-badge`, `.o-chip`, `.o-status-pill`,
  `.o-kw-tag` e `.o-subnav-item`; `.o-subnav-item` a `--o-fs-nav` e `--o-sub`,
  hover a `--o-text`; `1.5`/`1.55`/`1.65` soltos passam a tokens
- `AiProfile.tsx` — marca do topbar sem `uppercase`/`letterSpacing`, a 13px;
  breadcrumb a 13px e `--o-sub`, com o `›` a `--o-faint` e `aria-hidden`

**Decisão tomada durante a fase:** o item ativo da subnav **não** ganha
`font-weight: 500`. A barra tem `nowrap` e scroll horizontal — um peso maior
alargava o item e empurrava os vizinhos a cada troca de separador. A cor, o
sublinhado e (na fase 2) o traço mais grosso do ícone chegam.

### Fase 2 — `LAYER_META` e ícones

**Objetivo:** um glifo por camada, o mesmo na navegação e no Resumo; os `①–⑧` saem.

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/components/agente/layerMeta.tsx` | **novo** — id → ícone, nome e número da camada |
| `frontend-crm/src/pages/AiProfile.tsx` | `navItems` consome o mapa; rótulos sem os glifos numerados |
| `frontend-crm/src/components/agente/ui/SectionHeader.tsx` | prop `icon?` opcional (usada só nos 8 cabeçalhos de camada, de 38 usos) |
| `frontend-crm/src/components/agente/ui/PanelChrome.tsx` | eyebrow passa a `Camada N de 8` |

### Fase 3 — Grupos e esbatido da subnav

**Objetivo:** a barra admite que continua, e diz ao olho que o meio é uma sequência.

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/styles/orion.css` | máscara de gradiente nas pontas da `.o-subnav` |
| `frontend-crm/src/pages/AiProfile.tsx` | `.o-subnav-sep` (definido em `orion.css:213`, nunca usado) entre `Resumo` \| as oito camadas \| `Conexão` |

### Fase 4 — Cortar a Playfair Display

**Objetivo:** duas vozes em vez de três. *(Fase que o utilizador pode recusar depois de ver.)*

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/styles/orion.css` | `.font-display` passa a Literata com `letter-spacing: -0.01em` |
| `frontend-crm/index.html` | a Playfair sai do pedido ao Google Fonts |

Os 17 sítios que chamam `.font-display` não mudam.

---

## Checks de Validação

Validados com `puppeteer-core` e a API simulada: um servidor Vite próprio na porta 5180
para a branch e o servidor que o utilizador já tinha em 5173 para o "antes" (a `main`).
Nenhum dos dois escreveu seja o que for — todos os pedidos a `:8000`/`:8001` foram
intercetados.

### Cenário V1 — Nada abaixo do piso, entrelinha por papel
- [x] `getComputedStyle().fontSize` e `.lineHeight` de cada nó com texto próprio visível,
      nos dois temas
- [x] Confirmar: nenhum nó abaixo de 12px, nos dois temas
- **Validado em:** 16/12/2026 — 69 nós medidos no Resumo, 0 abaixo de 12px e 0 com
  `line-height: normal`, tanto no tema escuro como no claro. Entrelinha por papel:

  | Nó | Antes (`main`) | Depois |
  |---|---|---|
  | título do painel | 26px / 39px (1.5) Playfair | 28px / 33.6px (1.2) Literata |
  | descrição do painel | 14px / 22.4px (1.6) Literata | 15px / 24px (1.6) Literata |
  | item da navegação | 12px / 18px (1.5) | 14px / 14px (1) |
  | botão | 12px / 18px (1.5) | 13px / 13px (1) |
  | rótulo de card | 12px / 18px (1.5) | 13px / 18.2px (1.4) |

### Cenário V2 — A navegação lê-se
- [x] Captura da barra nos dois temas, antes e depois
- [x] Confirmar: itens a 14px, cor `--o-sub`, ativo a `--o-text` com sublinhado `--o-active`
- **Validado em:** 16/12/2026 — os 9 itens a 14px; inativos a `rgb(144,144,184)`
  (`--o-sub`), ativo a `rgb(221,221,240)` (`--o-text`). Antes: 12px e
  `rgb(138,138,168)` (`--o-dim`). Só duas famílias na página: IBM Plex Sans e Literata.

### Cenário V3 — Um glifo por camada, consistente
- [x] Percorrer as secções e confirmar que o ícone da barra é o mesmo do cabeçalho
      da camada no Resumo
- [x] Confirmar: `Camada N de 8` no cabeçalho de cada painel de camada
- **Validado em:** 16/12/2026 — 9 ícones na barra (um por item), 0 glifos U+2460–2473 em
  toda a página (antes: presentes). Cabeçalho da Camada 1: `Camada 1 de 8` com a mesma
  impressão digital da barra.

### Cenário V4 — Teclado e foco
- [x] Percorrer os separadores com Tab
- [x] Confirmar na captura (o `getComputedStyle` não reflete `:focus-visible`): anel por
      dentro do item, sem corte pelo `overflow`
- **Validado em:** 16/12/2026 — captura `subnav-foco.png`: anel completo à volta de
  "Qualificação", dentro do item.

### Cenário V5 — Larguras
- [x] 1366px e 390px: o esbatido aparece quando há conteúdo fora do ecrã
- **Validado em:** 16/12/2026 — a 1366px a barra passou a caber inteira (1366 de
  conteúdo para 1366 de ecrã: os nomes curtos compensam os ícones), por isso não há
  esbatido, que é o correto. A 390px: `data-overflow="end"` com a máscara aplicada à
  direita e, depois de rolar até ao fim, `"start"`.
- **Defeito encontrado e corrigido nesta validação:** com `useRef`, o `data-overflow`
  ficava sempre em `none` — a página mostra um estado de carregamento antes da barra,
  por isso no primeiro render o elemento não existia e o efeito nunca mais corria. O
  hook passou a devolver uma função de referência.

### Cenário V6 — Sem regressão nas páginas vizinhas
- [⏭️] `TiposAgentes.tsx` e `DebugAiProfile.tsx` partilham o `orion.css` — por confirmar
  ao olho pelo utilizador. Nenhuma das duas usa `--o-fs-nav`, `.o-subnav-*` nem
  `.font-display`; a `TiposAgentes` fixa a Playfair no código e essa continua carregada.
- [x] `npx tsc -p tsconfig.app.json` — comparar a **contagem** de erros com a de `main`
- **Validado em:** 16/12/2026 — 61 erros, o mesmo número de `main`, nenhum deles nos
  ficheiros desta branch.

---

## Commits das Fases 2 a 4

| # | Commit | O que foi implementado |
|---|---|---|
| 2 | `8fe2f713` | feat: ícones por camada, em vez dos glifos ①–⑧ |
| 3 | `306d7bc7` | feat: barra em grupos, e com esbatido nas pontas |
| 4 | `d311e90d` | feat: duas vozes tipográficas — a Playfair sai dos painéis |
| 5 | `176ba052` | fix: `data-overflow` preso em `none` + correção do diagnóstico |

**Desvio ao plano, na Fase 4.** O plano dizia tirar a Playfair Display do `index.html`.
Ao implementar apareceu o que o plano não tinha visto: a `TiposAgentes.tsx` fixa a
Playfair no código (4 sítios, 22–40px), fora da classe `.font-display`. Tirá-la do
`index.html` partia essa página em silêncio. Feito em vez disso: `.font-display` passa a
Literata (é o que resolve o problema dos 17–22px) e o pedido ao Google Fonts encolhe de
`ital,wght@0,400;0,500;1,400` para `wght@400`, que é tudo o que a `TiposAgentes` usa.
Passar essa página também é decisão à parte — o CLAUDE.md manda rever
`docs/architecture/agentes/` e as skills `agente-0X` sempre que ela muda.

---

## Ajustes Possíveis Pós-Implementação

- **A Camada 7 usa emoji como ícones de bloco.** `CamadaFluxoVenda.tsx` tem 21 sítios a
  render `meta.icon` como texto, entre 14 e 20px. É outro vocabulário de ícones a viver
  ao lado deste, e um emoji muda de desenho conforme o sistema operativo.
- **Passar a `TiposAgentes.tsx` à Literata** e apagar a Playfair de vez (ver o desvio da
  Fase 4). Toca numa página governada por regra do CLAUDE.md.
- O `.font-mono-orion` continua a existir como alias só para `TiposAgentes.tsx` (2 usos) e
  `DebugAiProfile.tsx` (6). Ao passar essas duas páginas para a escala, o bloco sai.
- O eyebrow `Configuração · <nome>` do Resumo é uma cadeia de meta com ponto médio; se o
  nome do agente já aparece no breadcrumb do topbar, talvez não precise de existir.
- Ficaram em texto o `✕` dos botões de fechar e o `●` do aviso de rascunho, e o `Ativar →`
  do cartão do Agente Espião. São chrome de modal, não navegação — mas se o conjunto de
  ícones passar a ser a regra em toda a área, entram também.
