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

- A **entrelinha nunca foi definida**. O `.orion-shell` fixa `font-size: 14px` e não
  declara `line-height` — só seis seletores em 839 linhas o fazem. Tudo o resto herda
  o `normal` do browser (≈1,2 numa serifada de 14px). É isto que cansa a ler os
  painéis densos, não o tamanho da letra.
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

2. **Sem entrelinha global:** `frontend-crm/src/styles/orion.css:67` — `font-size: 14px`
   sem `line-height`. Não há tokens de entrelinha no sistema.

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

### Cenário V1 — Nada abaixo do piso, nada com entrelinha herdada
- [ ] `getComputedStyle().fontSize` e `.lineHeight` de cada nó com texto próprio visível,
      nos dois temas, antes e depois
- [ ] Confirmar: nenhum nó abaixo de 12px e nenhum com `line-height: normal`

### Cenário V2 — A navegação lê-se
- [ ] Captura da barra nos dois temas, antes e depois
- [ ] Confirmar: itens a 14px, cor `--o-sub`, ativo a `--o-text` com sublinhado `--o-active`

### Cenário V3 — Um glifo por camada, consistente
- [ ] Percorrer as 10 secções e confirmar que o ícone da barra é o mesmo do cabeçalho
      da camada no Resumo
- [ ] Confirmar: `Camada N de 8` no cabeçalho de cada painel de camada

### Cenário V4 — Teclado e foco
- [ ] Percorrer os 10 separadores com Tab
- [ ] Confirmar na captura (o `getComputedStyle` não reflete `:focus-visible`): anel por
      dentro do item, sem corte pelo `overflow`

### Cenário V5 — Larguras
- [ ] 1366px e 390px: o esbatido aparece quando há conteúdo fora do ecrã e nenhum item
      fica cortado a meio

### Cenário V6 — Sem regressão nas páginas vizinhas
- [ ] `TiposAgentes.tsx` e `DebugAiProfile.tsx` partilham o `orion.css` — confirmar que
      não regridem
- [ ] `npx tsc -p tsconfig.app.json` — comparar a **contagem** de erros com a de `main`
      (há erros antigos; zero não é a meta)

---

## Ajustes Possíveis Pós-Implementação

- O `.font-mono-orion` continua a existir como alias só para `TiposAgentes.tsx` (2 usos) e
  `DebugAiProfile.tsx` (6). Ao passar essas duas páginas para a escala, o bloco sai.
- O eyebrow `Configuração · <nome>` do Resumo é uma cadeia de meta com ponto médio; se o
  nome do agente já aparece no breadcrumb do topbar, talvez não precise de existir.
