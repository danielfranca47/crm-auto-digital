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
| 1 | `(a registar)` | — |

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
| 1 | `(a registar)` | — |

---

## Checks de Validação

### Cenário A — As varreduras mecânicas
- [ ] `npx tsc --noEmit` limpo nas quatro fases
- [ ] `classes-em-falta.mjs` continua a zero
- [ ] `var(--o-x, fallback)` continua a zero em todo o `src`
- [ ] `fontSize` literal abaixo de 12 → zero nos dois ficheiros
- [ ] `JetBrains` / `const mono` / `font-mono-orion` → zero no repositório
- [ ] `` `${...}` `` seguido de dois dígitos hex → zero

### Cenário B — A medição, nos dois temas
- [ ] `orion-regressao.mjs comparar`: `0 novos, 0 desaparecidos` nos 4 alvos
- [ ] Toda a propriedade diferente está na lista escrita **antes** de correr

### Cenário C — O tema claro à vista
- [ ] Uma captura por página em `.light`, conferida à vista: é onde as cores à
      mão eram minas e onde `color-mix` sobre token difere do hex de origem

### Cenário D — O que o CLAUDE.md obriga
- [ ] `docs/architecture/agentes/` (3 + README) e skills `agente-0X-*` revistos:
      confirmar que nenhum descreve o aspecto da página

---

## Ajustes Possíveis Pós-Implementação

*(a preencher durante a implementação)*
