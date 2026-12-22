# Página AI Profile — melhorias futuras

> Contexto: itens deixados de fora da graduação de
> `feat-ai-profile-revisao-camadas.md` (revisão camada por camada da página
> `/ai-profile` do `frontend-crm`: primitivas partilhadas, selos honestos e o
> controlo certo em cada campo).

## M2 — Selo verde quando o modelo de agente é desconhecido

**Prioridade: MÉDIA**

O card "Seções críticas" do painel Resumo conta quantas seções críticas da Base
de Conhecimento estão preenchidas. Quando a conta tem um `template_key` que a
página não conhece, não há seções críticas nenhumas e o card mostra
"0 de 0 preenchidas" com o selo de completo — diz que está tudo bem sobre uma
conta que o ecrã não sabe ler.

Decidir o que mostrar nesse caso: ou um aviso ("modelo de agente não
reconhecido"), ou nenhum selo. O contrário — um selo verde — é exatamente o
tipo de indicador falso que a revisão veio tirar da página.

## M3 — Horários de atendimento do profissional com construtor estruturado

**Prioridade: MÉDIA**

`professional_availability` continua a ser uma caixa de texto livre (ex.:
`"Seg a Sex: 14h, 16h, 18h"`) porque o valor é injetado tal e qual no prompt da
filha de agendamento, como "DISPONIBILIDADE DO PROFISSIONAL" — ver
[`docs/architecture/agenda.md`](../architecture/agenda.md). Um construtor de
horários (dias × faixas) seria mais fácil de preencher e impossível de escrever
mal, mas muda o formato que a LLM recebe.

Exige decidir primeiro, com o backend, se a serialização do construtor é
convertida para a mesma frase em texto, ou se o prompt passa a receber uma
estrutura — e medir o efeito nas respostas antes de trocar a UI.

## M4 — Tipos de Agentes e Debug ficaram a meio da escala tipográfica

**Prioridade: MÉDIA**

`frontend-crm/src/pages/TiposAgentes.tsx` e `DebugAiProfile.tsx` são as outras
duas páginas montadas sobre o `OrionShell`, logo partilham
`frontend-crm/src/styles/orion.css`. Quando `/ai-profile` passou para a escala
com piso de 12px, estas herdaram a parte que vem das classes — `.o-btn` nas duas
e `.o-field-label` no Debug — mas os tamanhos escritos inline continuam como
estavam: 10–11px no Tipos de Agentes e 8–9px no Debug, com `letterSpacing` de
1.5–3px e `textTransform: 'uppercase'`.

É o mesmo trabalho já feito em `/ai-profile`, e no mesmo mapa:

```
7  8  9  9.5  10  10.5   ->  --o-fs-xs    (12px)  PISO: selos, tags, contagens
11  11.5                 ->  --o-fs-sm    (13px)  linha secundária, rótulo, botão
12  12.5  13  13.5       ->  --o-fs-base  (15px)  corpo, valores
14 e acima               ->  inalterado
```

A escala mudou depois de isto ter sido escrito (graduação de
`feat-tipografia-icones-agente.md`): `--o-fs-base` passou de 14px para 15px,
`--o-fs-display` de 26 para 28, o `--o-fs-xl` deixou de estar sem uso (18px) e
há `--o-fs-nav` (14px) para navegação. O piso de 12px ficou só com selos, tags e
contagens — um rótulo ou um botão sobe para `--o-fs-sm`. Há também tokens de
entrelinha (`--o-lh-tight/snug/body/long`); um controlo de caixa de altura fixa
declara o seu, senão a entrelinha global cresce-lhe a caixa.

Mais: trocar `.font-mono-orion` por `.font-data-orion` nos 8 sítios (2 no Tipos
de Agentes, 6 no Debug) e tirar as maiúsculas forçadas — os textos de origem já
estão em caixa normal, é só a CSS que os converte.

**Quando isto fechar, apagar o bloco `.font-mono-orion` de `orion.css`:** existe
só porque estas duas páginas ainda o chamam. As regras de tipografia e cor estão
em [`docs/architecture/agents.md`](../architecture/agents.md), secção "UI de
`/ai-profile` — primitivas partilhadas e regras de campo".

> Atenção ao mexer no Tipos de Agentes: o CLAUDE.md obriga a rever
> `docs/architecture/agentes/` e as skills `agente-0X-*` sempre que essa página
> muda. Uma alteração só de tipografia não muda o comportamento de nenhum
> agente, mas convém confirmar que nenhum doc descreve o aspeto da página.

## M5 — Aviso ao fechar o separador com rascunho por publicar

**Prioridade: MÉDIA**

Entre camadas o rascunho já sobrevive: o painel ativo passou a vir da rota e o
componente deixou de desmontar ao trocar de aba. O que continua sem rede é
fechar o separador do browser, ou sair do CRM, com alterações por publicar —
desaparecem sem um aviso.

Um `beforeunload` enquanto `isDirty` em
`frontend-crm/src/pages/AiProfile.tsx` resolve. Cuidado óbvio: desligar o aviso
assim que a configuração é publicada, para não perguntar a quem já guardou.

## M6 — Rotas dentro das camadas que têm navegação própria

**Prioridade: BAIXA**

`/ai-profile/:secao` chega ao nível da camada. Dentro de algumas — a Base de
Conhecimento é a mais visível — há navegação própria que continua só em
estado, com exatamente o problema que a página tinha antes: o voltar do browser
salta a camada inteira em vez de recuar um passo lá dentro.

Só vale a pena se alguém sentir mesmo essa falta — esse é o gatilho. O padrão
a seguir é o mesmo: `SLUG_BY_PANEL`/`PANEL_BY_SLUG` e um nível a mais na rota,
documentado em [`docs/architecture/agents.md`](../architecture/agents.md),
secção "UI de `/ai-profile`".

## M8 — Dois modelos de gravação no mesmo painel (Informações gerais do negócio)

**Prioridade: BAIXA**

No painel "Informações gerais do negócio", no fim da Camada 4, o horário de
funcionamento grava-se sozinho a cada alteração, enquanto telefone, e-mail,
morada, redes sociais e campos personalizados esperam pelo botão **Salvar
informações**. São dois comportamentos no mesmo ecrã.

Hoje a diferença está escrita numa linha de texto por baixo do horário, e a
gravação automática foi confirmada a funcionar contra o backend real. Não é um
defeito — é uma inconsistência que o utilizador tem de aprender.

Unificar (tudo automático, ou tudo pelo botão) é mudança de comportamento, não
de apresentação, e por isso ficou fora do redesenho. Ver
[`docs/architecture/knowledge-base.md`](../architecture/knowledge-base.md),
secção "Painel Informações gerais do negócio".

> Este item surgiu como "Ajuste possível" na graduação de
> `feat-info-negocio-apresentacao.md`.

## M9 — Ecrãs do Agente escritos com estilos em linha, não com as classes do sistema

**Prioridade: BAIXA**

Os painéis de `/ai-profile` e a página Tipos de Agentes são construídos com objectos de
estilo em linha, em vez das classes `.o-*` do Orion — que já trazem borda, raio, transição,
`:focus-visible` e as cores dos dois temas de graça (ver
[`docs/architecture/orion-design-system.md`](../architecture/orion-design-system.md)).

É essa escolha que permitiu o problema que deu origem a este item: nomes de token inventados
espalhados por dez ficheiros, a apagar declarações em silêncio durante meses, sem erro na
consola nem aviso do TypeScript. Numa classe do sistema o engano não acontece, porque não há
nome a escrever.

Hoje não há defeito a correr — os tokens estão todos certos e as varreduras estão a zero. É
arrumação: passar cada ecrã para as classes do sistema, deixando os estilos em linha só para
disposição (grelha, larguras). Trabalho por ecrã, com âmbito próprio, e com prova de que a
aparência não regride.

> Este item surgiu como "Ajuste possível" na graduação de
> `fix-tokens-orion-inexistentes.md`.

## M10 — A lista de blocos da Camada 7 mostra o nome técnico do tipo

**Prioridade: BAIXA**

Em `frontend-crm/src/components/agente/CamadaFluxoVenda.tsx`, o `BlockRow`
desenha o tipo do bloco com `block.typeId.replace(/_/g, ' ')` — o valor cru da
base de dados com os sublinhados trocados por espaços. Quem abre uma fase lê
**"kw trigger"**, **"avancar fase"**, **"midia"**, **"no reply trigger"**.

O rótulo legível já existe e já está a ser usado a dois centímetros de distância:
`BLOCK_TYPE_LABELS` (`blockMeta.tsx`) diz "Palavra-chave", "Avançar Fase",
"Enviar Mídia", "Sem resposta", e é o que aparece nos cards de escolha de tipo e
no cabeçalho do gatilho. Só a linha do bloco é que não o usa.

A troca é de uma linha. O que a torna maior do que parece é a decisão de estilo:
o rótulo da linha está em maiúsculas de 12px com `letter-spacing`, pensado para o
texto curto em minúsculas; "Lógica de Ramificação" é bem mais longo do que
"condicao" e pode partir a linha nas larguras estreitas. Ver como o
`BranchGroupRow`, logo abaixo, já resolve o mesmo problema — escreve
"Lógica de Ramificação" por extenso e sem maiúsculas forçadas.

> Este item surgiu como "Ajuste possível" na graduação de
> `fix-m7-icones-blocos-camada-7.md`.
