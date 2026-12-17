# Orion — design system da área do Agente (`frontend-crm`)

Ficheiro único: `frontend-crm/src/styles/orion.css`. Tudo está **dentro de `.orion-shell`** —
fora desse contentor nenhum token e nenhuma classe `.o-*` existe.

Quem o monta: `frontend-crm/src/components/agente/OrionShell.tsx` (a área `/ai-profile/*`) e
`frontend-crm/src/pages/TiposAgentes.tsx`.

É um sistema próprio, **separado dos tokens do shadcn/Tailwind** descritos no `CLAUDE.md`
(`src/index.css`, `tailwind.config.ts`). Nesta área, `bg-primary` e companhia não valem: o que
vale são as classes `.o-*` e as variáveis `--o-*`.

---

## A armadilha principal: um token que não existe apaga a declaração inteira

`var(--o-naoexiste)` sem valor de recurso torna a declaração *inválida em tempo de cálculo*. O
browser **descarta-a toda, em silêncio** — não há erro na consola, não há aviso no build, o
TypeScript não vê nada. A propriedade cai para o valor herdado ou inicial.

O efeito medido quando isto aconteceu na secção de informações do negócio:

| Escrito | O que o browser resolveu |
|---|---|
| `border: 1px solid var(--o-border)` | `border-width: 0px; border-style: none` — **sem borda nenhuma** |
| `background: var(--o-green)` | `rgba(0,0,0,0)` — transparente |

Como `--o-border` e `--o-green` nunca existiram, **todas** as bordas daquela secção mediam zero
e os interruptores de dia aberto eram indistinguíveis dos fechados no tema escuro.

**Varredura** (dá os tokens usados que não estão definidos):

```bash
cd frontend-crm/src
definidos=$(grep -oE "^\s*--o-[a-z0-9-]+" styles/orion.css | tr -d ' ' | sort -u)
grep -rhoE "var\(\s*--o-[a-z0-9-]+\s*\)" --include=*.tsx --include=*.css . \
  | grep -oE -- "--o-[a-z0-9-]+" | sort -u \
  | while read t; do echo "$definidos" | grep -qx -- "$t" || echo "$t"; done
```

> Um `var(--o-x, #fallback)` com valor de recurso **não** é um defeito: a declaração continua
> válida. A varredura acima ignora-os de propósito.

**Estado actual:** sete tokens inexistentes continuam a ser usados sem recurso —
`--o-accent`, `--o-active-b`, `--o-bg2`, `--o-card`, `--o-error`, `--o-muted`, `--o-surface` —
em nove ficheiros da área do Agente (`AgentExportImportPanel`, `CamadaApresentacao`,
`CamadaConhecimento`, `CamadaConhecimentoWizard`, `CamadaFluxoVenda`, `CamadaIdentidade`,
`KnowledgeIngestPanel`, `ServicePricingTables`, `TiposAgentes`). Cada um apaga a declaração
onde aparece.

---

## Os tokens que existem

### Superfícies e contornos
| Token | Papel |
|---|---|
| `--o-bg` | fundo da aplicação |
| `--o-s1` `--o-s2` `--o-s3` | superfícies, do mais fundo ao mais à frente |
| `--o-b0` `--o-b1` `--o-b2` | **contornos**, do mais ténue ao mais forte — réguas e separadores em `b0`, bordas de campo em `b1` |

`--o-b*` é cor de **borda**. Usá-la como fundo de um campo dá a laje translúcida sem contorno
que esta área já teve.

### Texto
`--o-text` (principal) · `--o-sub` · `--o-dim` (rótulos, texto secundário) · `--o-faint`

### Estado
| Família | Cor · fundo ténue · borda |
|---|---|
| activo / sucesso | `--o-active` · `--o-act-dim` · `--o-act-b` |
| aviso | `--o-warn` · `--o-warn-dim` · `--o-warn-b` |
| erro / quente | `--o-hot` · `--o-hot-dim` · `--o-hot-b` |
| frio | `--o-cold` · `--o-cold-dim` |
| roxo | `--o-purple` · `--o-mp-dim` · `--o-mp-b` |

Não há `--o-green` nem `--o-error`: verde de sucesso é `--o-active`, vermelho de erro é `--o-hot`.

### Escala de tamanho e entrelinha
`--o-fs-display` 28 · `--o-fs-xl` 18 · `--o-fs-lg` 16 · `--o-fs-base` 15 · `--o-fs-sm` 13 ·
`--o-fs-xs` 12 (**piso** — selos, tags, contagens) · `--o-fs-nav` 14 (subnav).

`--o-lh-tight` 1.2 · `--o-lh-snug` 1.4 · `--o-lh-body` 1.6 · `--o-lh-long` 1.7.

Os dois temas (escuro por omissão, claro sob `.light`) redefinem os mesmos nomes. Usar o token,
nunca o valor literal, é o que mantém os dois temas certos de graça.

---

## As duas vozes tipográficas

| Classe | Família | Para quê |
|---|---|---|
| `.font-serif-orion` / `.font-display` | Literata | **valores** — o que o utilizador escreveu ou vai ler |
| `.font-data-orion` | IBM Plex Sans, `tabular-nums` | **rótulos, selos, botões, contagens, horas** |

A Playfair só é usada na página Tipos de Agentes, fixada no código a 22–40 px.

### Cuidado com a ordem de declaração

`.font-data-orion` (linha ~155) e `.o-input` (linha ~553) têm a **mesma especificidade**, e a
`.o-input` está declarada depois — por isso ganha. Pôr `.font-data-orion` num `<input>` não
muda a família: a Literata da `.o-input` prevalece.

Para algarismos tabulares num campo (ex.: as horas do horário de funcionamento), a família vai
em **estilo em linha**, não pela classe.

---

## Classes a compor, em vez de estilos em linha

Campos `.o-input` `.o-textarea` `.o-select` `.o-field` `.o-field-label` `.o-field-hint` ·
controlos `.o-toggle` `.o-toggle-row` `.o-btn` (`.o-btn-primary`, `.o-btn-danger`)
`.o-focusable` · estado `.o-status-pill` `.o-badge-*` `.o-alert-*` `.o-chip` ·
estrutura `.o-panel` `.o-card` `.o-section-hdr` `.o-eyebrow` `.o-modal-*` `.o-drawer-*`.

Estas classes já trazem borda, raio, transição, `:focus-visible` e as cores dos dois temas.
Reconstruir o mesmo com estilos em linha é como se perdem o anel de foco e o tema claro.

Os estilos em linha ficam para o que é **disposição** — grelha, larguras, espaçamentos — e
para a excepção de especificidade descrita acima.
