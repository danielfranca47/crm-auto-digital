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

**A segunda forma, mais difícil de ver:** um `var(--o-x, #cor)` *com* valor de recurso não
parte — pinta a cor literal. Fica igual nos dois temas e tipicamente fora da paleta. Varredura
própria, idêntica à de cima mas a procurar a vírgula:

```bash
grep -rhoE "var\(\s*--o-[a-z0-9-]+\s*," --include=*.tsx --include=*.css . \
  | grep -oE -- "--o-[a-z0-9-]+" | sort -u \
  | while read t; do echo "$definidos" | grep -qx -- "$t" || echo "$t"; done
```

**Correr as duas.** Um mesmo nome pode aparecer nas duas formas em ficheiros diferentes: foi o
caso de `--o-error`, que a primeira varredura apanhou em `CamadaFluxoVenda.tsx` e só a segunda
apanhou em `CamadaQualificacao.tsx`.

**Estado actual: as duas varreduras estão a zero** em toda a área do Agente.

### Um parente próximo: a declaração apagada pela que vem a seguir

Nem todo o estilo que desaparece vem de um token. Em `AgentExportImportPanel.tsx` o objecto de
estilo tinha `borderBottom` declarado duas vezes, com `border: 'none'` pelo meio:

```js
borderBottom: '2px solid var(--o-active)',  // chave repetida: fica com o valor da última,
background: 'none',                         // mas mantém a posição da primeira
border: 'none',                             // ← apaga todas as bordas, esta incluída
borderBottom: '2px solid var(--o-active)',  // código morto
```

Num objecto de estilo, a ordem das chaves é a ordem em que a propriedade é aplicada, e uma
propriedade de atalho (`border`) apaga as longas que vieram antes. O TypeScript assinala a
chave repetida (`TS1117`), mas não a ordem — essa só se vê a medir.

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

### Nomes que não existem, e o que usar em vez deles

Os que já apareceram escritos no código — e que custaram duas correções. A coluna da direita
é o que o sistema tem para o mesmo papel:

| Escrito por engano | O certo |
|---|---|
| `--o-green`, `--o-success-text` | `--o-active` |
| `--o-success-bg`, `--o-active-bg` | `--o-act-dim` |
| `--o-success-border`, `--o-active-b` | `--o-act-b` |
| `--o-error`, `--o-danger`, `--o-red` | `--o-hot` |
| `--o-danger-bg` | `--o-hot-dim` |
| `--o-warning-text` | `--o-warn` |
| `--o-warning-bg` | `--o-warn-dim` |
| `--o-warning-border` | `--o-warn-b` |
| `--o-border` | `--o-b1` (contornos) ou `--o-b0` (réguas) |
| `--o-bg2`, `--o-surface`, `--o-card` | `--o-s1` |
| `--o-muted` | `--o-s3` |
| `--o-accent` | `--o-active` |

O padrão por trás da maioria: o sistema abrevia (`act`, não `active`; `warn`, não `warning`) e
sufixa com `-dim` o fundo ténue e `-b` a borda. Quem escreve o nome por extenso ou inventa
`-bg`/`-border` acerta no sentido e falha no nome.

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
