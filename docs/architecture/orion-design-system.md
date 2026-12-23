# Orion — design system da área do Agente (`frontend-crm`)

Ficheiro único: `frontend-crm/src/styles/orion.css`. Tudo está **dentro de `.orion-shell`** —
fora desse contentor nenhum token e nenhuma classe `.o-*` existe.

Quem o monta: `frontend-crm/src/components/agente/OrionShell.tsx`, usado por `AiProfile.tsx`
(a área `/ai-profile/*`), `TiposAgentes.tsx` (`/agentes-info`) e `DebugAiProfile.tsx`
(`/debug-ai-profile`).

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

### Outro parente: a classe `.o-*` que não existe

O mesmo silêncio da variável inexistente, mas uma camada acima. `o-btn-sm`, `o-btn-ghost` e
`o-input-error` chegaram a estar escritas em 18 sítios **sem estarem definidas em lado
nenhum**. Nada avisa: não há erro de build, não há aviso na consola, e o TypeScript não olha
para dentro de uma string de `className`.

O grau do estrago depende de haver ou não uma base:

| Escrito | O que acontece |
|---|---|
| `"o-btn o-btn-sm"` com `.o-btn-sm` inexistente | a base aplica-se; perde-se só o modificador |
| `"o-btn-sm"` sozinho, inexistente | **nenhuma regra se aplica** |

O segundo caso não deixa o elemento com o aspecto nativo do browser: o *preflight* do Tailwind
põe `border: 0` e `padding: 0` em `button`, por isso um `<button>` sem classe nenhuma fica com
a **Literata** herdada — a serifa do corpo de texto —, sem borda, sem espaçamento e em
`display: block`. Parece texto, não um botão.

O `.o-input-error` era o caso com a base presente e o efeito na mesma invisível: o campo da
cadência do follow-up, com um valor inválido, ficava **igual** a um campo válido.

A varredura — toda a classe `o-*` escrita num `className` tem de existir no `orion.css`:

```bash
node frontend-crm/tests/visual/classes-em-falta.mjs   # sai com 1 se faltar alguma
```

Não serve um `grep` simples dos dois lados: apanha `o-` dentro de palavras
(`fluxo-de-venda`), apanha nomes de variáveis (`--o-b1`), e conta como definida uma classe que
só aparece **num comentário** do `orion.css` a explicá-la. O guião trata dos três casos e lê só
o que está dentro de um `className`, incluindo as strings dentro de um `${...}`.

### E o contrário: o valor de recurso que esconde o erro

`var(--o-sub, #888)` parece prudente e é o oposto. Se o token existe, o recurso é código morto;
se alguém o renomear, o recurso entra **em silêncio** — e como foi escrito a pensar no tema
escuro, é no **tema claro** que vai parar um valor escuro. Um token que falha com a declaração
apagada dá nas vistas; um que falha com um recurso plausível pode durar meses.

Os recursos que existiam no trio das variáveis nem sequer eram os valores certos do tema
escuro: `#0f1117` contra `#080810`, `#888` contra `#9090b8`, `#e2e8f0` contra `#ddddf0`,
`#a78bfa` contra `#9878d8`.

**Regra: `var(--o-x)`, sem valor de recurso.** Vale mais a declaração desaparecer — que se vê —
do que um tema receber a cor do outro.

```bash
grep -rnE "var\(--o-[a-z0-9-]+," frontend-crm/src --include=*.tsx   # tem de dar vazio
```

### Alfa colado em hexadecimal: `` `${cor}12` `` deixa de funcionar com um token

Um fundo ténue a partir de uma cor variável era construído colando dois dígitos de
transparência ao fim do código hexadecimal:

```js
background: `${c}12`,                  // #f0c060 + "12" = #f0c06012, válido
border: `1.5px solid ${c}35`,
```

Funciona enquanto `c` for um hexadecimal. **Assim que `c` passa a `var(--o-warn)`, o
resultado é `var(--o-warn)12`** — que não é cor nenhuma, e a declaração é descartada em
silêncio, como qualquer outra inválida. Não é erro de token: é o token certo, estragado pela
concatenação.

A forma certa, já em uso em `CamadaFluxoVenda.tsx` e em `TiposAgentes.tsx`:

```js
background: `color-mix(in srgb, ${c} 7%, transparent)`,
border: `1.5px solid color-mix(in srgb, ${c} 21%, transparent)`,
```

A conversão do alfa é mecânica: `0x12`/255 ≈ 7 %, `0x35`/255 ≈ 21 %, `0x55`/255 ≈ 33 %.

```bash
grep -rnE '\$\{[A-Za-z_.]+\}[0-9a-fA-F]{2}' frontend-crm/src --include=*.tsx   # vazio
```

### A cor escrita à mão não sabe em que tema está

A falha mais cara desta família não apaga nada — pinta. Uma cor literal fica igual nos dois
temas, e como é escolhida a olhar para o tema em que se está a trabalhar, é o **outro** que
recebe uma cor que não lhe serve. Os destaques do tema claro são **escuros** de propósito
(`--o-warn` é `#855c08`, `--o-active` é `#0c6e52`): são feitos para se lerem *como texto*
sobre fundo claro. Uma cor clara escrita à mão não tem esse par.

Medido na `DebugAiProfile.tsx`, que usava a paleta do Tailwind — contraste do texto contra o
fundo, **mínimo legível 4,5**:

| Escrito à mão | Tema claro | Tema escuro | Token |
|---|---|---|---|
| `#f59e0b` | **2,03** → 5,61 | 8,92 → 10,39 | `--o-warn` |
| `#d97706` | **3,01** → 5,61 | 6,01 → 10,39 | `--o-warn` |
| `#22c55e` | **2,15** → 5,89 | 8,41 → 10,49 | `--o-active` |
| `#ef4444` | **3,55** → 5,60 | 5,09 → 6,65 | `--o-hot` |

As quatro estavam abaixo do mínimo no tema claro, e o ecrã parecia correcto a quem trabalhava
no escuro. **Nenhuma varredura apanha isto** — a cor é válida, a declaração aplica-se. Só
medir o contraste nos dois temas o mostra.

**Texto ou glifo sobre um preenchimento vivo**: a cor do texto é `var(--o-bg)`, que inverte com
o tema, e não um preto ou branco literal. Foi um branco literal sobre âmbar que deixou o botão
de um interruptor a **2,15** de contraste nos dois temas.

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
controlos `.o-toggle` `.o-toggle-row` `.o-btn` (`.o-btn-primary`, `.o-btn-danger`,
`.o-btn-sm`, `.o-btn-ghost`) `.o-input-error`
`.o-focusable` · estado `.o-status-pill` `.o-badge-*` `.o-alert-*` `.o-chip` ·
estrutura `.o-panel` `.o-card` `.o-section-hdr` `.o-eyebrow` `.o-modal-*` `.o-drawer-*`.

Estas classes já trazem borda, raio, transição, `:focus-visible` e as cores dos dois temas.
Reconstruir o mesmo com estilos em linha é como se perdem o anel de foco e o tema claro.

Os estilos em linha ficam para o que é **disposição** — grelha, larguras, espaçamentos — e
para a excepção de especificidade descrita acima.

Os dois modificadores do botão: **`.o-btn-sm`** aperta só o espaçamento (`5px 10px`) e **não**
mexe no tamanho de letra, porque a escala reserva o `--o-fs-xs` para selos e contagens e manda
um botão ficar no `--o-fs-sm`; **`.o-btn-ghost`** tira a borda à vista e devolve-a no `:hover`.
Nenhum dos dois funciona sozinho — precisam da base `.o-btn`.

O **`.o-input-error`** põe a borda a `--o-hot` e repete-se no `:focus` de propósito: o
`.o-input:focus` tem mais especificidade, e sem a repetição o aviso de erro desaparecia
exactamente enquanto a pessoa está no campo a tentar corrigi-lo.

### O que ainda não tem classe

Não há `.o-menu`/`.o-popover`. O `VariablePicker` (o menu que abre com `/` nos campos de
mensagem) desenha-se todo com estilos em linha por falta dela.

---

## Provar que uma mudança de estilo não regrediu

`frontend-crm/tests/visual/` lê o **estilo calculado** de cada elemento dentro da
`.orion-shell`, nos dois temas, e compara com uma referência tirada da `main` — diz qual é o
elemento e qual é a propriedade que mudou, em vez de "mudaram N píxeis". Correr antes e depois
de qualquer troca de estilos em linha por classes. Instruções e armadilhas:
[`frontend-crm/tests/visual/README.md`](../../frontend-crm/tests/visual/README.md).
