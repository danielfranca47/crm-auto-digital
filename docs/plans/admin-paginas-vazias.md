# Painel admin — as três páginas que só têm título

> Contexto: achado na correcção da lista de páginas do `frontend-admin` (12/12/2026, commit
> `520b7955`). `AdminGrowth.tsx`, `AdminFinancial.tsx` e `AdminSettings.tsx` são ficheiros de
> 8 linhas: um `<h1>` e uma frase "em breve". A entrada existe na sidebar
> (`src/components/AdminLayout.tsx`) e a rota existe (`src/App.tsx`), o conteúdo não.
> Nenhuma delas estava em `docs/plans/` nem em `docs/discovery/`.
>
> **As prioridades abaixo são proposta minha, não decisão tua** — confirmar na próxima análise
> de sprint. O painel é só teu (não é ecrã de cliente), por isso uma página vazia não engana
> ninguém de fora: o custo real é supor-se que a funcionalidade existe.

---

## M1 — Decidir entre esconder as entradas ou construir as páginas

**Prioridade: BAIXA**

Enquanto as três ficarem na sidebar, qualquer sessão que abra o painel (tua ou do Claude)
assume que há ali churn, MRR e feature flags. Duas saídas, por ordem de esforço:

1. Tirar as três linhas de `NAV_ITEMS` em `AdminLayout.tsx` e deixar as rotas a existir (quem
   souber o caminho ainda chega lá) — 5 minutos, e o painel passa a mostrar só o que faz algo.
2. Construir, pela ordem dos M2–M4 abaixo.

Se escolheres esconder, actualizar `CLAUDE.md` e `docs/architecture/_mapa-sistema.md`, onde as
três estão marcadas como placeholders.

---

## M2 — Financeiro: MRR/ARR, inadimplência e consumo excedente

**Prioridade: MÉDIA** (é a que tem mais dados já prontos e mais valor para ti)

**O que a página promete:** "MRR/ARR, inadimplência e consumo excedente — em breve."

**O que já existe:**
- `Subscription.origin_offer` guarda de que oferta veio a assinatura (`backend-core/app/models/subscription.py`), e `status`, `current_period_start/end` e `trial_ends_at`.
- Os preços estão em `backend-crm/routes/checkout.py::_offers()` como `value_cents`: `start` 9700, `growth` 29700, `growth_founder_renewal` 19700, `growth_fundador` 14700.
- `UsageCounter` (`user_id`, `metric`, `period_start/end`, `value`) e `PlanLimits` (todos os `max_*`) — o excedente é a comparação directa entre os dois.
- `GET /admin/stats` já devolve assinaturas activas por plano.

**O que falta, e os dois problemas a resolver primeiro:**
1. **O preço não vive onde vivem as assinaturas.** As subscriptions estão no `backend-core`, os preços no `backend-crm`, e `Plan` não tem coluna de preço (só `code`, `name`, `billing_period`). Somar MRR obriga a escolher: dar uma coluna de preço ao `Plan`/`PlanLimits` no core, ou o core passar a pedir a tabela de ofertas ao crm. A primeira é mais simples e não cria dependência entre serviços; mexe na estrutura da base de dados, por isso sobe sempre ao utilizador (`scripts/fila/categorias_que_sobem.py`).
2. **`origin_offer` pode estar vazio em assinaturas antigas** — só é gravado se o webhook o enviar (`backend-core/app/api/subscriptions.py`, linha ~331). Nessas, sabe-se o plano mas não o preço pago. Decidir o fallback: preço de tabela do plano, ou excluir da soma e mostrar quantas ficaram de fora.

**Inadimplência precisa de um dado que não existe.** O webhook da Efí trata `canceled` e
`expired` da mesma forma — passa o `status` a `cancelled` de imediato (`billing-efi.md`). Não há
tabela de pagamentos nem registo de tentativa falhada, por isso hoje não se distingue "falhou o
pagamento e ainda pode voltar" de "cancelou". Para ter inadimplência a sério, guardar os eventos
da Efí (data, tipo, cobrança) numa tabela própria — ver também
[`confiabilidade-integracoes-externas-melhorias-futuras.md`](confiabilidade-integracoes-externas-melhorias-futuras.md),
que já pede auditoria de reentrega de webhooks.

**Caminho mais curto para valor:** fase 1 só com MRR/ARR e consumo excedente (dados já
existentes + coluna de preço); inadimplência numa fase 2, depois da tabela de eventos.

---

## M3 — Crescimento: churn, funil de conversão e feature adoption

**Prioridade: BAIXA** — bloqueado por falta de dados históricos, não por falta de ecrã

**O que a página promete:** "Churn, funil de conversão e feature adoption — em breve."

**O problema de fundo:** o estado da assinatura é sobrescrito, não versionado
(`.update({"status": "cancelled"})` em `backend-core/app/api/subscriptions.py`). Sabe-se o estado
de agora, o `created_at` e o fim do período — não quando cada assinatura mudou de estado. Churn
mensal exige esse histórico. Pré-requisito: tabela de eventos de assinatura (`subscription_id`,
`de`, `para`, `quando`, `origem`) escrita no mesmo sítio onde o estado muda hoje. É a mesma
tabela que o M2 precisa para a inadimplência — fazer as duas de uma vez.

**Funil de conversão:** não há registo nenhum de visita, checkout aberto ou abandono. O único
sinal de funil que existe é o `origin_offer`, que diz de que campanha veio quem já pagou. Um
funil real implica instrumentar a landing e o checkout — decisão de produto antes de código.

**Feature adoption:** é a parte viável sem dados novos. `UsageCounter.metric` já diz quem usou o
quê e quanto, por período. Dá "X% das contas activas usaram follow-up este mês" sem escrever
nada de novo no banco.

**Sugestão:** se um dia se mexer nisto, começar por feature adoption (dados prontos), deixar
churn para depois da tabela de eventos, e tratar o funil como discovery, não como implementação.

---

## M4 — Configurações: feature flags, rate limits e audit log

**Prioridade: BAIXA**

**O que a página promete:** "Feature flags, rate limits e audit log — em breve."

**Estado verificado em 12/12/2026:** nenhuma das três existe no projecto. Procurar por
`feature_flag` ou `audit_log` no `backend-core`, `backend-crm` e `backend-executors` não devolve
nada (só resultados dentro da biblioteca da OpenAI, no `.venv`).

O que existe e se parece com isso:
- **Flags por utilizador:** `enabled_extensions` no AI Profile (já editável em `/usuarios`) e os
  booleanos de `PlanLimits` — `ia_memory_advanced`, `follow_up_enabled`,
  `require_agent_local_activation_fee`. São flags por plano, não globais.
- **Rate limits:** são os `max_*` de `PlanLimits`, já visíveis em `/planos` — **mas só leitura**
  (`api.adminListPlans`). Editá-los no painel é a melhoria mais pequena e concreta desta página,
  e talvez não precise de página nova: é um botão de editar em `/planos`.
- **Audit log:** não existe. Implica decidir o que se registra (quem mudou plano, quem reembolsou,
  quem apagou instância, quem mexeu em flags) e onde. Ligar com
  [`seguranca-melhorias-futuras.md`](seguranca-melhorias-futuras.md) antes de desenhar — é lá que
  estão os achados da auditoria de segurança ainda em aberto.

**Sugestão:** matar esta página e distribuir o que ela promete: editar limites entra em `/planos`,
flags globais só quando houver a primeira flag global real, audit log entra pela porta da
segurança.
