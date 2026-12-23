# Fix M13 — o tipo de agente é invisível para quem diz o que falta configurar

**Branch:** `fix/m13-primeiro-passo-tipo-agente`
**Status:** Em andamento
**Autonomia:** manual
**Fecha:** M13 de `docs/plans/ai-profile-pagina-melhorias-futuras.md`
**Aberto em:** 2026-12-23

---

## Motivação

O M13 nasceu na graduação do M2 e **diz uma coisa que não é verdade**, escrita
por mim: que *«nenhuma rota leva a `/onboarding`»* e que por isso é preciso
construir um primeiro passo guiado.

A rota existe (`frontend-crm/src/App.tsx:194`, dentro de `<Protected>`), a página
existe (`pages/Onboarding.tsx`) e o assistente funciona
(`components/agente/OnboardingWizard.tsx`, 364 linhas, 7 passos). O que não existe
é **alguma coisa que ligue para lá**: procurar `/onboarding` em todo o
`frontend-crm`, `backend-core` e `backend-crm` devolve exactamente uma ocorrência
— a própria definição da rota.

A outra metade do que escrevi é verdade: o `handleFinish` do assistente grava
`brand_name`, `niche`, `offer_description`, `target_audience` e `offer_pack`, e
**não grava `template_key`**. Quem o acabasse continuava sem tipo de agente.

O resto da premissa também era largo de mais. Caminho para a Área do Agente já
existe em três sítios:

| Onde | O que já existe |
|---|---|
| `components/AppSidebar.tsx:104` | entrada de menu para `/ai-profile` |
| `components/dashboard/AgentSetup.tsx` | lista «Configuração do agente» com o que falta, e botão «Completar» |
| `components/agente/CamadaIdentidade.tsx:446` | o escolhedor dos 3 tipos, a funcionar, com o `AGENT_PRESETS` |

---

## Problemas Identificados (estado anterior)

O defeito real é mais estreito, e é da mesma família do M2: **o tipo de agente é
invisível para todos os indicadores que dizem o que falta.**

1. **O Dashboard não conta o tipo (`frontend-crm/src/lib/dashboardMetrics.ts`,
   `agentSetup()`):** o grupo «Identidade» verifica nome, empresa, forma de
   vender, modo de identidade e tom de voz — não o tipo de agente. E a forma de
   vender **nunca está vazia** (o `backend-core` grava `sdr_scheduler` por
   omissão), por isso o Dashboard chega a dizer «Identidade · Completa» a uma
   conta que não escolheu tipo nenhum.

2. **O Resumo tem a mesma omissão (`frontend-crm/src/pages/AiProfile.tsx:102`):**
   `layer1Complete` ignora o `template_key`, logo o selo diz «Camada 1 ·
   Completa» sem o tipo estar escolhido.

3. **A escolha não é apresentada como primeiro passo
   (`frontend-crm/src/pages/AiProfile.tsx`, painel Resumo):** o tipo é um cartão
   entre ~20. Para uma conta nova, o Resumo é uma parede de cartões a `—` e nada
   diz por onde começar.

4. **Cor literal no escolhedor (`CamadaIdentidade.tsx`):** o ponto do botão de
   rádio seleccionado está escrito a `#fff`. No tema escuro assenta sobre
   `--o-active` `#7ecfb8` (menta clara) e fica quase invisível.

### Decisões do utilizador nesta conversa

1. **O Resumo como primeiro passo**, com os três tipos ali mesmo — não ligar o
   assistente de `/onboarding`, que fica como está (desenho antigo, fora do
   Orion, e repete campos que as Camadas 1 e 6 já editam).
2. **Não travar o bot.** Em runtime, `map_template_key_to_agent_type("")` devolve
   `agent_1` (`backend-crm/services/agent_type.py`) e nada impede um perfil por
   configurar de falar com leads reais. Fica como está: só avisar. Travar calaria
   contas que hoje funcionam como Agente 01 sem ninguém dar por isso, e muda o
   comportamento do agente.

### O que não vai ser feito, e porquê

- **Não se liga o `/onboarding`.** Decisão do utilizador. Fica órfão de propósito,
  e isso passa a estar escrito no doc de arquitectura em vez de ser descoberto
  outra vez.
- **Não se trava o bot** quando não há tipo escolhido. Decisão do utilizador, e é
  categoria que nunca sobe sem ele.
- **Não se põe `sdr_padrao` por omissão** em lado nenhum do frontend — é a
  mentira que o M2 veio tirar da página. O `backend-crm` já o faz em runtime;
  isso fica registado, não imitado.

---

## Fase 1 — Os indicadores passam a ver o tipo

Duas linhas, da mesma família das do M2.

**`frontend-crm/src/lib/dashboardMetrics.ts`** — o grupo «Identidade» de
`agentSetup()` ganha `["Tipo de agente", profile.template_key]`. O campo já existe
no tipo (`AiProfilePayload.template_key: string`, `services/api.ts:73`) e a string
vazia é falsy, por isso entra sozinha no `missing`.

**`frontend-crm/src/pages/AiProfile.tsx`** — `layer1Complete` (linha 102) passa a
exigir `config.template_key`.

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `37a0610b` | O tipo de agente entra no Dashboard e no selo da Camada 1 |

---

## Fase 2 — O escolhedor passa a ser uma peça só

O bloco `{/* Seletor de tipo de agente */}` de `CamadaIdentidade.tsx` (a partir da
linha 446) sai para **`frontend-crm/src/components/agente/SeletorTipoAgente.tsx`**,
com props `{ templateKey, agentMode, onSelect }`, e a Camada 1 passa a usá-lo.

É a regra escrita da própria página — *«Uma camada nova, ou um card novo numa
camada existente, usa estas — nunca uma cópia local»*
(`docs/architecture/agents.md`) — e é o que permite a Fase 3 não duplicar 55
linhas de estilos.

Uma correcção no caminho: o ponto do rádio passa de `#fff` a `var(--o-bg)`, que é
escuro no tema escuro e claro no claro. É a quinta armadilha do Orion — *uma cor
literal não sabe em que tema está* — já registada em
`docs/architecture/orion-design-system.md`.

### Commits Fase 2

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `a840887e` | O `SeletorTipoAgente` extraído, e o ponto do rádio em token |

---

## Fase 3 — O Resumo apresenta a escolha como primeiro passo

`PainelResumo` passa a receber `onUpdate` — o `updateConfig` que já existe
(`AiProfile.tsx:414`) e que as oito camadas já recebem. Quando
`config.template_key === ''`, acima da secção da Camada 1 entra um painel «Comece
por aqui», com uma linha a dizer que todas as camadas dependem desta escolha e o
`SeletorTipoAgente` por baixo.

Escolher põe `template_key` + `agent_mode` no rascunho; **a gravação é a que já
existe** — o `DraftBanner` no topo do Resumo acende e «Publicar alterações» grava.
Sem caminho de gravação novo.

O resto do Resumo **continua visível por baixo**. Esconder seria trocar um
indicador falso por um ecrã que esconde o que lá está — a mesma falha com outro
sinal.

Não há risco de o painel piscar enquanto carrega: o `config` inicial é o
`DEFAULT_AGENT_CONFIG` (`template_key: 'sdr_padrao'`) e há um `if (loading)` com
retorno antecipado na linha 467.

### Commits Fase 3

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `(a registar)` | — |

---

## Checks de Validação

### Cenário A — As varreduras mecânicas
- [x] `tsc --noEmit` limpo nas três fases — 2026-12-23. **Correr o binário local**
      (`node node_modules/typescript/bin/tsc`): o `npx tsc` apanha um TypeScript
      mais recente, de fora do projeto, que já removeu o `baseUrl` e dá um
      `TS5102` falso
- [x] `classes-em-falta.mjs` continua a zero — 2026-12-23 (82 definidas). Todos os
      tokens dos dois ficheiros novos conferidos um a um contra o `orion.css`
- [x] `var(--o-x, fallback)` continua a zero em todo o `src` — 2026-12-23

### Cenário B — A extracção da Fase 2 é neutra
- [x] `identidade-variaveis` **IGUAL** nos dois temas depois da Fase 2 —
      2026-12-23 (330 e 322 elementos, iguais à referência). As únicas duas
      fotografias que mudaram continuaram a ser as da Fase 1
- [x] Contraste do ponto do rádio medido nos dois temas, antes e depois —
      2026-12-23, com o perfil semeado a `sdr_padrao`/`sdr_scheduler` (dos 3
      anéis, 1 marcado):

      | Tema | Antes (`#fff`) | Depois (`var(--o-bg)`) |
      |---|---|---|
      | Escuro | **1,83** | **10,93** |
      | Claro | 6,24 | **5,89** |

      No escuro era branco sobre menta clara: invisível na prática. No claro
      desce, e fica registado como troca, não como melhoria — continua acima do
      mínimo de 4,5

### Cenário C — Quem já escolheu não vê diferença
- [x] `resumo-com-tipo` **IGUAL** nos dois temas, nas três fases — 2026-12-23
      (251 e 243 elementos, iguais à referência no fim da Fase 3)
- [x] Os restantes alvos continuam IGUAL — 2026-12-23 (12 de 14 fotografias
      IGUAL; as 2 que mudam são as do `resumo-sem-tipo`)

### Cenário D — A conta sem tipo escolhido
- [x] `resumo-sem-tipo` muda na Fase 3 — 2026-12-23. 249 → 296 elementos, e o
      diff inteiro é a inserção: `div[4]`…`div[15]` renumerados um lugar abaixo,
      47 elementos novos que são o painel (`div[4]/div[0]/svg` é o ícone)
- [x] Resumo com `template_key: ""`: o painel «Comece por aqui» existe e tem os
      três tipos; com `sdr_padrao`, **não existe** — 2026-12-23
      (`existe: true, tiposVisiveis: 3` contra `existe: false`)
- [x] Clicar um tipo no Resumo acende o `DraftBanner`, e o `PUT /ai-profiles/me`
      de «Publicar alterações» leva `template_key` e `agent_mode` certos —
      2026-12-23, duas corridas seguidas: clicar «Agente 03 · Híbrido» →
      «Modo de edição» + «Publicar alterações» → PUT com
      `template_key: "hybrid_scheduler"`, `agent_mode: "agenda"`, que é
      exactamente o par do preset `a3`
- [x] «Camada 1 · Incompleta» com o tipo vazio, mesmo com nome e empresa
      preenchidos — 2026-12-23 (`o-badge-warn=Incompleta` contra
      `o-badge-ok=Completa` com `sdr_padrao`). Na `main` dava `Completa` nos dois
- [x] Contraste dos textos do painel novo, nos dois temas — 2026-12-23:
      título 13,37 / 14,09 · explicação 5,86 / 5,43 · rótulo 5,86 / 5,43
      (escuro / claro), todos acima de 4,5. O fundo é um `color-mix` translúcido,
      composto sobre o primeiro ancestral opaco antes de medir

### Cenário E — O Dashboard
- [x] Dashboard com `template_key: ""`: a lista diz `Falta: Tipo de agente` e o
      botão «Completar» está lá — 2026-12-23. `Identidade · 3 de 6 · Falta: Tipo
      de agente, Modo de identidade, Tom de voz`; com `sdr_padrao`, `4 de 6 ·
      Falta: Modo de identidade, Tom de voz`. Na `main`: `3 de 5 · Falta: Modo de
      identidade, Tom de voz` — o tipo não era sequer mencionado

---

## Ajustes Possíveis Pós-Implementação

- **O `/onboarding` continua órfão.** A rota e o assistente funcionam, nada lhes
  aponta, e ele não grava `template_key`. Por decisão do utilizador fica assim
  nesta implementação; o registo passa a estar no doc de arquitectura, para não
  ser descoberto uma terceira vez.
- **O agente real continua a tratar «sem tipo» como Agente 01.**
  `map_template_key_to_agent_type("")` devolve `agent_1` e nada impede um perfil
  por configurar de falar com leads reais. Decisão do utilizador: só avisar, não
  travar. Travar muda o comportamento do agente e podia calar contas que hoje
  funcionam assim sem ninguém dar por isso.
- **`fontSize: 14` em vez de token**, no título de cada cartão do
  `SeletorTipoAgente` — veio tal e qual da `CamadaIdentidade`. `--o-fs-nav` é 14px,
  logo a troca não mudaria nada à vista. Fica para o M9, que é o item dos estilos
  em linha.
- **O `npx tsc` deste repositório apanha um TypeScript de fora.** Dá um `TS5102`
  («`baseUrl` foi removido») que não tem nada a ver com o código. Vale fixar o
  caminho do binário local no sítio onde o comando está documentado.
- **O `node_modules` do `frontend-crm` tinha 83 pacotes em falta** no início desta
  implementação — apagados por engano na limpeza da worktree do M2 (uma remoção
  recursiva que atravessou a junção do `node_modules`, porque o comando que devia
  tirar a junção falhou em silêncio). Reposto com `npm install` a 2026-12-23: 83
  acrescentados, 461 auditados, os 75 atalhos do `.bin` de volta. Os 76 que
  continuam ausentes são binários de outras plataformas, marcados `optional` no
  lock. O `package-lock.json` ganhou anotações `"peer": true`, sem mudar versão
  nenhuma.
