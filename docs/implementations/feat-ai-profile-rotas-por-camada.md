# Página AI Profile — uma rota por camada

**Branch:** `feat/ai-profile-rotas-por-camada`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

A página `/ai-profile` tem 10 painéis (Resumo, Camadas ①–⑧ e Conexão) e todos
viviam na mesma URL: qual deles aparecia era guardado só em estado React
(`activePanel`). O utilizador reportou o efeito prático disso — ao carregar no
botão "voltar" do browser esperando regressar à aba anterior, saía da página
inteira e perdia o acesso ao que estava a fazer.

Causa raiz: a navegação entre painéis não escrevia nada no histórico do
browser, portanto a entrada de histórico anterior era sempre o ecrã de onde o
utilizador tinha entrado (Kanban, Dashboard), e não a aba visitada antes.

---

## Problemas Identificados (estado anterior)

1. **Voltar sai da página e deixa cair o rascunho:**
   `frontend-crm/src/pages/AiProfile.tsx:270` — `activePanel` era
   `useState<PanelId>('overview')`. Navegar Resumo → Qualificação → Fluxo de
   Venda não criava entradas de histórico; o primeiro "voltar" saía de
   `/ai-profile` e o `config` editado e ainda não publicado desaparecia com o
   desmontar do componente.

2. **Nenhuma secção era endereçável:** F5 ou um link partilhado caía sempre no
   Resumo. Os avisos que já apontam para esta página
   (`WhatsappDisconnectBanner.tsx:22`, `lib/dashboardMetrics.ts:176,183,190`,
   `followups/FollowUpStates.tsx:79`) não conseguiam abrir a secção de que
   falavam, obrigando o utilizador a encontrá-la à mão.

3. **Navegação inalcançável por teclado:** `AiProfile.tsx:432-443` — os 9 itens
   do subnav eram `div` com `onClick`, 0 de 9 alcançáveis por `Tab`. Registado
   como item **M1** em `docs/plans/ai-profile-pagina-melhorias-futuras.md`.

4. **Painel impossível dava ecrã em branco:** `AiProfile.tsx:498,508` — as
   camadas ⑤ Apresentação e ⑥ Oferta são exclusivas de um modo de agente
   (`isScheduleMode` / `isDirectMode`). Com a secção na URL, um endereço como
   `/ai-profile/apresentacao` numa conta de modo direto passava a ser
   alcançável à mão e renderizaria conteúdo nenhum.

---

## Abordagem

```
/ai-profile                  → redirect (replace) → /ai-profile/resumo
/ai-profile/:secao           → AiProfile, painel derivado do parâmetro
  ├─ slug conhecido          → painel correspondente
  ├─ slug desconhecido       → redirect (replace) → /ai-profile/resumo
  └─ slug de secção que o modo do agente não tem (apresentacao/oferta)
                             → redirect (replace) → /ai-profile/resumo
                               (só depois de a configuração carregar)
```

| Painel | Rota |
|---|---|
| `overview` | `/ai-profile/resumo` |
| `c1` | `/ai-profile/identidade` |
| `c2` | `/ai-profile/qualificacao` |
| `c3` | `/ai-profile/pipeline` |
| `c4` | `/ai-profile/conhecimento` |
| `c5` | `/ai-profile/apresentacao` |
| `c6` | `/ai-profile/oferta` |
| `fluxo` | `/ai-profile/fluxo-de-venda` |
| `followup` | `/ai-profile/follow-up` |
| `conexao` | `/ai-profile/conexao` |

`/ai-profile` continua a funcionar: `backend-core/app/services/whatsapp_connections.py:54,89`
monta esse endereço em e-mails já enviados a clientes.

---

## Plano de Implementação

### Fase 1 — rotas da página

**Objetivo:** cada painel com endereço próprio; voltar/avançar percorre as abas

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/App.tsx` | Rota `/ai-profile` passa a redirect; nova rota `/ai-profile/:secao` |
| `frontend-crm/src/pages/AiProfile.tsx` | `activePanel` derivado de `useParams()`; subnav em `<Link>`; redirects de slug inválido e de secção indisponível |
| `frontend-crm/src/styles/orion.css` | `a.o-subnav-item { text-decoration: none; }` |

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `b3864673` | rotas por camada + subnav em `<Link>` + docs |

**Detalhes do commit `b3864673`:**
- `frontend-crm/src/App.tsx` — `/ai-profile` passa a `<Navigate to="/ai-profile/resumo" replace />`; nova rota `/ai-profile/:secao` com a página
- `frontend-crm/src/pages/AiProfile.tsx` — `SLUG_BY_PANEL`/`PANEL_BY_SLUG` e `aiProfilePath()` no topo do ficheiro; `activePanel` vem de `useParams()`; `navigate(panel)` escreve na URL (assinatura inalterada, por isso `PainelResumo` e os `onBack` não mudaram); `window.scrollTo` passa a efeito em `[activePanel]`; dois efeitos de redirect (`replace`) para slug desconhecido e para camada que o `agent_mode` não tem, este último só com `loading === false`; subnav de `div`+`onClick` para `<Link>` com `aria-current` e `o-focusable`
- `frontend-crm/src/styles/orion.css` — `a.o-subnav-item { text-decoration: none; }`
- `docs/architecture/agents.md` — secção "UI de `/ai-profile`" ganha o mapa de rotas, os três redirects e a nota de que o rascunho sobrevive à troca de aba
- `docs/plans/ai-profile-pagina-melhorias-futuras.md` e `docs/plans/README.md` — item M1 removido (resolvido pelos `<Link>`)

### Relatório da Fase 1 (linguagem simples)

Cada aba da página passou a ter o seu próprio endereço — `/ai-profile/resumo`,
`/ai-profile/identidade`, `/ai-profile/qualificacao`, e assim por diante. Isso
muda três coisas no dia-a-dia:

1. **O "voltar" do browser agora anda para trás dentro da página**, aba a aba,
   em vez de atirar o utilizador para fora dela. O rascunho por publicar deixa
   de se perder nesse gesto.
2. **Dá para guardar nos favoritos, recarregar com F5 ou enviar a alguém o
   endereço de uma camada concreta** e cair exatamente lá.
3. **Os separadores do topo passaram a ser links a sério**: abrem em separador
   novo com o botão do meio do rato e chegam-se por `Tab`, coisa que antes era
   impossível (era o item M1 da lista de melhorias, agora resolvido).

O endereço antigo, `/ai-profile`, continua a funcionar e leva ao Resumo — havia
e-mails enviados a clientes com ele. Endereços inventados (`/ai-profile/xpto`)
e camadas que o agente da conta não tem também voltam ao Resumo, em vez de
mostrarem um ecrã em branco.

**Para validar:** Cenários P1, P2, P3, P4, P5 e P6, abaixo (P7 já validado).

---

### Fase 2 — os avisos abrem a secção certa

**Objetivo:** quem clica num aviso cai na camada de que o aviso fala

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/components/WhatsappDisconnectBanner.tsx` | `/ai-profile` → `/ai-profile/conexao` |
| `frontend-crm/src/lib/dashboardMetrics.ts` | 3 ações de WhatsApp → `/ai-profile/conexao` |
| `frontend-crm/src/components/followups/FollowUpStates.tsx` | "Configurar follow-up automático" → `/ai-profile/follow-up` |

### Commits Fase 2

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `57d660e8` | avisos de WhatsApp e de follow-up apontam para a camada certa |

**Detalhes do commit `57d660e8`:**
- `frontend-crm/src/components/WhatsappDisconnectBanner.tsx` — botão "Reconectar" do banner vermelho
- `frontend-crm/src/lib/dashboardMetrics.ts` — ações "Reconectar", "Conectar" e "Verificar" do estado do agente no Dashboard
- `frontend-crm/src/components/followups/FollowUpStates.tsx` — "Configurar follow-up automático"
- `docs/architecture/whatsapp-connection.md` — destino do banner atualizado

### Relatório da Fase 2 (linguagem simples)

Os avisos que falam de um assunto concreto passam a abrir a camada desse
assunto: o banner vermelho de WhatsApp desligado e os botões de conexão do
Dashboard vão direto à Conexão; "Configurar follow-up automático" vai direto à
Camada 8. Antes todos caíam no Resumo e deixavam a procura para o utilizador.

Os links genéricos — menu lateral, cartões do agente no Dashboard, onboarding,
Tipos de Agentes — ficaram como estavam: levam ao Resumo, que é o destino certo
para quem só quer "ir à configuração".

**Para validar:** Cenário P8, abaixo.

---

---

## Fase 3 — Correção vinda do teste: anel de foco cortado (16/12/2026)

### Problema identificado

Ao validar o Cenário P6, o anel de foco do separador aparecia só como duas
barras verticais, uma de cada lado — parecia um divisor, não um foco. A barra
de separadores tem `overflow-x: auto`, o que torna o `overflow-y` também `auto`,
e o anel partilhado da página (`outline-offset: 2px`, em `.o-focusable:focus-visible`)
é desenhado 2px **por fora** do item: como o item ocupa a altura toda da barra,
o topo e o fundo do anel ficavam cortados.

### Correção

| Arquivo | Mudança |
|---|---|
| `frontend-crm/src/styles/orion.css` | `a.o-subnav-item:focus-visible { outline-offset: -2px; }` — o anel passa a ser desenhado por dentro do item, onde nada o corta |

Vale só para os separadores: os cards e interruptores das camadas não estão
dentro de nenhuma caixa com `overflow`, e mantêm o anel por fora.

### Commits Fase 3

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `bb81edf4` | anel de foco do subnav desenhado por dentro do item |

### Relatório da Fase 3 (linguagem simples)

**Antes:** quem navegasse com o teclado via apenas dois traços verticais a
marcar o separador em que estava — fácil de confundir com uma linha de
separação.
**Agora:** o separador focado fica com um retângulo completo à volta, igual ao
que já marca os cards das camadas.
**Para validar:** Cenário P6, abaixo (já validado).

## Checks de Validação

> Validados a 16/12/2026 com o browser automatizado (`puppeteer-core` + Chrome),
> API simulada por interceção e um servidor Vite próprio na porta 5190 — o
> servidor e o backend do utilizador não foram tocados. 21 de 21 verificações
> passaram.

### Cenário P1 — Voltar percorre as abas em vez de sair
- [x] Entrar por `/ai-profile` e confirmar o endereço `/ai-profile/resumo`
- [x] Navegar Qualificação → Fluxo de Venda → Conexão
- [x] Carregar em voltar 3× e confirmar a sequência inversa, sem sair da página
- **Validado em:** 16/12/2026 — os três cliques deram `/ai-profile/qualificacao`,
  `/ai-profile/fluxo-de-venda` e `/ai-profile/conexao`; os três "voltar" deram
  `fluxo-de-venda → qualificacao → resumo`, com a barra de separadores ainda em
  ecrã (painel "Resumo do agente")

### Cenário P2 — Link direto e F5
- [x] Abrir `/ai-profile/follow-up` directamente: abre na Camada 8 com o separador marcado
- [x] F5 mantém-se na mesma secção
- **Validado em:** 16/12/2026 — painel "Follow-up", separador ativo "⑧ Follow-up";
  depois do F5, mesmo endereço e mesmo painel

### Cenário P3 — Rascunho sobrevive à troca de aba
- [x] Em Identidade, mudar o nome do agente sem publicar
- [x] Ir ao Resumo e voltar a Identidade: valor editado e banner "Modo de edição" continuam lá
- **Validado em:** 16/12/2026 — nome mudado para "Mariana Teste" na gaveta da
  Camada 1; no Resumo e de volta à Identidade o valor novo e o banner de
  rascunho continuavam presentes

### Cenário P4 — Secção que o modo do agente não tem
- [x] Conta de modo direto: `/ai-profile/apresentacao` → Resumo
- [x] Mesma conta: `/ai-profile/oferta` → fica na Oferta (o redirect esperou o carregamento)
- [x] Conta de agendamento: o inverso — `/oferta` → Resumo, `/apresentacao` fica
- **Validado em:** 16/12/2026 — os quatro casos deram o esperado; a Oferta abriu
  com o painel "Oferta e pagamento" e a Apresentação com "Apresentação e
  agendamento", o que prova que o redirect espera a configuração chegar

### Cenário P5 — Slug inválido
- [x] `/ai-profile/xpto` → Resumo, sem cair no `NotFound`
- **Validado em:** 16/12/2026 — acabou em `/ai-profile/resumo`, painel "Resumo do
  agente", sem texto de 404

### Cenário P6 — Teclado (resolve o M1)
- [x] `Tab` passa pelos itens do subnav com anel de foco visível
- [x] `Enter` abre a secção focada
- **Validado em:** 16/12/2026 — os 9 separadores da conta (a ⑥ Oferta não
  aparece em modo agendamento) foram todos alcançados por `Tab`; `Enter` em
  "① Identidade", partindo do Resumo, abriu `/ai-profile/identidade`; o ativo
  leva `aria-current="page"`. O anel de foco aparecia cortado — corrigido na
  Fase 3 e reconfirmado por captura

### Cenário P7 — Build
- [x] `npm run build` no `frontend-crm` sem erros
- [x] `tsc -p tsconfig.app.json`: 61 erros, os mesmos antigos de `main`, nenhum nos ficheiros alterados
- **Validado em:** 16/12/2026 — build em 10,19s; `grep` por `AiProfile`, `App.tsx`,
  `dashboardMetrics`, `FollowUpStates` e `WhatsappDisconnect` na saída do `tsc`
  não devolve nada

### Cenário P8 — Avisos abrem a secção certa (Fase 2)
- [x] Banner de WhatsApp desligado → `/ai-profile/conexao`
- [x] "Configurar follow-up automático" na página Follow-ups → `/ai-profile/follow-up`
- **Validado em:** 16/12/2026 — na página `/follow-ups` com o alerta ligado, os
  dois `href` estavam certos e o clique no segundo abriu mesmo o painel
  "Follow-up"

---

## Ajustes Possíveis Pós-Implementação

- Avisar antes de sair da página com rascunho por publicar (`beforeunload`): o
  risco deixou de existir entre abas, mas continua ao fechar o separador.
- As camadas com separadores internos (ex.: Conhecimento) podiam ter o seu
  próprio nível de rota, se o utilizador sentir a mesma falta lá dentro.
