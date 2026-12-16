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
| 1 | `(pendente)` | — |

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
| 1 | `(pendente)` | — |

---

## Checks de Validação

### Cenário P1 — Voltar percorre as abas em vez de sair
- [ ] Entrar por `/ai-profile` e confirmar o endereço `/ai-profile/resumo`
- [ ] Navegar Qualificação → Fluxo de Venda → Conexão
- [ ] Carregar em voltar 3× e confirmar a sequência inversa, sem sair da página

### Cenário P2 — Link direto e F5
- [ ] Abrir `/ai-profile/follow-up` directamente: abre na Camada 8 com o separador marcado
- [ ] F5 mantém-se na mesma secção

### Cenário P3 — Rascunho sobrevive à troca de aba
- [ ] Em Identidade, mudar o nome do agente sem publicar
- [ ] Ir ao Resumo e voltar a Identidade: valor editado e banner "Modo de edição" continuam lá

### Cenário P4 — Secção que o modo do agente não tem
- [ ] Conta de modo direto: `/ai-profile/apresentacao` → Resumo
- [ ] Mesma conta: `/ai-profile/oferta` → fica na Oferta (o redirect esperou o carregamento)

### Cenário P5 — Slug inválido
- [ ] `/ai-profile/xpto` → Resumo, sem cair no `NotFound`

### Cenário P6 — Teclado (resolve o M1)
- [ ] `Tab` passa pelos itens do subnav com anel de foco visível
- [ ] `Enter` abre a secção focada

### Cenário P7 — Build
- [ ] `npm run build` no `frontend-crm` sem erros de TypeScript

### Cenário P8 — Avisos abrem a secção certa (Fase 2)
- [ ] Banner de WhatsApp desligado → `/ai-profile/conexao`
- [ ] "Configurar follow-up automático" na página Follow-ups → `/ai-profile/follow-up`

---

## Ajustes Possíveis Pós-Implementação

- Avisar antes de sair da página com rascunho por publicar (`beforeunload`): o
  risco deixou de existir entre abas, mas continua ao fechar o separador.
- As camadas com separadores internos (ex.: Conhecimento) podiam ter o seu
  próprio nível de rota, se o utilizador sentir a mesma falta lá dentro.
