# Informações gerais do negócio — interface e apresentação

**Branch:** `feat/info-negocio-apresentacao`
**Status:** Checks todos validados — pronto a graduar
**Autonomia:** manual

---

## Motivação

A secção "Informações gerais do negócio" (contactos + horário de funcionamento), no fim da
Camada 4 em `/ai-profile/conhecimento`, foi escrita toda com estilos em linha, à margem do
design system Orion. Medindo no browser o que a CSS resolve de facto (`getComputedStyle`,
nos dois temas), apareceram dois defeitos reais — não questões de gosto:

**A secção usava dois tokens que não existem.** Cada declaração que os nomeava era
descartada pelo browser.

| Token | Consequência medida |
|---|---|
| `--o-green` | O quadrado "dia aberto" ficava com `background: transparent` e `border-width: 0px`, e o visto lá dentro era `stroke="#000"` — preto sobre `#080810`. **No tema escuro não se via que dias estavam abertos:** aberto e fechado mediam exactamente igual. O "Salvando…", o "Salvo às" e o selo de campos activos perdiam a cor de sucesso. |
| `--o-border` | **Todas** as bordas da secção mediam `0px / none`: os campos, a régua sob cada cabeçalho e os separadores entre os sete dias. |

(O sistema tem `--o-b0/b1/b2` para contornos; `--border` é o triplo HSL do shadcn, que só
funciona dentro de `hsl(...)`.)

Daí o ar achatado: campos eram lajes translúcidas sem contorno — o fundo era `--o-b1`, um
token de *borda* usado como superfície — e nenhum campo tinha anel de foco, porque nenhum
usava a classe `.o-input`.

**E três problemas de arrumação, também medidos:**

- **346 px de vazio dentro de cada linha do horário**: a primeira hora acabava em x=367 e o
  "até" só começava em x=713. Sete vezes.
- **Um telefone numa caixa de 1038 px** — todos os campos esticavam para a largura toda.
- **Rótulos desalinhados**: 80 px nos campos fixos, até 140 px nos personalizados, por isso
  as duas listas não assentavam na mesma coluna.

Além disso: cabeçalhos de grupo em Literata a 13 px/600 com `letter-spacing: 1px`, quando a
regra escrita no próprio `orion.css` é serifada para valores e IBM Plex Sans para rótulos,
selos e contagens; e uma linha de pré-visualização que repetia os sete dias seguidos
(`Segunda: 09h00-18h00 · Terça: 09h00-18h00 · …`) sem dizer nada que a tabela por cima já
não dissesse.

---

## Abordagem

Ficheiro único: `frontend-crm/src/components/agente/BusinessInfo.tsx`.
O `orion.css` **não foi tocado** — tudo o que era preciso já lá estava. Os estilos em linha
ficaram só para disposição (grelha, larguras); cor, tipo, foco e estados vêm das classes do
sistema (`.o-input`, `.o-textarea`, `.o-toggle`, `.o-btn`, `.o-status-pill`, `.o-focusable`).

```
Antes                                   Depois
─────────────────────────────────────   ─────────────────────────────────────
[rótulo 80px][campo 1038px]             [rótulo 120px][campo ≤420px]
tabela: [☐][dia] ....346px.... até ..   linha: [interruptor][dia][09:00 – 18:00]
sete dias repetidos com "·"             resumo com dias agrupados
sem bordas, sem foco, sem contraste     bordas, anel de foco, interruptor a cor
```

---

## Plano de Implementação

### Fase 1 — Redesenho da secção

| Ficheiro | O que muda |
|---|---|
| `frontend-crm/src/components/agente/BusinessInfo.tsx` | Reescrito: `FactRow` único para todos os campos, `GroupHeader` com contagem, horário em linhas com `.o-toggle`, `summarizeHours()`, tokens corrigidos, rótulos `<label htmlFor>`, confirmação ao remover |

**Decisões tomadas com o utilizador antes de começar:**

1. Arrumação em folha de factos, coluna de 560 px, rótulo à esquerda — não duas colunas, não
   cartões por grupo.
2. Manter as sete linhas editáveis **e** acrescentar o resumo com dias agrupados por baixo.

**O que mudou, em concreto:**

- `--o-green` → `--o-active`; `--o-border` → `--o-b1` (contornos) e `--o-b0` (réguas).
- O quadrado invisível passou a ser o interruptor do sistema (`.o-toggle`, `role="switch"`,
  `aria-checked`), que já traz foco visível, transição e a cor do tema.
- O selo passou de um verde fora da paleta (`rgba(74,222,128,0.08)`) para `.o-status-pill`.
- Horas em IBM Plex Sans com algarismos tabulares, **em estilo em linha e não pela classe
  `.font-data-orion`**: as duas regras têm a mesma especificidade e a `.o-input` está
  declarada depois no `orion.css`, por isso ganharia a Literata.
- `summarizeHours()` junta dias seguidos com o mesmo horário.
- Cabeçalhos de grupo em caixa de frase, Plex Sans 13/600, com a contagem do grupo à direita.
- Todos os campos passaram a ter `<label htmlFor>`; o colapsável tem `aria-expanded`.
- Remover um campo personalizado passou a pedir confirmação na própria linha
  (**única mudança de comportamento**; antes o `✕` apagava à primeira).

**O que ficou igual de propósito:** chamadas à API, modelo de gravação (horário sozinho,
resto por botão), `slugify`, formato guardado do horário e o contrato de `BusinessInfoField`.

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `5c5fa6d2` | Redesenho da secção, tokens corrigidos, acessibilidade |

---

## Checks de validação

Medições feitas com `puppeteer-core` e a API simulada, nos dois temas, comparando a `main`
(porta 5173, o servidor do utilizador) com o ramo (porta 5199).

- [x] **Nenhum token inexistente** — `--o-green` e `--o-border` já não aparecem na secção *(17/12/2026)*
- [x] **Dia aberto distingue-se do fechado** — aberto `rgb(126,207,184)` / fechado `rgb(26,26,46)` no escuro; `rgb(12,110,82)` / `rgb(232,232,242)` no claro *(17/12/2026)*
- [x] **Campos com borda e raio** — `1px`, raio `6px` (eram `0px / none`) *(17/12/2026)*
- [x] **O vazio na linha do horário desapareceu** — 346 px → **32 px** entre as duas horas *(17/12/2026)*
- [x] **Medida dos campos** — telefone de 1038 px → **420 px** *(17/12/2026)*
- [x] **Rótulos alinhados** — fixos e personalizados começam ambos em x=156, campos em x=290 *(17/12/2026)*
- [x] **Vozes tipográficas** — cabeçalhos, rótulos e horas em IBM Plex Sans (horas tabulares), valores em Literata *(17/12/2026)*
- [x] **Rótulos ligados aos campos** — 0 de 10 campos sem `<label for>` *(17/12/2026)*
- [x] **Foco visível por teclado** — anel nos interruptores e nas horas, confirmado por captura *(17/12/2026)*
- [x] **Interruptor responde ao teclado** — Espaço troca `aria-checked` de `false` para `true` *(17/12/2026)*
- [x] **Ordem de tabulação** — interruptor → abre → fecha → dia seguinte *(17/12/2026)*
- [x] **Comportamento inalterado** — mesmo roteiro de 5 acções na `main` e no ramo: os pedidos não-GET saem **byte a byte iguais** (incluindo o DELETE, agora alcançado em dois cliques) *(17/12/2026)*
- [x] **TypeScript** — 61 erros, os mesmos da `main`, **zero** em `BusinessInfo.tsx` *(17/12/2026)*
- [x] **Volta com o backend verdadeiro** — na conta de desenvolvimento (`dev@local.dev`, id 1 — **não** a conta do utilizador), com os backends reais nas portas 8000/8001: reabrir a quarta-feira, pôr a segunda a fechar às 16:30, mudar telefone e e-mail e criar um campo personalizado. Os cinco `PUT`/`POST` responderam `200` e, depois de recarregar a página, **tudo estava lá** — telefone `+351 910 000 002`, e-mail `volta.real.2@exemplo.pt`, segunda `09:00–16:30`, quarta aberta, campo personalizado com o seu valor. O resumo reagrupou sozinho: `Seg 09:00–16:30, Ter–Sex 09:00–18:00, Sáb 09:00–13:00, Dom fechado`. Conferido também direto na API, não só no ecrã. A conta foi **reposta ao estado inicial** no fim (campos a vazio pelo `PATCH .../clear`, os dois campos de teste apagados) e comparada com o retrato tirado antes: idêntica *(17/12/2026)*

---

## Ajustes Possíveis

- O `placeholder` do WhatsApp é igual ao valor de exemplo do Telefone (`+351 912 345 678`).
  Distingue-se pela cor (`--o-dim` vs `--o-text`) e a contagem do grupo diz a verdade, mas um
  campo vazio ainda pode ser lido como preenchido de relance. Vale para todos os `placeholder`
  da app, não só aqui — se mudar, muda em todo o lado.
- O horário grava sozinho e os outros campos esperam pelo botão. Está explicado por uma linha
  de texto, mas o modelo continua misto; unificar seria mudança de comportamento, fora do
  âmbito deste trabalho.
