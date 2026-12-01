# Dashboard do CRM: organizado e fácil de entender

**Branch:** `feat/dashboard-organizado`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

O utilizador pediu um Dashboard mais organizado e fácil de entender. A leitura do código mostrou que
parte da confusão não é visual: vários números estão errados. O layout e as contagens mudam juntos.

---

## Problemas Identificados (estado anterior)

1. **Contagens erradas (`components/Dashboard.tsx`):** filtrava por `prospecting`, `qualified`, `scheduled`,
   `meeting` e `archived`, que não existem em `LeadStatus`. Com 48 leads em andamento mostrava 66 ativos e
   2 qualificados.
2. **"Leads quentes" inventado:** os 5 primeiros leads das primeiras colunas, com pontuação fixa.
3. **"Conversão" enganosa:** percentagem entre colunas, que não mede conversão.
4. **Funil invisível:** usava `var(--o-*)`, só definido dentro de `.orion-shell`.
5. **Repetição e jargão:** o mesmo total em 3 blocos; "F1/F2/F3/Ag" e "Camada 1/2/3".
6. **Peso morto:** "Taxa de resposta — em breve" e um calendário desativado.
7. **"✓ Ativo" fixo:** aparecia com o WhatsApp desconectado ou o bot pausado.
8. **Nada se abria:** leads e compromissos não eram clicáveis.
9. **Erros escondidos:** `catch(() => {})`, sem estado de carregamento nem de erro dos leads.
10. **Alerta que não se resolve:** opt-out, LGPD e reativação não são lidos por nenhum backend.
11. **Formulário reiniciado:** "Nova Reunião" recebia `new Date()` a cada render e apagava o texto escrito.

---

## Abordagem

```
Título, data                         Novo compromisso, tema
Agente: estado + 4 números
Precisa da sua atenção   | Agenda de hoje
Leads por etapa          | Configuração do agente
```

Regras dos dados e razões: [`docs/architecture/dashboard.md`](../architecture/dashboard.md).

Decisões aprovadas no plano:

- **Saem:** Leads quentes, Conversão, Taxa de resposta, calendário e "Voltar ao Kanban".
- **O alerta vermelho sai do topo;** LGPD e reativação ficam como pendentes. `/ai-profile` não muda.
- **"Marcar como visto" também tira o aviso do cartão no Kanban:** é a mesma notificação.

Ajustes ao plano feitos durante a execução:

- Duas colunas a partir de `xl`, não `lg`: com o menu aberto a agenda ficava estreita.
- A pausa geral vem de `/bot-pause/status` e não do `botGlobalPaused` do contexto, que vale `false` também
  quando o pedido falha.
- O limite do plano entra no estado do agente: sem isso a página dizia "ligadas" por baixo do aviso de
  limite atingido.

---

## Plano de Implementação

### Fase 1 — Números certos e nova estrutura

**Objetivo:** a página responde às 4 perguntas com dados verdadeiros.

| Arquivo (`frontend-crm/src/`) | O que muda |
|---|---|
| `lib/dashboardMetrics.ts` (novo) | Contagens, avisos por lead, agenda, estado e configuração |
| `lib/notificationLabels.ts` (novo) | Textos dos avisos, antes em `LeadCard.tsx` |
| `hooks/useAgentStatus.ts` (novo) | Estado do WhatsApp e das respostas automáticas |
| `hooks/useNotifications.ts` | Expõe carregamento, erro e recarregar |
| `components/dashboard/` (novo) | `DashboardSection`, `AgentOverview`, `AttentionList`, `TodayAgenda`, `LeadsByStage`, `AgentSetup` |
| `pages/Dashboard.tsx` | Composição, React Query, relógio por minuto |
| `components/LeadCard.tsx` | Importa os textos dos avisos |
| `components/Dashboard.tsx`, `agente/FunilAgente.tsx`, `agente/LeadsQuentes.tsx`, tipos em `types/agente.ts` | Removidos |

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `ef7cf5f2` | Contagens, blocos novos e docs |

### Relatório da Fase 1 — o que mudou na prática

**Antes:** página longa, com números errados, siglas e blocos repetidos.
**Agora:** metade da altura. Vê-se se o agente está ligado, quem tem aviso por ver, os compromissos de
hoje e quantos leads há em cada etapa, com os mesmos números do CRM.
**Para validar:** Cenários P1 a P10 e C1.

### Fase 2 — Abrir e resolver sem sair da página

**Objetivo:** cada linha leva à ação.

| Arquivo (`frontend-crm/src/`) | O que muda |
|---|---|
| `pages/Dashboard.tsx` | `LeadCardDialog` a partir de avisos e agenda; foco volta ao botão de origem |
| `components/dashboard/AttentionList.tsx` | "Abrir lead", "Ver follow-up" e "Visto" |
| `components/dashboard/TodayAgenda.tsx` | O nome do lead abre o cartão |
| `hooks/useNotifications.ts` | `markManyRead` |

### Commits Fase 2

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `7fbcc54d` | Abrir lead, Ver follow-up e Visto |

### Relatório da Fase 2 — o que mudou na prática

**Antes:** era preciso ir ao Kanban procurar o lead, e os avisos nunca saíam da lista.
**Agora:** abre-se o lead ou o follow-up a partir do aviso ou da agenda, e "Visto" tira o aviso daqui e do
cartão no Kanban.
**Para validar:** Cenários P11 a P15 e C2.

---

## Checks de Validação

Validados em 01/12/2026, Chrome automatizado com API simulada.

### Cenário P1 — Contagens
- [x] Leads em todas as etapas: cada número igual ao do Kanban; monitorados e arquivados de fora

### Cenário P2 — Estado do agente
- [x] 10 combinações: conectado, desconectado, nunca conectado, falha, bot pausado, limite do plano

### Cenário P3 — Avisos
- [x] 4 tipos, tipo desconhecido, sem lead, lead excluído, mais de 5, vazio, erro e recuperação

### Cenário P4 — Agenda
- [x] Vazia, erro, cancelado, Playground, agora, próximo, resultado, dia cheio e dois fusos

### Cenário P5 — Configuração
- [x] SDR e não SDR, completa, campos desligados, conta nova, erro

### Cenário P6 — Carregamento e erro dos leads
- [x] Sem números falsos enquanto carrega; aviso com recuperação quando falha

### Cenário P7 — Layout
- [x] 1920, 1280, 1024, 768, 375 e 320 px, dois temas, nomes e URL longos: sem transbordo

### Cenário P8 — Teclado
- [x] Ordem, foco visível e títulos h1/h2

### Cenário P9 — Agente Espião e formulário
- [x] Os 4 estados do Espião; texto do formulário mantém-se após 66 s

### Cenário P10 — Kanban
- [x] Avisos dos cartões com os mesmos textos

### Cenário P11 — Abrir
- [x] Lead certo, Central de Follow-ups, sem botão quando não há lead, foco devolvido ao fechar

### Cenário P12 — Visto
- [x] Só os avisos da linha, aviso sai do Kanban, falha mantém a linha e avisa, foco fica no bloco

### Cenário P13 — Agenda
- [x] Nome abre o lead certo; evento do Google sem lead não é botão

### Cenário P14 — Lead aberto
- [x] Continua aberto após o polling; excluir atualiza a contagem

### Cenário P15 — Layout com ações
- [x] 1440, 1280, 768, 375 e 320 px, dois temas

### Cenário C1 — Conta real
- [ ] Números iguais aos do CRM e estado do WhatsApp correto numa conta com leads reais

### Cenário C2 — Visto na conta real
- [ ] Marcar um aviso como visto: sai do Dashboard e do cartão no Kanban, e não volta ao recarregar

---

## Ajustes Possíveis Pós-Implementação

- **Opt-out, LGPD e reativação não têm efeito no backend**, e `docs/ai-profile-fields.md` diz que o opt-out é
  verificado no guardrail. Decidir se se implementa ou se sai da página Identidade do Agente.
- Taxa de resposta e conversão reais (exigem guardar o histórico de etapas no backend).
- O aviso "WhatsApp desconectado" do topo lê-se mal no tema claro (`WhatsappDisconnectBanner.tsx`).
- Ao fechar o cartão do lead no Kanban, o foco do teclado perde-se (aqui ficou corrigido).
- Leads `in-progress` da Prospecção não aparecem no Kanban nem aqui.
- Abrir o CRM já na coluna da etapa clicada.
