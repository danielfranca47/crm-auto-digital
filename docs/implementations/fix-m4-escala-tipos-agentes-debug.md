# Tipos de Agentes e Debug — a escala, a fonte fantasma e as cores

**Branch:** `fix/m4-escala-tipos-agentes-debug`
**Status:** Em andamento
**Autonomia:** manual
**Fecha:** M4 de `docs/plans/ai-profile-pagina-melhorias-futuras.md`
**Continua:** M9, fatia 2 (a fatia 1 foi `fix-m9-botoes-sem-classe.md`, graduada a 22/12/2026)

---

## Motivação

O pedido foi *«agora resolve o TiposAgentes.tsx»* — o ecrã que a fatia 1 do M9
apontou como o próximo maior ganho. A medição mudou duas coisas.

**O número que eu próprio publiquei estava errado.** Na graduação da fatia 1
registei «206 estilos em linha / 10 classes» para este ficheiro. As «10 classes»
vinham de uma expressão minha que apanhava `o-b1` dentro de `var(--o-b1)`: estava
a **contar tokens como se fossem classes**. Contando só o que está mesmo num
`className`, a página tem **8 atributos `className` e 3 classes do Orion**
(`o-btn` ×3, `o-topbar` ×1) para **163 objectos de estilo em linha** em 1021
linhas.

**O M9 e o M4 colidem neste ficheiro.** O M4 já tratava a tipografia desta página
e da `DebugAiProfile.tsx`, com o mapa de conversão escrito. E não dá para passar
a página para as classes do sistema sem adoptar a escala do sistema, porque **são
as classes que trazem os tamanhos**. Fazer M9 aqui é fazer M4 aqui.

**Decisão do utilizador:** por página, corrigir **só o que está partido** — a
estrutura e os diagramas ficam como estão —, e incluir **as duas páginas**, para
fechar o M4 e poder apagar a classe duplicada.

---

## Problemas Identificados (estado anterior)

| | Tipos de Agentes | Debug |
|---|---|---|
| Linhas | 1021 | 809 |
| Estilos em linha | 163 | 124 |
| `className` | 8 | — |
| **Tamanhos abaixo do piso de 12px** | **34** (até 7,5px) | **45** (até 8px) |
| Cores à mão | 33 hex + 33 rgba | 41 hex |
| `var(--o-*)` | 107 | — |

**a) O piso de 12px é violado 79 vezes.** O `orion.css` (linhas 55–68) e o
`agents.md` dizem *«piso rígido de 12px, nada abaixo disso em lado nenhum»*. Há
texto a **7,5px**, com `letterSpacing` de 1–3px e `textTransform: uppercase` — a
combinação que o M4 identifica como *«parte do problema de legibilidade»*.

**b) Uma fonte que não está carregada, usada 25 vezes.** As duas páginas declaram
`const mono = "'JetBrains Mono', monospace"` — no Tipos de Agentes **quatro
vezes**, em quatro funções diferentes. O `index.html` carrega Playfair Display,
IBM Plex Sans e Literata, e mais nada: não há `@font-face` nem `@import` da
JetBrains Mono em lado nenhum. Os 25 sítios caem no `monospace` genérico, que é a
mono que o sistema operativo escolher — a mesma falha que o `agents.md` condena
nos emoji. A 7,5–11px, com maiúsculas e entreletra larga.

**c) As cores à mão partem o tema claro, e ele está ligado.** A página entra pelo
`OrionShell`, logo está dentro da `.orion-shell`, e o `ThemeContext` põe `light`
na raiz, onde a `.light .orion-shell` (linha 93) redefine os tokens. As 6
sobreposições `rgba(255,255,255,0.02)` só fazem sentido sobre fundo escuro. As da
Debug nem são da paleta do Orion: `#f59e0b` (21×), `#22c55e` (9×), `#d97706`
(7×), `#ef4444` (2×) são cores do **Tailwind**.

**d) `.font-mono-orion` é um duplicado exacto** da `.font-data-orion` — mesma
família, mesmo `tabular-nums`. O comentário do próprio `orion.css` diz que existe
só porque estas duas páginas ainda lhe chamam.

### O que isto não é

Não é converter a página para classes. Os 163 estilos em linha ficam ~163: um
diagrama de pipeline tem geometria própria, e o `orion-design-system.md` diz que
*«os estilos em linha ficam para o que é disposição»*. O que muda são os
**valores** — tamanhos, família e cores — não a marcação.

---

## Abordagem

Quatro fases, 1 commit cada. A rede primeiro, para as fases seguintes serem
**medidas e não olhadas**.

**Critério diferente do da fatia 1.** Ali era *zero* diferenças. Aqui a mudança é
deliberadamente visível — todo o texto pequeno cresce. O critério passa a ser:
**toda a diferença medida tem de estar na lista do que eu disse que ia mudar**, e
`0 novos, 0 desaparecidos`. Um elemento que apareça ou desapareça é defeito meu.

---

## Plano de Implementação

### Fase 1 — A rede

**Objetivo:** nenhum destes dois ecrãs tem alvo no teste de regressão de estilo.

Acrescentar a `frontend-crm/tests/visual/alvos.json`, nos dois temas:
`tipos-agentes` → `/agentes-info` e `debug-ai-profile` → `/debug-ai-profile`,
cada um com a sua asserção `confirmar` obrigatória. Referência tirada na `main`.

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `aab11304` | alvos dos dois ecrãs + 3 defeitos do próprio guião |

**Relatório da Fase 1, em linguagem simples**

Acrescentei os dois ecrãs ao teste que mede o estilo. Ao fazê-lo, o teste
mostrou três defeitos **dele próprio** — e os três davam resultados em que não se
podia confiar:

1. **Dizia que a página não tinha desenhado quando tinha.** A condição que ele
   usava para saber se o ecrã estava pronto exigia a barra de subnavegação, que
   só existe na área `/ai-profile`. Estas duas páginas não a têm — esperava 45
   segundos em vão e depois queixava-se, em ecrãs perfeitamente desenhados.

2. **Inventava uma diferença.** A animação de entrada dos painéis era apanhada a
   meio: numa corrida saía «invisível», na seguinte «visível», sem nada ter
   mudado no código. Num teste que existe para provar que nada mudou, isso é o
   pior defeito possível. Agora as animações são terminadas antes de medir.
   Isto afectava também os três ecrãs que já estavam a ser medidos.

3. **A fuga de servidores estava mal diagnosticada.** O aviso já lá estava, mas a
   causa apontada era errada. O comando que mata o servidor era lançado de forma
   assíncrona, dentro do passo de saída do programa — onde o programa fecha de
   imediato, por isso **o comando nunca chegava a correr**. Parecia que estava a
   limpar e não limpava nada: encontrei **sete servidores esquecidos** a consumir
   a máquina. Corrigido, e com uma rede de segurança que mata quem ficar agarrado
   à porta da corrida.

Além disso, quando um ecrã falha, o teste passou a dizer **onde foi parar** e
qual era o texto no ecrã. Antes guardava o erro da página e nunca o mostrava —
era por isso que a falha da página Debug só dizia «não chegou ao estado
esperado», sem adiantar nada.

**Uma armadilha que vale a pena saber:** o texto que se lê de uma página vem já
transformado pela folha de estilos. O código escreve `Debug UI`, mas como aquele
sítio tem maiúsculas forçadas, o que lá está é `DEBUG UI`. Foi o que fez a
primeira tentativa falhar. E se eu tivesse escrito a verificação com as
maiúsculas, ela partia-se na Fase 4 — que é precisamente a fase que as vai tirar.

**Prova:** gravar a referência e comparar logo a seguir, sem tocar em código, dá
**10 de 10 iguais**; e três segundos depois de terminar há **zero** servidores
meus a correr.

---

### Fase 2 — Tipos de Agentes: a escala e a fonte

**Objetivo:** tirar os 34 tamanhos abaixo do piso e a fonte que não existe.

```
7.5  8  9  9.5  10   ->  var(--o-fs-xs)    12px   piso: selos, tags, contagens
11  11.5             ->  var(--o-fs-sm)    13px   rótulo, linha secundária, botão
12  12.5  13  13.5   ->  var(--o-fs-base)  15px   corpo, valores
14 e acima           ->  inalterado
```

Os três `className="o-btn" style={{ fontSize: 11 }}` da topbar perdem o
`fontSize`: a `.o-btn` já traz `--o-fs-sm`. As 4 declarações de `const mono` saem
e os 25 `fontFamily: mono` passam à voz de dados do sistema, levando com eles o
`textTransform: 'uppercase'` e a entreletra larga.

### Commits Fase 2

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `c5f082c7` | 62 tamanhos na escala, a fonte fantasma fora |

**Relatório da Fase 2, em linguagem simples**

A página tinha dois defeitos e os dois estão corrigidos.

**O texto minúsculo.** Havia 62 tamanhos escritos à mão abaixo do mínimo que o
sistema fixa (12px), alguns a 7,5px — menos de dois terços do mínimo. Passaram
todos para a escala. Medido na página desenhada, e não no código: **218
elementos estavam abaixo do mínimo, agora são zero.**

**Uma fonte que não existe.** A página pedia «JetBrains Mono» em 25 sítios — e
essa fonte **não está carregada em lado nenhum** do projecto. O que aparecia era
a letra monoespaçada que cada sistema operativo escolhe: uma no Windows, outra
no Mac, outra no telemóvel. É precisamente o problema que levou a tirar os emoji
dos ícones. Esses 25 sítios passaram a usar a letra de controlo do sistema.

**O que deliberadamente não fiz.** O item M4 também mandava tirar as maiúsculas
forçadas e o espaçamento largo entre letras. Não são defeito — são escolha
visual —, e o combinado para esta fatia foi corrigir só o que está partido. Fica
à sua decisão. De passagem: a premissa do M4 nesse ponto está errada, porque diz
que «os textos de origem já estão em caixa normal», mas os rótulos BOT, HUMANO e
BOT+HUM estão em maiúsculas no próprio código — tirar o estilo não lhes tocaria.

**A medição.** Escrevi antes de correr a lista do que devia mudar, e bateu certo:
só esta página mudou (330 dos 730 elementos), **nada apareceu nem desapareceu**,
e os outros quatro ecrãs ficaram iguais. Apareceu uma diferença fora da lista —
o espaçador da barra de topo encolheu de 599 para 481 píxeis —, mas é
consequência directa de o texto à esquerda dele ter crescido, não uma mudança
independente.

**O que a medição não cobre:** ela não regista larguras nem alturas de
propósito, por isso não vê texto a passar para a linha de baixo. Como o texto
cresceu, confirmo isso à vista no fim da Fase 3, quando a página estiver final —
é o Cenário C.

---

### Fase 3 — Tipos de Agentes: as cores

**Objetivo:** tirar as 66 cores à mão, que são minas do tema claro.

As três cores de identidade passam a tokens, o que lhes dá tema claro de graça e
mantém os agentes distinguíveis por caírem em matizes diferentes:

| Agente | Hoje | Token |
|---|---|---|
| a1 | `#f0c060` | `var(--o-warn)` |
| a2 | `#50d8c8` | `var(--o-active)` |
| a3 | `#b87fff` | `var(--o-purple)` |

**A armadilha desta fase:** a página constrói fundos e bordas concatenando alfa
em hexadecimal — `` `${c}12` ``, `` `${c}35` ``, `` `${color}55` `` — em **13
sítios**. Assim que `c` for `var(--o-warn)`, o resultado é `var(--o-warn)12`,
inválido: a declaração é descartada em silêncio, que é a armadilha nº 1 deste
design system. O `CamadaFluxoVenda.tsx` (linhas 1149–1150, 1184) já resolveu isto
neste repositório, e é o padrão a seguir:

```js
background: `color-mix(in srgb, ${c} 7%, transparent)`
```

O `#0d0e14` dos chips é texto escuro **sobre preenchimento vivo**: fica literal,
com comentário, porque tem de continuar escuro nos dois temas e não há token para
esse papel.

### Commits Fase 3

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `280f93d6` | 66 cores em tokens, 13 `color-mix`, contraste do botão |

**Relatório da Fase 3, em linguagem simples**

As 66 cores escritas à mão saíram. E pelo caminho apareceu um defeito de
legibilidade que já estava a correr.

**O que estava partido e eu não esperava.** No tema claro, as cores de destaque
do sistema são **escuras** — o verde é `#0c6e52` —, porque são feitas para se
lerem *como texto* sobre fundo claro. O botão final da página («Configurar meu
agente») usava uma dessas cores como **preenchimento** e punha texto quase preto
por cima. Resultado medido: **3,09 de contraste, quando o mínimo legível é 4,5**.
Estava assim, a correr, para quem usa o tema claro. Agora dá **5,89**.

**A armadilha da fase.** A página construía fundos juntando transparência ao
código da cor (`${c}12`). Isso funciona com um código de cor, mas assim que a
cor passa a ser um nome do sistema o resultado fica inválido — e o browser
**deita fora a regra toda, sem avisar**. É a armadilha número um deste sistema de
design. Havia 13 sítios assim. Usei a forma correcta, que já estava resolvida
noutro ficheiro deste mesmo projecto.

**O tema claro.** Seis fundos eram branco quase transparente — invisíveis sobre
branco. Passaram a um tom que **inverte com o tema**: claro sobre escuro, escuro
sobre claro.

**Visto a olho, nos dois temas:** nada transborda, os diagramas de pipeline
continuam a caber, o glossário e as perguntas frequentes estão bem.

**Uma imperfeição que encontrei e não é minha:** dos três cartões de agente no
topo, o do meio assenta um pouco mais abaixo. É porque um botão centra o seu
conteúdo quando a grelha o estica, e esse cartão tem uma linha a menos de
exemplos. Já era assim; o texto maior tornou-o mais visível. Anotado abaixo.

---

### Fase 4 — Debug, e a classe duplicada

**Objetivo:** o mesmo tratamento com o padrão já provado, e o fecho do M4.

45 tamanhos abaixo do piso, os 6 `font-mono-orion`, e as cores do Tailwind para
os tokens do mesmo papel (`#f59e0b` e `#d97706` → `--o-warn`; `#22c55e` →
`--o-active`; `#ef4444` → `--o-hot`). Quando a Debug deixar de lhe chamar, nada
no repositório usa `.font-mono-orion` — o bloco sai do `orion.css`.

### Commits Fase 4

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `(a registar)` | Escala, fontes e cores da Debug; a classe duplicada apagada |

### Relatório da Fase 4, em linguagem simples

**O que estava partido, e era mais grave do que o plano dizia.** O plano tratava
as cores desta página como "cores do Tailwind em vez dos tokens" — uma questão
de arrumação. Não era. Medidas contra o fundo, **as quatro estavam abaixo do
mínimo legível no tema claro**:

| Cor | Tema claro | Tema escuro |
|---|---|---|
| Âmbar `#f59e0b` | **2,03** → 5,61 | 8,92 → 10,39 |
| Âmbar `#d97706` | **3,01** → 5,61 | 6,01 → 10,39 |
| Verde `#22c55e` | **2,15** → 5,89 | 8,41 → 10,49 |
| Vermelho `#ef4444` | **3,55** → 5,60 | 5,09 → 6,65 |

O mínimo para texto é 4,5. O rótulo "⚡ DEBUG UI" da barra de topo, a 2,03, era
praticamente invisível para quem usa o tema claro. A razão é a mesma da Fase 3:
uma cor escrita à mão não sabe em que tema está, e estas eram todas claras —
feitas para fundo escuro. Os tokens do Orion invertem.

**E um segundo, no interruptor.** O botão branco do interruptor de "pergunta
estratégica de fechamento", quando ligado, assentava sobre âmbar vivo: **2,15 de
contraste**, nos dois temas. Passou a ser o fundo da página recortado — 10,82 no
escuro, 5,61 no claro.

**O resto.** 61 tamanhos subiram para a escala (nenhum abaixo de 12px, contra 45
antes), as duas últimas fontes fantasma saíram, e a classe duplicada
`.font-mono-orion` foi apagada do `orion.css`.

**Uma troca que não é uma correcção, e digo-a como tal.** O botão "Aplicar
sugestão" tinha texto preto sobre âmbar vivo — 9,78, bom nos dois temas porque
ambas as cores eram fixas. Ao pôr o fundo em token, o texto preto deixava de
servir no tema claro, por isso também passou a token: dá 10,82 no escuro e
**5,61 no claro**. No claro é menos do que os 9,78 de antes. Continua
confortavelmente acima do mínimo, e em troca a cor passa a acompanhar o tema.

**O protótipo não foi tocado.** O `prototipo-autopecas/` também usa
`font-mono-orion`, mas tem uma cópia própria do `orion.css` e não carrega a do
`frontend-crm` — apagar o bloco aqui não lhe mexe. A classe continua a existir
lá, com a definição dele.

### Como foi verificado

| O quê | Resultado |
|---|---|
| Varreduras nos dois ficheiros | tamanho abaixo de 12, hex, `rgba`, `monospace`, `JetBrains`, `font-mono-orion`, concatenação de alfa — **tudo a zero** |
| `classes-em-falta.mjs` | passa |
| `npx tsc --noEmit` | limpo |
| Medição, nos dois temas | 10 alvos; os 3 ecrãs não tocados **iguais**; Debug 49 elementos diferentes, **0 novos, 0 desaparecidos**, 91/91 |
| Cada propriedade diferente | `fontSize`, `lineHeight`, `color`, `outlineColor`, `backgroundColor`, as 4 bordas, `marginLeft` — todas na lista escrita antes |
| Contraste | medido no browser nos dois temas para o botão e o interruptor; calculado para as 4 cores de texto |
| À vista, nos dois temas | nada transborda, tudo legível |

**O que a medição não cobre, e porquê.** A fotografia estática vê **91 de cerca
de 250 elementos** desta página: a gaveta de edição e o painel do JSON estão
atrás de cliques. Previ 2 mudanças de `fontFamily` e a medição deu zero — não
por não terem acontecido, mas por viverem lá dentro. Abri as duas à mão, nos
dois temas, e confirmei: a chave do campo personalizado e os selos do JSON
rendem em IBM Plex Sans, com a classe certa. Pelo mesmo motivo, 47 dos 61
tamanhos é que entram na contagem.

---

## Checks de Validação

### Cenário A — As varreduras mecânicas
- [x] `npx tsc --noEmit` limpo nas quatro fases — 2026-12-23
- [x] `classes-em-falta.mjs` continua a zero — 2026-12-23
- [x] `var(--o-x, fallback)` continua a zero em todo o `src` — 2026-12-23
- [x] `fontSize` literal abaixo de 12 → zero nos dois ficheiros — 2026-12-23
- [x] `JetBrains` / `const mono` / `monospace` / `font-mono-orion` → zero nos
      dois ficheiros e no `frontend-crm` inteiro — 2026-12-23.
      **Correcção ao enunciado original**, que dizia «zero no repositório»: o
      `prototipo-autopecas/` continua a usar `font-mono-orion`, e deve. Tem uma
      cópia própria do `orion.css`, com a sua própria definição da classe, e não
      carrega a do `frontend-crm`
- [x] `` `${...}` `` seguido de dois dígitos hex → zero — 2026-12-23

### Cenário B — A medição, nos dois temas
- [x] `orion-regressao.mjs comparar`: `0 novos, 0 desaparecidos` nos 4 alvos
      alterados; os 3 ecrãs não tocados **iguais** nos dois temas — 2026-12-23
- [x] Toda a propriedade diferente está na lista escrita **antes** de correr —
      2026-12-23. Uma previsão falhou por defeito: previ 2 `fontFamily` na Debug
      e a medição deu zero, por viverem atrás de cliques. Confirmadas à mão, nos
      dois temas

### Cenário C — O tema claro à vista
- [x] Debug conferida à vista nos dois temas — 2026-12-23: nada transborda,
      tudo legível. Tipos de Agentes conferida na Fase 3
- [x] Contraste medido, que é o que a vista não garante — 2026-12-23: as 4
      cores de texto da Debug estavam **todas abaixo de 4,5 no tema claro**
      (2,03 · 3,01 · 2,15 · 3,55) e passaram a 5,6–5,9; o botão do interruptor
      estava a 2,15 nos dois temas e passou a 10,82 / 5,61

### Cenário D — O que o CLAUDE.md obriga
- [ ] `docs/architecture/agentes/` (3 + README) e skills `agente-0X-*` revistos:
      confirmar que nenhum descreve o aspecto da página

---

## Ajustes Possíveis Pós-Implementação

1. **As maiúsculas forçadas e a entreletra larga** continuam na Tipos de
   Agentes. O M4 mandava tirá-las; não são defeito, são escolha visual, e o
   combinado desta fatia foi corrigir só o que está partido. **Enquanto isto não
   for decidido, o M4 não fecha por inteiro.**
2. **O cartão do meio desalinhado.** Os três cartões de agente são `<button>`
   dentro de uma grelha que os estica; um botão centra verticalmente o conteúdo,
   e o do meio tem uma linha a menos de exemplos, por isso assenta mais abaixo.
   Pré-existente, mais visível com o texto maior. Resolve-se com
   `display: flex; flex-direction: column` nos três.
3. **A captura de página inteira falha em páginas longas** nesta máquina
   (`Page.captureScreenshot timed out`) — o mesmo motivo que matou a comparação
   por píxeis. Funciona na janela. Se vier a ser preciso, dividir a página em
   secções em vez de a capturar inteira.
4. **A medição não cobre larguras nem alturas**, de propósito, por isso não vê
   texto a mudar de linha. Hoje isso confirma-se à vista. Se as fatias seguintes
   mexerem muito em tamanhos, vale a pena registar também a altura das caixas
   que têm altura fixa.
5. **A stack da fonte está escrita 14 vezes no `orion.css`** e não há token de
   família (`--o-ff-data`). Foi por isso que os 25 sítios da mono tiveram de
   passar por `className` em vez de por token.
6. **O `prototipo-autopecas/` ficou para trás, de propósito.** Tem uma réplica
   do `orion.css` com a `font-mono-orion` apontada à `DM Mono`, e as mesmas
   cores claras à mão. Não é código que corra para clientes — é um protótipo
   estático. Se voltar a ser usado como referência visual, vale alinhá-lo.
7. **O contraste do botão "Aplicar sugestão" no tema claro desceu** de 9,78
   para 5,61 — acima do mínimo, mas abaixo do que era. Se incomodar, o remédio
   é um token de "preenchimento vivo com texto por cima" que não seja o
   `--o-warn`, que no tema claro é escuro de propósito.
8. **Os outros ecrãs do `frontend-crm` nunca foram medidos assim.** As 4 cores
   do Tailwind estarem todas ilegíveis no tema claro nesta página sugere que o
   mesmo pode estar noutros sítios. Uma varredura de contraste por ecrã, fora
   da Área do Agente, diria em meia hora se há mais.
