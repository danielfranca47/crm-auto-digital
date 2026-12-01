# Dashboard do CRM (`/dashboard`)

Página inicial de acompanhamento do `frontend-crm`. Responde, por esta ordem: o agente está a
funcionar, quem precisa de resposta, o que há hoje e onde estão os leads.

`src/pages/Dashboard.tsx` reúne os dados; os blocos ficam em `src/components/dashboard/` e as regras de
cálculo, em funções puras, em `src/lib/dashboardMetrics.ts`.

---

## Contagens

Saem das colunas do `LeadsContext`, as mesmas do Kanban, para os números baterem nos dois ecrãs.

| Número | Conta | Deixa de fora |
|---|---|---|
| Leads em andamento | À Prospectar até Fechamento | Monitorado, Lista de Clientes, arquivados, `in-progress` |
| Novos nos últimos 7 dias | `createdAt`, incluindo clientes e arquivados | Monitorado, `in-progress` |
| Clientes | Lista de Clientes | — |
| Compromissos hoje | Dia no fuso do negócio | Cancelados, leads do Playground |

"Leads por etapa" é a fotografia de agora. **Não há taxa de conversão:** as colunas não guardam por
onde cada lead passou, e uma percentagem entre colunas seria lida como conversão sem o ser.

As barras usam uma só cor (`primary`) porque os dois roxos das colunas do Kanban são quase iguais.

## Estado do agente

`useAgentStatus` só afirma o que foi confirmado.

| Estado | Fonte |
|---|---|
| WhatsApp conectado | `/whatsapp/status` confirma |
| WhatsApp desconectado | `/whatsapp/connection-alert` |
| WhatsApp ainda não conectado | `/whatsapp/status` responde 404 |
| Conexão não confirmada | Qualquer outro caso: `/whatsapp/status` também devolve `disconnected` quando o provedor falha |
| Limite do plano atingido | `/usage`, `ia_monthly.pct` ≥ 100 |
| Respostas pausadas / ligadas | `/bot-pause/status` (pausa geral, não a de cada lead) |

Com o WhatsApp desconectado ou por conectar, "Respostas automáticas ligadas" não aparece.

## Precisa da sua atenção

Notificações não lidas (`useNotifications`), uma linha por lead com todos os avisos dele. Os textos vêm de
`src/lib/notificationLabels.ts`, partilhado com o cartão do Kanban. Um aviso sem lead
(`payment_unmatched`) tem linha própria.

- **Ação:** vai para o mesmo sítio que no Kanban: `followup_paused_by_reply` abre a Central de Follow-ups e os
  outros abrem o `LeadCardDialog`. Com vários avisos, decide o mais recente.
- **Visto:** marca como lidos todos os avisos da linha, o que também os tira do cartão do Kanban. É o
  único ecrã que marca notificações como lidas.

## Configuração do agente

Mostra o que falta preencher, com os nomes da página Identidade do Agente. "Filtro 1/2/3" só se exige ao
`sdr_scheduler`; os outros agentes precisam de pelo menos um campo de qualificação que não esteja `off`.

Opt-out, LGPD e reativação contam como pendentes, mas **nenhum backend lê esses campos** do
`offer_pack`: preenchê-los não muda o comportamento do agente.

## Layout

Duas colunas a partir de `xl`. Em `lg`, com o menu lateral aberto, sobram 768 px e a agenda ficaria
demasiado estreita.

- **Lead aberto:** é uma cópia feita ao abrir, como no Kanban. Ao fechar, o foco volta ao botão de origem (o
  Radix só o faz com `DialogTrigger`).
- **Formulário de compromisso:** recebe uma data fixada ao abrir, porque uma data nova a cada render reinicia
  o que já foi escrito.
