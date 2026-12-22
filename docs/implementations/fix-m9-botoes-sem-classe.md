# M9 · fatia 1 — Classes de botão que não existem, e o trio das variáveis

**Branch:** `fix/m9-botoes-sem-classe`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

Vem do **M9** de `docs/plans/ai-profile-pagina-melhorias-futuras.md`: os ecrãs da
Área do Agente estão escritos com objectos de estilo em linha em vez das classes
`.o-*` do Orion, que já trazem borda, raio, transição, `:focus-visible` e as cores
dos dois temas.

Medi o terreno antes de planear: são **~750 objectos de estilo que pintam**
(cor, borda, fundo, sombra) em **25 ficheiros**. Não cabe numa implementação, e o
próprio M9 diz que é trabalho «por ecrã, com âmbito próprio, e com prova de que a
aparência não regride». Esta é a **fatia 1 de um programa**: o trio das variáveis
(`VariablePicker`, `CustomVariablesManager`, `VariableTextarea` — 786 linhas),
escolhido por ser pequeno, auto-contido e por aparecer dentro de quatro ecrãs de
camada.

### O M9 dizia que não havia defeito a correr. Havia.

A leitura dos ficheiros desmentiu a frase «hoje não há defeito a correr» do M9.

**Causa raiz:** `o-btn-sm` e `o-btn-ghost` são usadas **17 vezes** e **não estão
definidas em lado nenhum**. Uma varredura a todo o repositório (`*.css`, `*.scss`,
`*.ts`, `*.js`, `*.html`, fora de `node_modules`) não devolve uma única
definição. Uma classe CSS que não existe é **silenciosa**: não há erro de
compilação, não há aviso no browser, o TypeScript não vê `className` nenhum.

---

## Problemas Identificados (estado anterior)

1. **Cinco botões sem nenhuma classe válida:**
   `frontend-crm/src/components/agente/CustomVariablesManager.tsx` — os botões
   **Salvar** (l.115), **✕** (l.122), **Editar** (l.147), **Remover** (l.154) e
   **Adicionar** (l.200) estão escritos `className="o-btn-sm"` ou
   `className="o-btn-sm o-btn-ghost"`, **sem a base `o-btn`**. Nenhuma das duas
   existe, por isso ficam sem uma única regra aplicada.

   **Correcção ao que escrevi no plano:** disse que ficavam «botões cinzentos do
   Windows». Não é verdade, e o estado real é pior. O preflight do Tailwind põe
   `border: 0` e `padding: 0` em `button`, por isso nem o aspecto nativo lhes
   resta. A medição da Fase 1 mostrou o que eram mesmo:

   | | antes | depois |
   |---|---|---|
   | `fontFamily` | `Literata, Georgia, serif` | `IBM Plex Sans, system-ui…` |
   | `padding` | `0px` | `5px 10px` |
   | `border` | `0px` | `1px` |
   | `borderRadius` | `0px` | `3px` |
   | `display` | `block` | `flex` |
   | `fontWeight` | `400` | `500` |

   Ou seja: cinco palavras na **serifa do corpo de texto**, sem borda, sem
   espaçamento e cada uma na sua linha — só com o cursor de mão a denunciar que
   eram clicáveis. Na gaveta «Variáveis personalizadas» da camada Identidade.

2. **Doze botões que pedem tamanho pequeno e recebem normal:**
   `CamadaQualificacao.tsx` (10×) e `ConexaoNumero.tsx` (2×) escrevem
   `"o-btn o-btn-sm"`. A base funciona, o modificador perde-se: o botão existe mas
   não encolhe. Dois sítios da Qualificação até compensam à mão com
   `style={{ fontSize: 'var(--o-fs-sm)', padding: '3px 10px' }}` — alguém reparou
   no sintoma sem encontrar a causa.

3. **Dezasseis fallbacks mortos, e com os valores errados:** o trio escreve
   `var(--o-sub, #888)`, `var(--o-bg, #0f1117)`, `var(--o-text, #e2e8f0)`,
   `var(--o-purple, #a78bfa)`. Os seis nomes de token **existem** no `orion.css`,
   por isso nenhum fallback dispara hoje. Mas o `orion.css` tem dois temas
   (`.light .orion-shell`, l.93) e cada fallback é um valor **escuro** — e nem o
   valor certo do tema escuro: `#0f1117` contra `#080810` real, `#888` contra
   `#9090b8`, `#e2e8f0` contra `#ddddf0`, `#a78bfa` contra `#9878d8`. Basta
   renomear um token para o tema claro passar a receber fundo escuro, em silêncio.

4. **O sistema não tem classe de menu suspenso:** `VariablePicker.tsx` tem **zero**
   `o-*` em 256 linhas — e com razão, porque o `orion.css` não tem `.o-menu`,
   `.o-popover` nem equivalente. Falta ao sistema um tipo de componente.

5. **Glifos de texto como ícones:** o `✕` do cancelar e o `+` do «Adicionar
   variável personalizada», o mesmo que o M7 removeu do `CamadaFluxoVenda.tsx`,
   e que `docs/architecture/agents.md` já proíbe.

---

## Abordagem

```
Fase 1  a rede primeiro  →  guião de comparação píxel a píxel no repositório,
                            referência tirada da main
Fase 2  o defeito visível →  definir .o-btn-sm e .o-btn-ghost + pôr a base
                            o-btn em falta nos cinco botões
                            (a aparência MUDA de propósito, e a rede mostra onde)
Fase 3  a arrumação      →  fallbacks fora, família .o-menu, glifos → lucide
                            (a aparência NÃO pode mudar: zero píxeis de desvio)
```

---

## Plano de Implementação

### Fase 1 — A prova de não-regressão

**Objetivo:** deixar no repositório a prova que todas as fatias seguintes do M9 vão
reutilizar. Nas sessões anteriores comparei capturas à vista, sem nada ficar.

| Arquivo | O que muda |
|---|---|
| `frontend-crm/tests/visual/orion-regressao.mjs` | Novo: sobe Vite próprio + API simulada e lê o **estilo calculado** de cada elemento da `.orion-shell`, nos dois temas |
| `frontend-crm/tests/visual/alvos.json` | Novo: os ecrãs a medir, cada um com um `confirmar` obrigatório |
| `frontend-crm/tests/visual/README.md` | Novo: como correr, como acrescentar um alvo, e as armadilhas |
| `frontend-crm/tests/visual/.gitignore` | Novo: as fotografias não são versionadas — regeneram-se da `main` |

**Correcção ao plano: não compara imagens.** O plano dizia «comparação píxel a
píxel» e foi assim que comecei. Não se aguenta nesta máquina: o
`Page.captureScreenshot` fica pendurado minutos a fio, separadores em segundo
plano saem em branco, e o antialiasing do texto muda sozinho entre execuções.
Passei a ler o **estilo calculado** (`getComputedStyle`) de cada elemento — ~40
propriedades, 130 a 330 elementos por ecrã.

Não foi só contornar um problema; é melhor para o que o M9 precisa:

- **Diz o quê.** Uma imagem diz «mudaram 4000 píxeis». Isto diz
  `.o-btn.o-btn-sm "Adicionar" → borderTopWidth: 0px → 1px`.
- **É mais exigente.** Apanha uma cor trocada que a vista deixaria passar.
- **É estável.** Nenhum píxel, nenhum relógio, nenhuma tolerância a inventar.

**Prova de que a medição é de confiança:** duas corridas seguidas sem mexer em
nada dão **6 em 6 iguais**. Sem isso, um «mudou» não valeria nada.

**Sem tocar no `package.json` nem no `package-lock.json`** — o `puppeteer-core`
não é dependência do `frontend-crm`, os lock files já têm alterações pendentes do
utilizador, e um segundo `npm ci` nesta máquina é proibido (memória
`worktrees-neste-windows`). O guião resolve o `puppeteer-core` e o Chrome por
variável de ambiente.

### Fase 2 — As duas classes em falta

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/styles/orion.css` | `.o-btn-sm` e `.o-btn-ghost`, a seguir a `.o-btn-danger` |

**Correcção ao plano:** lá escrevi que `.o-btn-sm` levaria
`font-size: var(--o-fs-xs)`. Está errado. O próprio `orion.css` documenta a escala
(l.57-67): «piso rígido de 12px», e `--o-fs-xs` é «PISO: selos, tags, contagens»,
enquanto `--o-fs-sm` é explicitamente «botão» — «um botão que diz o que faz, sobe
para `--o-fs-sm`». Logo `.o-btn-sm` **só aperta o `padding`** e mantém o tamanho de
letra do `.o-btn`. É também, exactamente, o que os dois sítios que compensam à mão
na Qualificação já escreveram: `fontSize: 'var(--o-fs-sm)', padding: '3px 10px'`
— mantiveram a letra e cortaram só o espaçamento.
| `frontend-crm/src/components/agente/CustomVariablesManager.tsx` | A base `o-btn` em falta nos cinco botões |

> **Efeito deliberado fora da fatia:** definir `.o-btn-sm` faz **encolher** os 12
> botões da Qualificação e da Conexão que hoje pedem `-sm` e recebem tamanho
> normal. É o que quem escreveu `-sm` queria, mas mexe em dois ecrãs que não são o
> alvo — por isso entram nos alvos da Fase 1. Os dois `style={{ padding }}`
> manuais da Qualificação ficam **como estão**: deixam de ser precisos, mas
> removê-los é trabalho da fatia desse ecrã.

### Fase 3 — A arrumação do trio

| Arquivo | O que muda |
|---|---|
| `VariablePicker.tsx` (12), `CustomVariablesManager.tsx` (8), `VariableTextarea.tsx` (3) | **23** fallbacks fora: `var(--o-sub, #888)` → `var(--o-sub)`. Eram 16 na contagem do plano, que contava objectos de estilo e não ocorrências |
| `CustomVariablesManager.tsx` | `✕` → `<X size={14}>` de `lucide-react`, com `aria-label` |

O `↑↓` da dica de navegação do `VariablePicker` **fica**: é texto corrido a
explicar que teclas carregar, não um ícone a fazer de texto.

**Adiado: a família `.o-menu` e a conversão do `VariablePicker`.** Não consegui
abrir o `VariablePicker` por guião de forma fiável, por isso não teria como
provar que a conversão não o parte — e numa fatia cujo princípio é «com prova»,
fazê-la à mesma seria contradizê-la. Os fallbacks desse ficheiro saíram na
mesma: isso é seguro por construção, porque todos os tokens existem e a troca
não pode mudar nada. A conversão fica para quem consiga um alvo que o abra.
Pista: nos meus diagnósticos o `·` de «Abertura · Inbound» chegou a ser
corrompido pelo terminal, o que explica parte das falhas — vale a pena tentar
casando só por `Inbound`.

---

## Checks de Validação

### Cenário A — Os cinco botões passaram a ser botões
- [x] Gaveta «Variáveis personalizadas» (Identidade), **tema escuro**: 7
      elementos mudaram, todos botões. Letra de `Literata` (serifa) para
      `IBM Plex Sans`, `padding` de `0` para `5px 10px`, borda de `0` para `1px`,
      raio de `0` para `3px`, `display` de `block` para `flex`.
- [x] O mesmo no **tema claro**, com as cores do tema claro
      (`rgb(28,28,46)` → `rgb(92,92,120)`).
- [x] Os três `-ghost` (✕, Editar, Remover) ficam com borda transparente, e o
      «Adicionar» com a borda `--o-b1` visível — a distinção que `-ghost` existe
      para fazer.
- **Validado em:** 22/12/2026 — `orion-regressao.mjs comparar`, 7 de 330
      elementos alterados em cada tema; nenhum outro elemento do ecrã se mexeu

### Cenário B — O efeito colateral nos dois ecrãs vizinhos
- [x] **Conexão:** os dois botões `o-btn-ghost` perderam a borda visível
      (`rgba(255,255,255,0.09)` → transparente no escuro, `rgba(28,28,46,0.08)` →
      transparente no claro). É o que `-ghost` quer dizer. Mais nada se mexeu:
      1 elemento em 142.
- [x] **Qualificação: nada mudou** — 213 elementos, zero diferenças, nos dois
      temas. **Não é o que eu previa**, e a razão importa: os 10 botões `-sm`
      dessa camada vivem dentro de gavetas e modais que o alvo não abre, por
      isso nem sequer estão desenhados quando se mede.
      **Consequência honesta: o encolhimento desses 10 botões ainda não está
      provado por ninguém.** Fica para confirmação à mão, ou para um alvo que
      abra as gavetas da Qualificação — trabalho da fatia desse ecrã.
- **Validado em:** 22/12/2026 — `orion-regressao.mjs comparar`

### Cenário C — A Fase 3 não mudou nada do que se vê
- [x] Depois da Fase 3, a comparação com a `main` dá **exactamente o mesmo** que
      dava depois da Fase 2: 7 / 1 / 7 / 1 elementos, e **0 novos, 0
      desaparecidos**. Os 23 fallbacks mortos saíram sem mexer em nada — que é o
      que tinha de acontecer, já que todos os tokens existem.
- **Validado em:** 22/12/2026 — `orion-regressao.mjs comparar`

### Cenário D — Varreduras a zero
- [x] Nenhuma `o-btn-sm`/`o-btn-ghost` por definir — passaram a existir
- [x] Nenhum `className="o-btn-sm"` sem a base `o-btn`
- [x] Nenhum `var(--o-…,` com fallback nos três ficheiros do trio
- [x] Todos os `--o-*` usados pelo trio existem mesmo no `orion.css`
- [x] `npx tsc --noEmit` limpo
- **Validado em:** 22/12/2026

### O que esta fatia **não** provou

Dito aqui para não passar por verificado:

1. **Os 10 botões `-sm` da Qualificação.** Vivem em gavetas e modais que o alvo
   não abre, por isso não estavam desenhados quando se mediu. Os dois `-ghost`
   da Conexão, esses, ficaram provados.
2. **Dois dos cinco botões da gaveta das variáveis.** O «Salvar» e o «✕» só
   aparecem depois de carregar em «Editar», e o alvo não carrega. Os três que se
   medem (Editar, Remover, Adicionar) estão provados; os outros dois levam
   exactamente as mesmas classes, por isso a correcção aplica-se-lhes, mas quem
   o diz é a leitura do código, não a medição.
3. **A troca do `✕` por ícone**, pela mesma razão. A medição até o confirma:
   `0 novos, 0 desaparecidos` — se o botão estivesse no ecrã, o `<svg>` novo
   teria aparecido como elemento novo.

---

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `ccb06405` | teste de regressão de estilo da Área do Agente: guião, 3 alvos nos 2 temas, README |

### Commits Fase 2

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `3a0fcf59` | `.o-btn-sm` e `.o-btn-ghost` definidas; base `o-btn` nos 5 botões |

### Commits Fase 3

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `(a registar)` | 23 fallbacks mortos fora do trio; `✕` → ícone `X` |

---

## Ajustes Possíveis Pós-Implementação

- Os dois `style={{ fontSize, padding }}` manuais da `CamadaQualificacao.tsx`
  tornam-se redundantes com `.o-btn-sm` definida — sair na fatia desse ecrã.
- `TiposAgentes.tsx` é o próximo maior ganho do M9: 163 estilos em linha, 33 cores
  escritas à mão, e só 6 classes `.o-*` em 1021 linhas.
- Varrer os restantes `var(--o-…, fallback)` fora do trio, com a mesma regra.
- **Sem alvo para o `VariablePicker`** (o menu do `/`): abri-lo por guião não é
  fiável — a gaveta da `Abertura · Inbound` nem sempre abre ao clique. Ficou de
  fora em vez de entrar um alvo que falha de vez em quando, porque um teste
  intermitente ensina a ignorar o relatório. Confirmação à mão na Fase 3.
- Glifos ainda por trocar **fora desta fatia**, encontrados de passagem:
  `✦` no `SpyAgentCTA` e `↕ ? ←` no `AiProfile.tsx`.
