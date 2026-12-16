# Página AI Profile — melhorias futuras

> Contexto: itens deixados de fora da graduação de
> `feat-ai-profile-revisao-camadas.md` (revisão camada por camada da página
> `/ai-profile` do `frontend-crm`: primitivas partilhadas, selos honestos e o
> controlo certo em cada campo).

## M1 — Navegação lateral da página alcançável por teclado

**Prioridade: MÉDIA**

Os 9 itens de navegação do topo da página (`Resumo`, `①`–`⑧`, `Conexão`) são
`div.o-subnav-item` com `onClick` em `frontend-crm/src/pages/AiProfile.tsx`:
0 dos 9 é alcançável por `Tab`, medido com o browser automatizado em `main` e
na branch da revisão. Depois dessa revisão, todos os cards, opções e
interruptores das camadas são `<button>` com foco visível — a navegação entre
painéis é o único caminho da página que ainda exige rato, o que a torna
intransponível para quem não o usa.

A correção é a mesma que foi feita nos cards: `<button type="button">` com
`aria-current` no item ativo, mantendo as classes `o-subnav-item`/`o-active` e
o estilo de foco já definido em `src/styles/orion.css`. Ver
[`docs/architecture/agents.md`](../architecture/agents.md), secção "UI de
`/ai-profile` — primitivas partilhadas e regras de campo".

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
7  8  9  9.5  10  10.5   ->  --o-fs-xs    (12px)  rótulos, selos
11  11.5                 ->  --o-fs-sm    (13px)  linha secundária
12  12.5  13  13.5       ->  --o-fs-base  (14px)  corpo
14 e acima               ->  inalterado
```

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
