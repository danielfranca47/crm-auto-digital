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
