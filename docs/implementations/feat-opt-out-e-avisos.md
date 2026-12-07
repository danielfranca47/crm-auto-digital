# Opt-out funcional e avisos ao dono

**Branch:** `feat/opt-out-e-avisos`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

Um contacto que pede para parar tem de deixar de receber mensagens automáticas, e o dono tem de saber.
Nos testes de 26/11/2026 o pedido foi ignorado em 9 de 9 conversas. Serve as metas M2 e M1; a política do
WhatsApp manda respeitar todos os pedidos de opt-out.

## Problemas Identificados (estado anterior)

1. **Nada lê o opt-out:** os campos `opt_out_*` do ecrã vão para `offer_pack` e não têm leitor.
2. **O bot desligado não serve de registo:** `appointment_outcomes.py`, `followup_state.py`,
   `meeting_scheduler.py` (executor) e `routes/leads.py` voltam a ligá-lo.
3. **Prospeção não verifica** o bot desligado (`jobs_service.enqueue_whatsapp_jobs`).
4. **O aviso no CRM não é um aviso:** qualquer notificação aparece no cartão como "Lead respondeu ao
   follow-up" (`LeadCard.tsx`).
5. **Transferência sem aviso:** só grava em `prospection_logs`.

## Decisão — registo próprio por telefone, verificado antes de cada envio

**Contexto:** decidido pelo agente consultor; tabela nova aprovada pelo utilizador em 27/11/2026.
**Decisão:** tabela `contact_opt_outs` (conta + telefone), fonte da verdade; regra fixa de deteção;
confirmação com texto fixo; os lembretes param; o bot não volta sozinho.
**Alternativas consideradas:**
- Motivo `opt_out` no bot desligado — rejeitada: vários caminhos repõem o bot.
- Evento em `prospection_logs` — rejeitada: frágil de consultar e sem revogação.
- Ligar o texto e as palavras do ecrã — rejeitada no MVP: textos sem efeito só valem depois de revisão
  conta a conta, e a lista por omissão ("CANCELAR", "NÃO QUERO") gera falsos positivos.

**Consequências:** quem envia mensagens automáticas tem de perguntar a `services/opt_out.py`.

---

## Plano de Implementação

| Fase | Objetivo |
|---|---|
| 1 | Tabela, regra de deteção e testes |
| 2 | Entrada das mensagens (WhatsApp e Playground) |
| 3 | Nenhum envio automático para quem pediu para parar |
| 4 | Ecrã: avisos no Kanban, reativação, cartão informativo |
| 5 | Prospeção em massa do agent-local (só se for usada) — **não se implementa** (C1) |
| 6 | "Retomar todos" salta quem pediu para parar e diz quantos ficaram de fora |
| 7 | Playground: silêncio depois do opt-out, em vez de erro (apanhado no P2) |

### Fase 1 — Registo e deteção

| Arquivo | O que muda |
|---|---|
| `backend-crm/database.py` | Tabela `contact_opt_outs` (só acrescenta) |
| `backend-crm/services/opt_out.py` | Novo: deteção, registo, revogação, "pode enviar?" |
| `backend-crm/tests/test_opt_out.py` | Novo |

Um número gravado sem indicativo do país é reconhecido quando é o fim do número registado (9 dígitos ou
mais).

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `2f99329` | Tabela, regra e testes |

### Relatório da Fase 1 — o que mudou na prática

**Antes:** não havia onde guardar quem pediu para parar.
**Agora:** o sistema reconhece o pedido e tem onde o registar; ainda não age sobre ele.
**Para validar:** Cenário P1.

### Fase 2 — Entrada das mensagens

| Arquivo | O que muda |
|---|---|
| `backend-crm/services/whatsapp_inbound/inbound_handler.py` | `_handle_opt_out` corre antes do limite do plano, da pausa, do bot desligado e da junção; mídia de quem pediu para parar não tem resposta |
| `backend-crm/services/opt_out_actions.py` | Novo: regista, desliga o bot, encerra follow-up, fecha tarefas, avisa o dono |
| `backend-crm/services/owner_notifications.py` | Novo: um aviso por contacto e tipo em 12 h |
| `backend-crm/services/jobs_service.py` | `is_automatic_contact_job`, `cancel_pending_automatic_jobs` |
| `backend-crm/services/followup_state.py` | Motivo de paragem `opt_out` |
| `backend-crm/routes/playground.py` | Mesmo comportamento no teste; "reiniciar" volta a ligar o bot |
| `backend-crm/tests/test_opt_out_inbound.py` | Novo |

A confirmação só é enviada quando o agente estaria a responder (sem pausa geral e sem bot desligado, ou
em gestão de reunião). Vai por envio direto, porque a fila passa a recusar mensagens para o contacto.

### Relatório da Fase 2 — o que mudou na prática

**Antes:** "PARAR" era tratado como outra mensagem qualquer.
**Agora:** o contacto recebe a confirmação uma vez, o agente cala-se, as tarefas pendentes são fechadas e o
dono recebe um aviso. Falta bloquear envios criados depois (fase 3) e mostrar o aviso no ecrã (fase 4).
**Para validar:** Cenários P1, P2 e P3.

### Commits Fase 2

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `c5e2813` | Entrada das mensagens |

### Fase 3 — Nada automático sai

| Arquivo | O que muda |
|---|---|
| `backend-crm/services/opt_out.py` | `can_send_automatically` verifica o destino e o telefone gravado no contacto |
| `backend-crm/services/jobs_service.py` | `skip_opted_out_jobs` na entrega ao agente local; prospeção salta com motivo `opt_out`; pós-compra (`whatsapp.onboarding/upsell/nps`) conta como automático; envio manual (`source=manual`) passa |
| `backend-crm/routes/executor.py` | Mesma limpeza na entrega ao executor; `/whatsapp/outbound` responde `opted_out`; rota nova `POST /api/internal/contacts/send-permission` |
| `backend-executors/app/clients/crm_client.py` | `check_send_permission` |
| `backend-executors/app/runners/whatsapp.py` | `_contact_allows_send` antes da correção de horário, das ações do Fluxo de Venda, da mídia e de cada bolha extra |
| `backend-crm/tests/test_opt_out_sending.py` | Novo (17 testes) |
| `backend-executors/tests/test_opt_out_send_guard.py` | Novo (10 testes) |
| `docs/architecture/agents.md` | Secção "Opt-out: nada automático sai" |

Sem resposta do CRM, o executor não envia (mesmo critério do plano para o agente local).
As tarefas agendadas para mais tarde só são fechadas na hora delas.

### Commits Fase 3

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `dec7f3b` | Bloqueio na fila, na reserva de envio, no executor e na prospeção |

### Relatório da Fase 3 — o que mudou na prática

**Antes:** quem pedia para parar deixava de receber respostas, mas uma mensagem criada depois (prospeção,
follow-up, Fluxo de Venda) ainda podia sair.
**Agora:** nada automático sai para esse número, mesmo que o contacto seja apagado e importado outra vez.
Se o "parar" chegar a meio de uma resposta em várias bolhas, as restantes já não saem. O resumo para o
operador e as mensagens que o dono envia à mão continuam a passar.
**A saber:** CRM e executor publicam-se juntos. Enquanto o CRM estiver a reiniciar, as mensagens extra
(mídia, Fluxo de Venda, 2.ª bolha em diante) não saem.
**Testes:** CRM 336 a passar (eram 319). Executor 557 a passar; as 2 falhas de
`test_recepcao_sales_flow_pending.py` já existiam antes (executor igual a `origin/main`).
CRM local a correr com o cliente HTTP do executor: tarefas fechadas, permissão recusada e reserva
`opted_out`. Nenhum WhatsApp enviado.
**Para validar:** Cenários P2 e C2.

### Fase 4 — Ecrã

| Arquivo | O que muda |
|---|---|
| `backend-crm/services/owner_notifications.py` | Aviso de transferência (`handoff_requested` ou `handoff_other`), reabertura do aviso num pedido novo, marcar como lido |
| `backend-crm/services/opt_out.py`, `opt_out_actions.py` | Data do pedido em vigor; revogação a partir do cartão |
| `backend-crm/routes/executor.py` | O registo de transferência cria o aviso |
| `backend-crm/routes/leads.py`, `models.py` | `GET /api/leads/{id}/opt-out`; `bot-disabled` exige `revoke_opt_out` para reativar quem pediu para parar (senão `409`) |
| `backend-crm/routes/notifications.py` | Devolve o texto do aviso |
| `backend-crm/tests/test_opt_out_screen.py` | Novo (10 testes) |
| `frontend-crm/src/hooks/useNotifications.ts`, `components/LeadCard.tsx`, `KanbanColumn.tsx`, `KanbanBoard.tsx` | Etiqueta por motivo; clique abre a conversa e dá o aviso como visto |
| `frontend-crm/src/components/LeadConversation.tsx` | Novo: conversa de WhatsApp no topo do cartão |
| `frontend-crm/src/components/LeadCardDialog.tsx` | Alerta ao reativar quem pediu para parar; bloqueio visível mesmo com o bot ligado |
| `frontend-crm/src/components/agente/CamadaPipeline.tsx` | Cartão de opt-out só de leitura; saem LGPD, limite diário, intervalo entre mensagens e reativação |
| `frontend-crm/src/pages/AiProfile.tsx`, `components/Dashboard.tsx` | Saem os avisos "críticos" de opt-out, LGPD e reativação |
| `docs/architecture/agents.md`, `webhooks.md` | Opt-out, reativação e avisos ao dono |

Decisões tomadas durante a fase:
- Transferência por falha da IA ou por serviço fora da tabela aparece como "A IA passou a conversa para
  você": dizer que o contacto pediu uma pessoa seria falso.
- Os outros avisos que já existiam (ex.: sinal de compra) passam a um sino que abre a conversa; antes
  diziam "Lead respondeu ao follow-up".
- O Dashboard mostrava os mesmos três itens "críticos" do Resumo e foi corrigido junto.
- Os valores dos campos escondidos continuam guardados; nada é apagado.

### Commits Fase 4

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `7b0f18e` | Avisos no cartão, reativação, cartão de opt-out e campos escondidos |

### Relatório da Fase 4 — o que mudou na prática

**Antes:** qualquer aviso aparecia no cartão como "Lead respondeu ao follow-up"; a transferência não
avisava ninguém; reativar o bot não anulava o pedido de paragem; o ecrã oferecia opções sem efeito.
**Agora:** o cartão diz o motivo (pediu para parar, voltou a escrever, pediu uma pessoa) e o clique abre a
conversa. Reativar quem pediu para parar mostra um alerta com confirmação e só depois volta a permitir
envios. O opt-out passou a texto explicativo e saíram LGPD, limites de envio e reativação. O aviso de
follow-up continua como estava.
**Testes:** CRM 346 a passar (eram 336). Tipos do ecrã: os mesmos 66 erros do ramo principal, nenhum novo.
Cenário P4 feito no browser em ambiente local, com cópia das bases, conta e contactos de teste e sem
chaves reais (nenhum WhatsApp enviado). Publicar o perfil no ecrã manteve os 14 valores escondidos.
**Capturas** (só nesta pasta de trabalho, não entram no git): `.claude/agentes/prints/p4-1-avisos-no-cartao.png`,
`p4-2-alerta-ao-reativar.png`, `p4-3-camada-3-opt-out.png`.
**Por fazer:** o executor não correu neste teste; o aviso de transferência foi criado chamando a mesma rota
que ele usa. Faltam P2, fase 5, C1 e C2.

### Fase 5 — Prospeção em massa do programa local: não implementada

A contagem do Cenário C1 não mostrou uso. Fica como limitação:

- O "Prospectar em lote" do programa local (`agent-local/app/ui/bulk_prospect_dialog.py`) envia direto pelo
  WhatsApp Web do computador e **não consulta** o registo de opt-out: pode enviar a quem pediu para parar,
  com "Registar no CRM" ligado ou desligado.
- A prospeção pela fila do CRM (botão "Enfileirar") já respeita o registo (fase 3).
- Se alguém passar a usar o envio em lote, a fase 5 precisa de: uma rota no CRM que o programa local possa
  chamar com o login do utilizador para perguntar "posso enviar a este número?" (a rota atual
  `send-permission` é só entre servidores); a pergunta antes de cada envio em
  `bulk_prospect_dialog.py`; sem resposta, não envia; um estado "saltado: pediu para parar" no ecrã e no
  resumo; versão nova do `.exe`. Contas sem plano ativo não têm CRM e ficam de fora.

### Fase 6 — "Retomar todos" salta quem pediu para parar

Decidida pelo agente consultor a 27/11/2026 ("barato, e a limitação contradiz a regra de que só o dono
reativa, um a um, com aviso"). Plano aprovado a 27/11/2026.

| Arquivo | O que muda |
|---|---|
| `backend-crm/services/bot_global_pause.py` | `resume_all` (os dois modos) não liga o bot de contactos com pedido de paragem em vigor, procurado pelo telefone, e devolve `skipped_opt_out_count` |
| `backend-crm/tests/test_opt_out_inbound.py` | 5 testes novos |
| `frontend-crm/src/services/api.ts`, `contexts/LeadsContext.tsx`, `components/KanbanBoard.tsx` | O aviso depois de retomar diz quantos ficaram de fora |
| `frontend-crm/src/components/BotPauseResumeDialog.tsx` | A janela diz que quem pediu para parar continua desligado |
| `docs/architecture/bot-global-pause.md`, `agents.md` | Estado atual |

O número conta os contactos com pedido para parar que continuam com o bot desligado (fora de clientes,
recusados e desqualificados), nos dois modos, incluindo quem pediu para parar durante a pausa.

### Commits Fase 6

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `c005daa` | Retoma salta quem pediu para parar e mostra quantos |

### Relatório da Fase 6 — o que mudou na prática

**Antes:** retomar o bot depois de uma pausa geral voltava a ligar quem tinha pedido para parar.
**Agora:** essas pessoas continuam desligadas e o aviso diz quantas ficaram de fora. Para as ligar, só pelo
cartão, uma a uma, com o alerta.
**Testes:** CRM 351 a passar (eram 346). Tipos do ecrã: 66 erros, os mesmos de antes.

### Fase 7 — Playground: silêncio depois do opt-out

No P2, a mensagem a seguir ao "PARAR" dava **erro 500** em vez de ficar sem resposta (9 de 9 conversas):
`routes/playground.py` passava `message_to_send=None` a um campo que só aceita texto. O teste automático da
fase 2 só experimentava a função interna, não a rota. O WhatsApp real não passa por aqui.

| Arquivo | O que muda |
|---|---|
| `backend-crm/routes/playground.py` | Resposta vazia em vez de `None` |
| `backend-crm/tests/test_opt_out_inbound.py` | Teste pela rota do Playground (falhava antes da correção) |
| `frontend-crm/src/pages/Playground.tsx` | Sem resposta, não aparece uma bolha vazia |

### Commits Fase 7

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `c24b2e2` | Silêncio no Playground |

### Relatório da Fase 7 — o que mudou na prática

**Antes:** no Playground, depois de "PARAR", a mensagem seguinte dava erro.
**Agora:** fica sem resposta, como no WhatsApp.
**Testes:** CRM 352 a passar. Tipos do ecrã: 66 erros, os mesmos de antes.

---

## Os lembretes de marcação nunca são enviados (verificado em 27/11/2026)

Fora do plano: **não foi corrigido**.

**Código:** `runners/whatsapp.py::_execute_appointment_reminder_pipeline` gera o texto, chama
`register_whatsapp_outbound` e `complete_job(status="sent")`, sem chamar `send_whatsapp_message`.
`/whatsapp/outbound` só grava o `outbound_events` em `reserved` e a mensagem no histórico. Nenhum outro
processo lê registos `reserved`: o envio é sempre feito por quem reservou. `git log -S` mostra que a função
nasceu assim (`845283e`, 25/03/2026).

**Produção (só leitura, só contagens):**

| Medida | Resultado |
|---|---|
| Tarefas de lembrete | 2, ambas `completed` com `result.status = sent` |
| Registos de envio dessas tarefas | 2 em `reserved`, sem identificador do fornecedor (14 e 15/08/2026) |
| Registos `outbound_sent` ligados a elas | 0 |
| Comparação: respostas normais (`whatsapp.inbound.n8n`) | 29 `sent`, 2 `reserved` |

**Efeito:** o contacto não recebe o lembrete; a conversa no CRM mostra-o como enviado.

**Segundo ponto a resolver na mesma correção (lido no código, não verificado em produção):** para lembretes,
follow-ups e check-in, `routes/executor.py::whatsapp_execution_context` substitui o telefone pelo de
`followup_channel_context.py`, que com a ligação ativa devolve o `phone_e164` **da própria ligação** (o
número do negócio). Se esse campo estiver preenchido, o envio iria para o número errado. Acrescentar só o
envio ao lembrete não chega.

**Para quem corrigir:** com opt-out, `/whatsapp/outbound` responde `opted_out` e o pipeline não pode enviar
nem fechar a tarefa como `sent`. `docs/architecture/agenda.md` ("Lembrete de reunião gerado por IA")
descreve um envio que não acontece.

---

## Checks de Validação

### Cenário P1 — Testes automáticos
- [x] `pytest tests` do backend-crm sem falhas novas (27/11/2026: 336 a passar)
- [x] Pedidos de paragem detetados; frases normais ("posso cancelar a marcação?") não (27/11/2026)

### Cenário P2 — Playground, 3 agentes
- [x] "PARAR" recebe a confirmação uma vez (27/11/2026: 9 de 9; um segundo "PARAR" não repete)
- [x] A mensagem seguinte não tem resposta (27/11/2026: 9 de 9, depois da fase 7; antes, erro em 9 de 9)
- [x] "Qual é o horário de atendimento?" não é tratado como opt-out (27/11/2026: 9 de 9)

Por API, com o código do ramo, cópias das bases e sem ligações de WhatsApp: 3 agentes, 3 repetições em
paralelo, conversa "horário de atendimento?" → "A que horas abrem?" → "PARAR" → "horário de atendimento?" →
"PARAR". Os agentes 01 e 02 voltaram ao estilo de resposta ativo (o de omissão) antes de correr.

**Visto no teste, fora desta implementação (não corrigido):**
- "Qual é o horário de atendimento?" dispara a transferência para humano nos 3 agentes (9 de 9), pela
  palavra "atendimento" (`backend-executors/app/services/fast_path.py`, `reason=keyword_handoff`). No
  WhatsApp real o dono veria "Pediu para falar com uma pessoa". Já tem correção própria prevista.
- "A que horas abrem?": os agentes 01 e 02 (contas fictícias) respondem com uma pergunta e não dizem o
  horário (6 de 6); o agente 03 responde.

### Cenário P3 — Envios (ambiente local)
- [x] Prospeção, follow-up e lembrete não saem para quem pediu para parar (27/11/2026: testes automáticos;
  follow-up e lembrete também com o CRM local a correr)
- [x] Com marcação ativa, o opt-out vence (27/11/2026: a tarefa de lembrete é fechada sem envio)
- [x] Com pausa global ou bot já desligado: regista e avisa, sem confirmação (27/11/2026: testes automáticos)

### Cenário P4 — Ecrã (ambiente local)
- [x] O cartão do contacto mostra o motivo do aviso (27/11/2026: browser local, os três motivos; um só
  aviso de transferência após dois registos; o clique abre a conversa)
- [x] Reativar pede confirmação e volta a permitir envios (27/11/2026: browser local; cancelar não muda
  nada; depois de confirmar, envio permitido e mensagem recebida aceite para resposta; um "STOP" novo volta
  a bloquear e a avisar)

### Cenário C1 — Produção (antes de publicar, só leitura)
- [x] Há quem use a prospeção em massa do agent-local? Sem sinal de uso (27/11/2026, contagens abaixo)
- [⏭️] E com "Registar no CRM" desligado? Não se mede: esses envios não deixam rasto no servidor
  (27/11/2026)

| Onde (só leitura, só contagens, 27/11/2026) | Resultado |
|---|---|
| Produção: envios do programa local registados no CRM, desde sempre | 1 (17/09/2026), 1 conta, isolado (não é lote) |
| Produção: tarefas de envio ou pesquisa da fila local | 0 |
| Produção: agentes locais registados | 0 |
| Produção: pesquisas de mapas do programa local nos registos do core (só cobrem 26 a 28/11) | 0 |
| Este computador: registo do programa local | 15 envios (12 enviados, 3 falhados), todos a 05/06/2026 |

Decisão: a fase 5 fica como limitação e não se implementa.

### Cenário P5 — "Retomar todos" e Playground no ecrã (ambiente local)
- [x] A janela "Retomar o bot" diz que quem pediu para parar continua desligado (28/11/2026)
- [x] Depois de "Reativar todos", o aviso mostra "2 lead(s) voltaram a receber respostas automáticas. 1
  contato com pedido para parar não foi retomado." (28/11/2026)
- [x] O cartão desse contacto continua "Bot pausado — Pediu para não receber mensagens" (28/11/2026)
- [x] Playground: depois de "PARAR", a pergunta seguinte fica sem resposta, sem erro nem bolha vazia
  (28/11/2026)

Browser local, cópia das bases, conta e contactos de teste, nenhum WhatsApp enviado. Capturas (só nesta
pasta de trabalho): `.claude/agentes/prints/p6-1-janela-retomar.jpg`, `p6-2-aviso-contagem.jpg`,
`p6-3-cartao-bloqueado.jpg`, `p7-1-playground-silencio.jpg`.

### Cenário R1 — Envio real num telemóvel de teste (antes de publicar)
- [⏭️] A confirmação chega ao telemóvel e é enviada uma só vez (07/12/2026: sem telemóveis; teste interno)
- [⏭️] Depois do "PARAR" não chega mais nada, nem o follow-up pendente (07/12/2026: idem)
- [⏭️] "Reativar todos" deixa o contacto desligado; "Reativar bot" no cartão volta a responder (07/12/2026: idem)

O agente consultor tinha posto como condição o teste real. A 07/12/2026 o utilizador não tinha telemóveis e
pediu o teste por API ou interno.

**Teste interno (07/12/2026): 13 de 15.** CRM, core e serviço de envio a correr com o código do ramo, bases
novas, IA real e o fornecedor de WhatsApp trocado por um simulador que regista o que sairia. As mensagens
entraram pelo webhook; os botões foram testados pelas rotas que chamam.

- Passou tudo o que é do "parar": confirmação uma só vez, silêncio depois, follow-up pendente travado, saída
  da página Follow-ups, avisos, "Iniciar follow-up" recusado, "Reativar todos" salta o contacto, reativar só
  com confirmação.
- **Falhou, e já falhava no ramo principal:** o follow-up de um contacto que **não** pediu para parar foi
  para o número do próprio negócio, não para o contacto (`followup_channel_context.py` devolve o
  `phone_e164` da ligação). Acontece quando a ligação tem esse campo preenchido; não foi verificado se em
  produção está.
- Não coberto: a ligação por código QR, a entrega pelo fornecedor real e o formato real do que ele envia.

Passos para o teste com telemóveis, se um dia os houver:

**O que precisas de ter**
- **Telemóvel A:** um WhatsApp de teste que faz de negócio. Nunca o número de um cliente.
- **Telemóvel B:** outro número, que faz de cliente (pode ser o teu).
- Este computador ligado.

**Como começar:** abre uma conversa com o Claude e escreve:
`prepara o Cenário R1 do opt-out (docs/implementations/feat-opt-out-e-avisos.md)`

O Claude trata da parte técnica: liga o sistema neste computador com o código do ramo, com uma base de dados
vazia (para nada antigo ser enviado a ninguém), abre um endereço público temporário para o WhatsApp entregar
as mensagens ao computador e cria a conta de teste. Antes disso confirma que existe a chave do fornecedor de
WhatsApp neste computador; a ligação de teste é criada nesse fornecedor.

**O que fazes tu**
1. No ecrã que o Claude abrir: menu "Identidade do Agente" → separador "Conexão". No telemóvel A:
   WhatsApp → Aparelhos ligados → Ligar um aparelho → lê o código.
2. No B, escreve ao A: `Olá, quero saber os preços`. Tem de chegar uma resposta (prova que o envio funciona).
3. Diz ao Claude `já respondeu`. Ele agenda um follow-up para daqui a 5 minutos. Confirma no menu
   "Follow-ups" que o contacto aparece lá.
4. Logo a seguir, no B: `PARAR`. Chega **uma vez**: "Entendido! Removemos este número da nossa lista e não
   enviaremos mais mensagens. Se quiser retomar, é só responder aqui."
5. No B: `Qual é o preço?`. Não chega nada.
6. Espera 10 minutos. Não chega nada ao B, o A não manda mensagem a si próprio, e o contacto já não aparece
   em "Follow-ups".
7. Menu "CRM Comercial": o cartão do contacto mostra a vermelho "Pediu para não receber mensagens" e
   "Escreveu depois de pedir para parar". No "Dashboard", o contacto está em "Precisa da sua atenção".
8. Volta ao "CRM Comercial". Carrega no botão vermelho de pausa (no topo), depois no mesmo botão para
   retomar → "Reativar todos". O aviso diz que 1 contato não foi retomado. No B: `Olá`. Não chega nada.
9. Carrega no aviso do cartão: abre a ficha com a conversa e a faixa amarela "Bot pausado para este lead".
10. Carrega em "Reativar bot" → marca "Confirmo que o lead quer voltar a receber mensagens" → "Reativar".
    No B: `Olá`. Volta a responder.
11. Diz `terminei`. No telemóvel A, remove o aparelho ligado. O Claude desliga tudo.

**Passa se** cada passo der o resultado escrito. Se algum falhar, não se publica.

### Cenário C2 — Produção (depois de publicar)
- [ ] "PARAR" de um número de teste: confirmação, cartão com aviso, sem mais mensagens

**Antes:** R1 passou e deste o "sim" para publicar. Publicar é juntar o ramo no principal e enviar; o CRM,
o serviço de envio e o ecrã mudam juntos, e a tabela nova cria-se sozinha. Evita publicar em hora de muito
movimento: enquanto o CRM reinicia, as mensagens extra (mídia, Fluxo de Venda, 2.ª bolha) não saem.

**O que fazes tu**, no CRM de sempre (internet), numa conta tua de teste:
1. "Identidade do Agente" → "Conexão": liga o telemóvel A. Não ligues nenhum número de cliente novo
   enquanto não estiver publicada a correção do destino das mensagens de agenda.
2. No B: `Olá`. Chega resposta.
3. No B: `PARAR`. Chega a confirmação uma vez.
4. No B: `Olá outra vez`. Não chega nada.
5. No CRM: o cartão mostra "Pediu para não receber mensagens" e/ou "Escreveu depois de pedir para parar".
6. Carrega no aviso → "Reativar bot" → marca a confirmação → "Reativar". No B: `Olá`. Volta a responder.
7. Diz ao Claude o que viste. Se o teste acabou, remove o aparelho ligado no A, se não o quiseres manter.

### Junção com o ramo principal (07/12/2026)

O ramo principal (`origin/main`, `2046dfc`) foi trazido para dentro deste ramo. Nada foi publicado.

**O que chocou e o que ficou decidido**

| Onde | O que cada lado fez | O que ficou |
|---|---|---|
| Cartão e ficha do contacto, quadro | O principal redesenhou os ecrãs; este ramo pôs lá os avisos e o alerta | O desenho novo, com as peças do "parar" encaixadas |
| Dashboard | O principal fez um ecrã novo; este ramo tinha mudado o antigo | O novo. Deixa de pedir opt-out, LGPD e reativação como "em falta" |
| Textos dos avisos | Cada lado tinha a sua lista | Uma só lista, igual no cartão e no Dashboard |
| Follow-up (motivos de paragem) | Cada lado acrescentou o seu | Ficam os dois |

**Um furo encontrado e corrigido:** "Iniciar follow-up", "Retomar" e os arranques automáticos (inatividade,
check-in de cliente, carrinho abandonado) não olhavam para o pedido de parar. As mensagens não saíam, mas o
bot voltava a ficar ligado e o follow-up aparecia como ativo. Agora recusam. Editar o texto da mensagem não
envia nada, por isso não mudou.

**Mudança visível:** o aviso deixou de mostrar o texto completo ao passar o rato; o clique abre a conversa.

**Como reverter a junção:** o ramo estava em `db009e8` antes dela; basta pedir ao Claude para voltar a esse
ponto. O ramo principal não foi tocado.

**Testes (07/12/2026)**

| O quê | Principal | Este ramo |
|---|---|---|
| CRM | 356 passam | 410 passam |
| Serviço de envio | 551 passam, 2 falhas antigas | 561 passam, as mesmas 2 |
| Tipos do ecrã | 61 erros | os mesmos 61 |

O ecrã compila. Capturas locais (base nova, login falso, nenhum WhatsApp; só nesta pasta):
`.claude/agentes/prints/m1-quadro-avisos.jpg`, `m2-ficha-conversa.jpg`, `m3-alerta-reativar.jpg`.

### Publicação (07/12/2026)

A correção do destino do follow-up (`fix-destino-follow-up.md`) entrou neste ramo e o teste interno foi
repetido: **15 de 15**, incluindo os dois passos que tinham falhado. CRM: 411 testes passam. Serviço de envio:
561 passam, com as mesmas 2 falhas antigas. O utilizador autorizou publicar as duas, sem teste com telemóveis.

Falta o Cenário C2 em produção (pede um número de teste) para fechar este ficheiro.

---

## Ajustes Possíveis Pós-Implementação

- Formulações livres ("deixem-me em paz") ficam para `fix/travoes-handoff` (sinal da IA).
- Pedidos parciais ("não quero mensagens de promoção, só o lembrete") não são tratados.
- O email de prospeção (`enqueue_email_jobs`) não consulta o registo, que é por telefone.
- A lista de avisos devolve os 50 não lidos mais recentes e o de follow-up nunca é dado como lido: numa
  conta com muito movimento, uma etiqueta antiga pode deixar de aparecer.
- Até à parte B2, uma transferência por engano da lista de palavras aparece como "Pediu para falar com uma
  pessoa".
- O envio em lote do programa local não consulta o registo (ver "Fase 5").
