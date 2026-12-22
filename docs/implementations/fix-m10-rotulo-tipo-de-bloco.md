# fix: a lista de blocos da Camada 7 mostrava o nome técnico do tipo (M10)

**Status:** Checks fechados — pronto para graduar
**Autonomia:** manual
**Branch:** `fix/m10-rotulo-tipo-de-bloco`
**Origem:** `docs/plans/ai-profile-pagina-melhorias-futuras.md` → M10 (BAIXA)

---

## Diagnóstico

Em `frontend-crm/src/components/agente/CamadaFluxoVenda.tsx`, o `BlockRow`
desenhava o tipo do bloco com `block.typeId.replace(/_/g, ' ')` — o valor cru da
base de dados com os sublinhados trocados por espaços. Quem abria uma fase lia
**"kw trigger"**, **"avancar fase"**, **"midia"**, **"no reply trigger"**.

O rótulo legível já existia (`BLOCK_TYPE_LABELS`, em `blockMeta.tsx`) e já era
usado nos nove outros sítios que mostram um tipo de bloco — incluindo o card de
escolha de tipo e o resumo do gatilho, a centímetros de distância no mesmo ecrã.
A linha do bloco era a única excepção.

**Correcção ao enunciado do M10:** o item dizia que o rótulo da linha estava "em
maiúsculas de 12px com `letter-spacing`" e que por isso a troca era maior do que
parecia. Não era verdade — o `<span>` tem `--o-fs-xs`, `fontWeight: 700` e
`color: meta.color`, sem `textTransform` nem `letter-spacing`. O
`BranchGroupRow`, 35 linhas abaixo, já desenhava "Lógica de Ramificação" — o
rótulo mais longo dos doze — nesse mesmo estilo e numa linha só. Não havia risco
de quebra de linha a gerir.

---

## Fase 1 — Rótulo legível, cópia única e plural (única)

**Commit:** `_a registar_`

### 1. O rótulo do `BlockRow` — o M10

`{block.typeId.replace(/_/g, ' ')}` → `{BLOCK_TYPE_LABELS[block.typeId]}`.

Além de legível, passa a ser verificado: `BLOCK_TYPE_LABELS` é um
`Record<SalesFlowBlockTypeId, string>`, logo o compilador garante que os doze
tipos têm rótulo. O `.replace()` aceitava qualquer coisa em silêncio.

### 2. Uma segunda cópia do mesmo rótulo

O `BranchGroupRow` tinha **"Lógica de Ramificação"** escrito à mão onde o
`BlockRow` passou a ler o mapa. Mesma string, duas origens: quem renomeasse o
tipo no mapa deixava esta para trás, sem erro nem aviso.
→ `{BLOCK_TYPE_LABELS.condicao}`.

### 3. Plural nos resumos de tempo

`blockSummary()` montava `${wait_value} ${WAIT_UNIT_LABELS[...]}` sem tratar o
singular: lia-se **"1 dias"**, **"1 horas"**, **"1 minutos"**. Afectava os tipos
`espera` e `no_reply_trigger`.

Novo `waitLabel(value, unit)` ao lado do `blockSummary()`, única leitora do
`WAIT_UNIT_LABELS`. Corta o "s" final quando a quantidade é 1 — as três unidades
(`minutos`, `horas`, `dias`) formam o plural com "s", por isso não é preciso
tabela de excepções. O `wait_value` vem do formulário como string, por isso a
comparação é `Number(value) === 1`: com `'1' === 1` o plural nunca se corrigiria.

### Relatório em linguagem simples

Na lista de blocos de cada fase, o tipo de cada bloco aparecia com o nome interno
do programa: **"kw trigger"**, **"avancar fase"**, **"midia"**, **"no reply
trigger"**. Era o nome que o código usa por dentro, que escapou para o ecrã.

O nome bonito já existia e já estava a ser mostrado no cartão onde se escolhe o
bloco — a dois centímetros de distância, no mesmo ecrã. Só a lista é que não o
usava. Agora lê-se **"Palavra-chave"**, **"Avançar Fase"**, **"Enviar Mídia"**,
**"Sem resposta"** — o mesmo nome em todo o lado.

Aproveitei para corrigir duas coisas na mesma passagem:

- **"1 dias" passou a "1 dia".** Os blocos de espera e de "sem resposta"
  escreviam sempre no plural, mesmo quando era um só. Agora dizem "1 dia",
  "1 hora", "1 minuto" — e "30 minutos" continua como estava.
- **O nome "Lógica de Ramificação" estava escrito à mão num sítio** e vinha da
  lista noutro. Quem lhe mudasse o nome mudava só metade, sem aviso nenhum.
  Agora os dois lêem a mesma lista.

**O que não mudou:** nenhum comportamento. Os mesmos blocos, as mesmas regras,
os mesmos cliques. Só o que está escrito.

### Checks

- [x] `npx tsc --noEmit` passa no `frontend-crm` — 22/12/2026, sem erros
- [x] `typeId.replace` e "Lógica de Ramificação" escrito à mão: zero ocorrências
      em `CamadaFluxoVenda.tsx` — 22/12/2026
- [x] Os 12 tipos mostram o rótulo legível na lista de blocos — 22/12/2026,
      afirmado pelo teste de ecrã contra a lista dos 12 nomes esperados
- [x] "1 dia", "1 hora" (singular) e "30 minutos" (plural intacto) — 22/12/2026
- [x] Sem quebra de linha nem desalinhamento com os rótulos mais longos, nos
      temas claro e escuro — 22/12/2026, 0 erros de consola nas duas voltas

### Como foi testado

O mesmo guião `puppeteer-core` + API simulada da implementação do M7 (Vite
próprio da worktree, 12 tipos de bloco semeados), com as verificações a passar de
"olhar a captura" para **afirmações sobre o texto renderizado**: ler o rótulo de
cada linha de bloco e falhar se algum estiver na lista de nomes técnicos ou fora
da lista dos doze nomes legíveis. Para o plural, blocos semeados de propósito com
`wait_value: '1'` (espera em dias, sem-resposta em horas) e `'30'` (minutos).
