# Inventário dos envios automáticos

Ciclo 5 · 28/11/2026 · só leitura, nenhum código mudou. Base: `origin/main` (`bad536d`). Opt-out: ramo
`feat/opt-out-e-avisos` (`db009e8`), não publicado.

**Como ler a certeza:** **P** = confirmado em produção · **L** = reproduzido neste computador (sem enviar
WhatsApp) · **C** = só lido no código · **sem dados** = não há registo que o permita medir.

## Em poucas linhas

- **Só um envio funciona de ponta a ponta com prova em produção: a resposta da IA.**
- **Cinco coisas nunca saem:** lembrete, dossiê, check-in de pré-agendamento, mensagens de pós-compra e tudo
  o que vai para a fila do programa local (botão "Enviar agora" do follow-up e prospeção pelo ecrã).
- **G39, a pergunta de partida:** as mensagens e mídias do Fluxo de Venda **não** se perdem por causa da fila
  do programa local. O executor envia-as diretamente; o código do CRM que criaria essas tarefas nunca é
  chamado (L, P). Mas **podem sair em dobro** numa nova tentativa, **perder-se** se o envio falhar, e **não
  ficam na conversa** (G44 a G46).
- **O CRM só guarda a primeira bolha de cada resposta:** 28 de 29 respostas em produção. A IA lê essa
  conversa cortada (G44).
- **Hoje não há envios em produção:** as 4 ligações de WhatsApp (2 de agente) aparecem como desligadas e a
  última mensagem que chegou ao agente é de 29/09/2026 (P).

## Tabela 1 · O que chega, para quem, e quanto em produção

Produção desde 12/08/2026. "Hoje" = código publicado, que **não tem opt-out em nenhum envio**.

| # | Envio | Chega ao contacto? | Produção: criadas → enviadas | Para que número | Respeita "parar" com o B1 |
|---|---|---|---|---|---|
| 1 | Resposta da IA (1.ª bolha; inclui o aviso de transferência) | Sim (P) | 36 tarefas → **29 com identificador do fornecedor**; 4 "enviadas" sem registo (14/08); 1 repetição evitada; 1 ignorada; 2 falhadas | Quem escreveu | Sim |
| 2 | Restantes bolhas da resposta | Sim (L); sem registo | 31 respostas com várias bolhas, 66 bolhas extra → sem dados de entrega | Quem escreveu | Sim |
| 3 | Correção de horário já ocupado | Sim (C) | sem dados | Quem escreveu | Sim |
| 4 | Follow-up automático (inclui carrinho abandonado e check-in de cliente) | Texto sim (L); anexo **não** | 0 tarefas. 1 follow-up de carrinho iniciado (30/08), fechado | Contacto; **número do negócio** se a ligação o tiver (L) | Sim |
| 5 | Check-in de pré-agendamento | **Nunca** (L) | 0 → 0 | O mesmo do 4 | Sim (mas não sai) |
| 6 | Lembrete de marcação | **Nunca**, e fica como enviado (L, P) | 2 → **0** | O mesmo do 4 | Sim |
| 7 | Dossiê para o operador | **Nunca** (C, P) | 1 → **0** (pendente desde 15/08) | Número do operador, no perfil | Passa de propósito |
| 8 | Fluxo de Venda: mensagem fixa | Sim (L) | 0 → 0 | O mesmo da resposta | Sim |
| 9 | Fluxo de Venda: mídia | Sim (L) | 2 respostas com 4 mídias → sem dados de entrega | O mesmo da resposta | Sim |
| 10 | Mídia da oferta e da base de conhecimento | Sim (L), no meio das bolhas | 0 → 0 | Quem escreveu | Sim |
| 11 | Resposta automática a áudio, imagem ou vídeo | Sim (C) | sem dados | Quem escreveu | Sim |
| 12 | Confirmação do "parar" (só no B1) | Sim (testado em local, sem envio real) | Não publicado → 0 | Quem escreveu | É a própria; 1 vez, só se o agente fosse responder |
| 13 | Prospeção pelo ecrã do CRM | **Nunca** (L, C) | 0 → 0 | Contacto | Sim (não sai) |
| 14 | Prospeção pelo programa local | Sim (C), pelo WhatsApp Web do utilizador | 1 registo (17/09); o resto sem dados | Contacto | **Não** |
| 15 | Botão "Enviar agora" do follow-up | **Nunca**, e o ecrã diz que enviou (L) | 0 → 0 | Contacto | Passa de propósito (não sai) |
| 16 | Pós-compra: boas-vindas, oferta extra, satisfação | **Nunca** (L) | 0 → 0 (0 avisos de pagamento) | A tarefa não leva número | Sim (não sai) |

Existe ainda um envio manual por API sem botão no ecrã (`routes/agents.py:148-169`): vai para a mesma fila
sem consumidor; 0 em produção.

## Tabela 2 · Quem cria, quem executa, por onde sai, e a prova

Abreviaturas: **CRM** = `backend-crm/`, **EX** = `backend-executors/app/`, **runner** =
`backend-executors/app/runners/whatsapp.py`, **core** = `backend-core/app/`. "Core → UazAPI" =
`core/api/whatsapp_send.py:86` (texto) e `:182` (mídia). Linhas do B1 referem-se ao ramo.

| # | Quem cria a tarefa | Quem executa | Por onde sai | Prova (`ficheiro:linha`) |
|---|---|---|---|---|
| 1 | Webhook de entrada (e reenvio da saudação composta) | worker do executor | Regista no CRM, envia pelo core → UazAPI, confirma | CRM `services/whatsapp_inbound/inbound_handler.py:593`; CRM `routes/executor.py:497-525`; runner `:934`, `:1056`, `:1181`. B1: CRM `routes/executor.py:1356-1363` |
| 2 | Nasce no executor | o mesmo | Core → UazAPI direto, sem registo | runner `:861-868`, `:1210-1230`. B1: runner `:1249` |
| 3 | Nasce no executor | o mesmo | Core → UazAPI direto, sem registo; a resposta normal segue-se | runner `:820-836`. B1: runner `:846` |
| 4 | Agendador do CRM (a cada 60 s) | worker do executor | Como o 1 | CRM `services/followup_reconciler.py:354-373`; runner `:853-859`; destino: CRM `routes/executor.py:579-588` e `services/followup_channel_context.py:48-52`; carrinho: CRM `routes/executor.py:1525-1546` |
| 5 | CRM, ao fechar a resposta da IA | **ninguém** | Não sai | Cria: CRM `routes/executor.py:534-559`, `:1009-1017`; tipo fora da lista: EX `workers/whatsapp_worker.py:17`; se fosse pedido falhava: runner `:149-159`, `:703-711` |
| 6 | CRM, ao criar a marcação | worker do executor | Não chama o envio | CRM `services/jobs_service.py:614-666`; runner `:496-594` (regista em `:592`, fecha em `:593`) |
| 7 | CRM, ao criar a marcação | **ninguém** | Não sai | CRM `services/briefing_service.py:264-275`; a rota que o executaria (`routes/executor.py:735`) não é chamada pelo executor; geraria `whatsapp.send.local` (`briefing_service.py:198-209`) |
| 8 | Motor de decisão | worker do executor | Core → UazAPI direto, sem registo | EX `services/decision_engine.py:916-923`; runner `:845-846`, `:1042-1047`, `:1233-1238`, `:348-373`. Ramo morto no CRM: `routes/executor.py:314-328`. B1: runner `:380` |
| 9 | Motor de decisão | worker do executor | Igual ao 8 | EX `decision_engine.py:900-908`; runner `:376-396`. Ramo morto no CRM: `routes/executor.py:330-346` |
| 10 | Motor de decisão | worker do executor | Core → UazAPI direto, depois da 1.ª bolha | EX `decision_engine.py:6225-6284`; runner `:1144-1177`. Ramo morto no CRM: `routes/executor.py:256-272`, `:1018-1028` (o runner não devolve `pre_send_media` no topo, `:407-421`). B1: runner `:1183` |
| 11 | Não há tarefa | o próprio CRM | CRM → core → UazAPI | CRM `inbound_handler.py:246-252`; `core_client.py:594-612`. B1: `inbound_handler.py:321` |
| 12 | Não há tarefa | o próprio CRM | CRM → core → UazAPI; fica na conversa | B1: CRM `inbound_handler.py:218`, `:276`, `:505` |
| 13 | Ecrã Prospeção | **ninguém** | Não sai | CRM `routes/prospeccao.py:184-199`; `services/jobs_service.py:1422-1432`; o programa local já não pede tarefas (`agent-local/agent/jobs_client.py:53` sem quem o chame; ciclo retirado no commit `87bb5f8`, 03/06/2026). B1: `jobs_service.py:1449` |
| 14 | Programa local | programa local | Navegador no WhatsApp Web | `agent-local/app/ui/bulk_prospect_dialog.py:327`; `agent-local/app/whatsapp_client.py:95`; o B1 não toca no programa local |
| 15 | Botão no ecrã | **ninguém** | Não sai; a tentativa conta como feita | CRM `routes/leads.py:1699-1726`; `frontend-crm/src/pages/FollowUpEdit.tsx:582-587`. B1: `jobs_service.py:624` |
| 16 | Aviso de pagamento | **ninguém** | Não sai | CRM `routes/webhooks.py:575-595`, `:683`; tipos fora de EX `workers/whatsapp_worker.py:17`. B1: `jobs_service.py:610` |

## As três contagens da decisão 02

### a) Fuso do perfil contra o indicativo do número do negócio

**Não se pode comparar: o número do negócio não está guardado em lado nenhum** (P). Ligações: 0 de 4 com
número. Registo do utilizador: 0 de 5. Só 1 perfil tem número do operador. Os contactos servem de pista, não
de prova.

| Conta | Fuso do perfil | Número do operador | Indicativos dos contactos | Ligação |
|---|---|---|---|---|
| A | Lisboa | vazio | 6 PT, 3 BR, 1 outro | agente, desligada |
| B | São Paulo | vazio | 1 PT, 1 BR | agente, desligada |
| C | Lisboa | PT (bate certo) | 95 BR, 1 PT (conta de monitorização) | monitorização e observação, desligadas |
| D | **UTC** | vazio | 1 BR | sem ligação |

Uma conta (D) está em UTC, o valor que a base põe por omissão (`core/models/ai_profile.py:20`). Dizer se as
outras estão certas exige perguntar a cada dono.

### b) Transferências para humano por palavra-chave, últimos 30 dias

| Medida (29/10 a 28/11/2026) | Resultado (P) |
|---|---|
| Transferências por palavra-chave | **0** |
| Conversas com o agente | **0** (última mensagem ao agente: 29/09) |
| Conversas só monitorizadas, que não passam pelo agente | 67 contactos, 1 032 mensagens |
| Desde sempre: tarefas de resposta | 36, com 0 transferências por palavra e 0 textos com palavra da lista |
| Desde sempre: transferências registadas | 1, por falha da IA |

**A produção não confirma nem desmente o problema: não houve tráfego.** A prova continua a ser a de bancada
(ciclo 4: 9 em 9). Lista de palavras: `EX services/fast_path.py:8-21`, procuradas dentro de qualquer texto
(`:36`).

### c) O core preenche o número do negócio ao ligar o WhatsApp?

**Na prática, não** (P: 0 de 4 ligações, criadas entre 14/08 e 16/11).

No código (C):

- Só preenche se a resposta da UazAPI ao criar ou ligar trouxer `phone`, `phone_e164`, `phoneNumber` ou
  `number` (`core/services/uazapi_admin.py:117-119`; `core/api/whatsapp_instances.py:203-233`, `:266-297`).
- A consulta de estado e o aviso de ligação gravam só o estado (`whatsapp_instances.py:326-335`, `:405`).
- Cada religação escreve por cima, mesmo que venha vazio (`core/services/whatsapp_connections.py:170-172`).
- Também pode ser preenchido à mão por API (`core/api/whatsapp_connections.py:106-127`).

Não se sabe se a UazAPI alguma vez devolve um desses campos. O risco (G36) continua latente, e em local o
follow-up foi mesmo para o número do negócio quando o campo estava preenchido.

## Gaps novos

| Gap | O que acontece | Certeza | Em produção | Prova |
|---|---|---|---|---|
| **G40** | "Enviar agora" no follow-up: o ecrã diz "enviada", nada sai e a tentativa avança | L | 0 usos | `routes/leads.py:1699-1726`; `FollowUpEdit.tsx:586` |
| **G41** | Prospeção pelo ecrã: a tarefa fica na fila para sempre; o ecrã avança os contactos como enfileirados | L (fila), C (ecrã) | 0 tarefas | `routes/prospeccao.py:193`; `ProspectionBoard.tsx:132-155` |
| **G42** | Check-in de pré-agendamento nunca sai (ninguém o pede; pedido, falha) | L | 0 tarefas | `whatsapp_worker.py:17`; runner `:703-711` |
| **G43** | Pós-compra: três tarefas sem ninguém que as execute | L | 0 tarefas | `routes/webhooks.py:575-595` |
| **G44** | A conversa no CRM guarda só a 1.ª bolha; Fluxo de Venda, mídias, correção de horário e resposta a áudio não ficam. A IA lê isto no turno seguinte. **O Playground guarda a resposta inteira e as mensagens fixas, por isso a bancada não vê este problema** | **P: 28 de 29**; L | acontece | runner `:863-868`, `:929`; CRM `routes/executor.py:1383-1389`; `services/ai_orchestrator/history.py:15-24`; Playground `routes/playground.py:872-875` |
| **G45** | Se o texto principal falha depois das ações do Fluxo, a nova tentativa **reenvia a mensagem e a mídia**. E uma resposta que falhou de vez fica na conversa como enviada | L (dobro); P (2 respostas falhadas no histórico) | dobro: 0 casos | runner `:1042-1064`; CRM `routes/executor.py:1383-1389` |
| **G46** | Envio do Fluxo que falha é ignorado: com gatilho "só uma vez", a mídia não volta. Resposta vazia ou ignorada deita fora as ações | L | sem dados | runner `:370-396`, `:878-921` |
| **G47** | Anexo posto num follow-up nunca é enviado; só o texto | L | 0 com anexo | runner `:853-857`; CRM `routes/leads.py:1589-1595` |
| **G48** | Blocos do Fluxo na fase de follow-up repetem-se em cada follow-up automático (o "já disparou" não é gravado). Um bloco sem gatilho antes repete em cada mensagem | L | 0 perfis com esses blocos | CRM `routes/executor.py:980`; EX `decision_engine.py:693`, `:880-883` |
| **G49** | Follow-up cuja tarefa termina sem enviar fica parado, mesmo ativo, até alguém mudar a data | L | 0 casos | CRM `services/followup_reconciler.py:304-335`; `routes/executor.py:1516-1523` |
| **G50** | A resposta automática a áudio ou imagem não é registada e não tem proteção contra aviso repetido do fornecedor | C | sem dados | CRM `inbound_handler.py:374-384` (sai antes de `:394`) |
| **G51** | Tarefa presa a meio (executor reiniciado) não é retomada: só o programa local libertava presas | C | 0 presas | CRM `services/jobs_service.py:705`; `routes/executor.py:190-199` |

**G39 fica respondido:** não há perda nem duplicação por `whatsapp.send.local` vinda do Fluxo de Venda. Os
riscos reais passaram para G44, G45, G46 e G48.

## O que isto muda na ordem da decisão 02

Proposta para o consultor decidir.

1. **B1 continua primeiro.** O inventário não mostra nada que o trave. Cobre os envios automáticos do
   servidor. Fica de fora o programa local (limitação já escrita); os envios à mão do dono passam de
   propósito. O envio real (Cenário R1) continua em falta.
2. **`fix/envios-de-agenda` mantém o lugar, com duas peças a mais:** um único caminho "reservar → enviar →
   confirmar" para o lembrete, aproveitado pelo check-in (G42, mesma família); e o botão "Enviar agora" (G40),
   a corrigir ou esconder. O destino (G36) continua a ser a primeira fase publicável.
3. **Dossiê: a condição "há um envio reutilizável" verifica-se.** O CRM já envia direto
   (`core_client.py:594-612`), usado pela resposta a áudio e pelo opt-out. Corrigir o dossiê ficou mais
   barato do que parecia; esconder ou corrigir é escolha de negócio.
4. **Transferência por palavra-chave: não muda de lugar.** Zero em produção, mas sem tráfego não é prova.
5. **G44 deve subir: correção própria depois do B1 e antes de testar os agentes (ciclo 12).** Está
   confirmado, afeta se as respostas fazem sentido, e a bancada não o apanha. Mexe nos mesmos ficheiros do B1.
6. **G45, G46 e G48 entram na análise do Fluxo de Venda (ciclo 7).**
7. **G41, G43, G47, G49, G50, G51: sem uso em produção.** Podem esperar; para o MVP, vale decidir se a
   prospeção pelo ecrã e o pós-compra se escondem.
8. **Fuso: mantém o plano** (escolha obrigatória no ecrã). A contagem não permite dizer que os fusos estão
   certos.

## Como foi verificado e o que fica por confirmar

- **Local:** CRM e executor reais, base de dados nova, um core falso que só anota os envios e a IA simulada.
  Nenhuma chave, nenhum pedido ao exterior, nenhum WhatsApp. 14 cenários.
- **Produção:** consultas só de leitura (`mode=ro`) às bases do CRM e do core, só contagens. A contagem das
  palavras lê o texto das tarefas no servidor e devolve apenas o número. Não foram lidos segredos nem
  variáveis de ambiente.
- **Por confirmar:** a lista de tipos que o worker pede em produção pode ser alterada por uma variável que
  não foi lida (os lembretes foram apanhados e não há nenhuma tarefa dos tipos de G42 e G43). A entrega no
  telemóvel não se mede: "com identificador do fornecedor" quer dizer aceite pela UazAPI. Os registos do
  worker não foram consultados.
- **Os dados de produção são poucos** (36 tarefas de resposta, entre 14/08 e 29/09, em contas
  possivelmente de teste): zero casos não quer dizer que um problema não aconteça.
