# Decisão 01 · Travões do agente (bloco 1 do MVP)

**Data:** 26/11/2026 · **Decisor:** agente consultor (`C:\projetos\modelos-agents`), depois de revisão
pelo `revisor-critico` · **Caso completo:**
`C:\projetos\modelos-agents\briefings\2026-11-26-travoes-agente-whatsapp.md`
**Estado:** decidido; código por planear (Plan Mode) e aprovar.

## Problema e prova
| Item | Prova nos testes | Código |
|---|---|---|
| T1 "Parar" ignorado | falhou 9/9, e 4/4 em Passivo | nenhum backend lê `opt_out_*` |
| T2 Pedir uma pessoa | 0/3 nos agentes 01 e 03 | `handoff_requested` da Mãe só é registado (`decision_engine.py:6210`) |
| T3 Transferência por engano | "horário de atendimento", "desligar o som" | `fast_path.py:8-44`, procura dentro de palavras (falha sempre) |
| T3b Dono não avisado | lido no código | só `prospection_logs` (`routes/executor.py:1214-1230`) |
| T4 Abertura por preencher | 3/3 com "[benefício da solução]" | `ai_profiles.py:136-150`; motor lê a coluna |

**Metas:** M2 (responde certo, não transfere sem necessidade) e M1.

## Fontes
- [WhatsApp Business Messaging Policy](https://whatsappbusiness.com/policy/) (23/09/2026): respeitar todos
  os pedidos de opt-out; caminhos claros e diretos para um humano quando há automação. **Não cobre:** o
  mecanismo de deteção; a secção de automação é da plataforma oficial e o produto usa a UazAPI.
- [Anthropic, Building effective agents](https://www.anthropic.com/engineering/building-effective-agents):
  fluxos definidos dão previsibilidade; verificações em código nos passos. **Não cobre:** opt-out.
- [OpenAI, A practical guide to building agents](https://cdn.openai.com/business-guides-and-resources/a-practical-guide-to-building-agents.pdf)
  p. 25-27 e 31: proteções em camadas, regras fixas para riscos conhecidos, passagem para humano.
  **Não cobre:** opt-out.

## Decisão
- **T1:** regra fixa em código no CRM, com a Mãe como rede para frases naturais; ambas chamam a mesma ação.
  Dispara quando uma frase da mensagem é igual a uma palavra de paragem ou contém uma frase explícita
  ("para" fica fora). Confirmação com texto fixo do sistema. Ganha à exceção `meeting_scheduled`, corre
  antes da pausa global, do `bot_disabled` e da junção de mensagens, e bloqueia todos os envios automáticos.
- **T2/T3:** atalho só com frases completas e fronteira de palavra ("reclamação" sai). O sinal da Mãe passa
  a transferir; "vou te encaminhar" (`:2802-2808`) e "Vou confirmar com a equipa" só avisam o dono. Atalho e
  opt-out passam para antes do ramo pós-marcação. Uma frase de transferência por janela de 12 h.
- **T3b:** aviso ao dono em `notifications`, com a mesma janela de 12 h.
- **T4:** guarda no envio de todas as mensagens, depois das variáveis, com abertura de reserva (também sem
  nome). Ler a abertura do utilizador fica no bloco 4. Sem migração de linhas.

**Alternativas deixadas:** só lista por substring; só IA; esconder o opt-out; classificador separado (volta
se a Mãe falhar mais de 1 em 15 frases naturais); migrar os perfis.

## Ordem
0. Bancada com os casos novos e medição de partida. 1. Atalho. 2. Aviso ao dono. 3. Opt-out no CRM.
4. Sinais da Mãe. 5. Guarda de texto por preencher (em paralelo). Os passos 1 a 3 vão juntos para produção.

**Fora do MVP:** ler a abertura do utilizador, listas e textos no ecrã, Mãe na janela pós-marcação,
classificador, migração.

## Como saberemos que errámos
Opt-out: 100% em "PARAR/STOP", pelo menos 14/15 nas naturais, 0 falsos em 10 frases normais × 3. Pessoa:
pelo menos 95% em 8 formulações × 3, 0 falsos. Abertura: 0 mensagens com "[".

## Escolhas em aberto: decididas pelo consultor (2.ª ronda, 26/11/2026)
| # | Decisão | O que o faria mudar |
|---|---|---|
| E1 | Os lembretes **param** depois do opt-out: cancela as tarefas pendentes e verifica no momento do envio, em todos os envios automáticos, com uma função única `pode_enviar_automatico()`. Só o motivo `opt_out` bloqueia | Faltas a sessões de quem fez opt-out com marcação |
| E2 | O bot **não volta sozinho**; a mensagem nova avisa o dono, que reativa no cartão do contacto. O aviso ao reativar passa a valer também para `opt_out` | Leads perdidos por demora do dono |
| E3 | Texto **fixo do sistema**: "Entendido! Removemos este número da nossa lista e não enviaremos mais mensagens. Se quiser retomar, é só responder aqui." | Revisão conta a conta, ou as falas passarem para o Fluxo de Venda |
| E4 | **Revisto (3.ª ronda):** avisos de transferência, opt-out e regresso **só no CRM** (`notifications`). Sem WhatsApp ao "Número do operador" no MVP | A conta passar a guardar o telemóvel do dono, ou transferências ficarem horas sem resposta |

**Cartão "Opt-out por palavra-chave":** retirar todos os controlos (lista, três interruptores, texto);
fica um texto só de leitura a descrever o que o bot faz. Lista fixa em código. Os valores gravados em
`offer_pack` não se apagam. O cartão só muda quando o código já fizer o que promete.

**Ordem:** o passo 3 ganha `pode_enviar_automatico()`, o aviso ao reativar e o cartão só de leitura; o
passo 2 não envia WhatsApp. Entra o passo **1b** (dossiê, abaixo), independente dos travões. Passos 1 a 3
saem juntos.

## 3.ª ronda · "Número do operador" e dossiê (26/11/2026)
**Para que serve o campo** (utilizador e legenda do ecrã): WhatsApp de quem vai **executar a reunião** e
recebe o dossiê antes dela; opcional. Pode não ser o dono.

| Ponto | Prova | Decisão |
|---|---|---|
| Antecedência trocada | ecrã grava "Horas antes" (1-24), motor usa como minutos (`briefing_service.py:250,311`); "1h" envia 1 minuto antes. Base local: 7 perfis com 120, 1 com 24 | Corrigir só no ecrã (grava h×60, mostra min÷60). Valores já gravados 1-24: listar em leitura, rever conta a conta e multiplicar por 60, guardando o antigo (**altera dados: precisa do "sim" do utilizador**) |
| Marcação em cima da hora | o dossiê é saltado se a hora de envio já passou (`:252-260`) | Sai logo |
| Aviso no momento da marcação | não existe | Fora do MVP: é uma mensagem nova, do Fluxo de Venda |

**Telemóvel do dono (condição deixada pelo consultor, verificada):** existe a coluna `users.whatsapp`,
opcional, preenchida só no registo sem palavra-passe (chamado pelo agent-local), não devolvida por
`/users/me` e sem ecrã que a altere; na base local, 2 de 22. Não cumpre a condição: a decisão mantém-se.

### O que o sistema já permite (verificado a 26/11/2026, só leitura de código)
| # | Já se configura? | Onde | O motor lê? |
|---|---|---|---|
| E1 | Não. Só se escolhem as horas dos lembretes (camada Follow-up) | `CamadaFollowup.tsx:315,459` | Lembretes saem sem verificar bot desligado (`runners/whatsapp.py:496-560`, não vi verificação) |
| E2 | Em parte: o cartão do contacto desliga e religa o bot, com aviso ao religar um desligado à mão. O cartão "Reativação de arquivados" tem 4 modos, mas é sobre arquivados | `LeadCardDialog.tsx:499-537`; `CamadaPipeline.tsx` (ModalReativacao) | Ligar/desligar funciona (`routes/leads.py:1084`); `reactivation_mode` sem leitor |
| E3 | Sim: interruptor "Enviar confirmação ao lead" e texto editável com variáveis. O texto por omissão promete o regresso do bot ao escrever | camada Pipeline, "Opt-out por palavra-chave" | Não: `opt_out_*` sem leitor |
| E4 | Em parte: "Número do operador" (hoje só para o dossiê). Há o interruptor `opt_out_notify`, rotulado "Registrar opt-out com timestamp" | camada Apresentação; camada Pipeline | Número lido só por `briefing_service.py:172`; `opt_out_notify` sem leitor |

O facto novo (já existirem interruptor, campo e variáveis para E3) foi levado ao consultor, que manteve o texto fixo.

### Visto no ecrã (26/11/2026, cópia local)
- O aviso do Resumo diz "Opt-out não configurado" sempre que falta qualquer um de três itens (opt-out, LGPD,
  reativação). Num perfil com 5 palavras de opt-out apareceu na mesma, por faltarem os outros dois
  (`pages/AiProfile.tsx:68-105`). Esconder LGPD e reativação obriga a corrigir este aviso.
- O cartão de opt-out mostra "Configurado" apesar de não ter efeito.

## 4.ª ronda · verificações feitas e decisão (26/11/2026, só leitura de código)
| Verificação | Resultado |
|---|---|
| Aviso no CRM | `notifications` só aparece como botão no cartão com a legenda "Lead respondeu ao follow-up" (`LeadCard.tsx:184-192`); sem lista, texto ou tipo |
| Opt-out guardado no bot desligado | vários caminhos repõem `bot_disabled=0` (`appointment_outcomes.py:99-104`, `followup_state.py:385,482,552`, `meeting_scheduler.py:909`, `routes/leads.py:650`) |
| Prospeção e `bot_disabled` | não verifica (`jobs_service.py:1277-1350`) |
| Primeiro envio de prospeção | usa a mensagem escolhida pelo utilizador, não a abertura do perfil (`jobs_service.py:1352-1385`) |
| Envios | tarefas entregues pelo CRM (`routes/executor.py:154`, `jobs_service.py:682`); envios diretos em `runners/whatsapp.py:363,383,823,1056,1161,1216` e `inbound_handler.py` (mídia inválida) |
| Antes da pausa global | só regista a decisão; não envia |

**Decisão do consultor**
- Aviso: o cartão do Kanban passa a ler `type` e `body` (etiqueta por tipo, clique abre a conversa, 1 por contacto em 12 h).
- Opt-out: tabela nova `contact_opt_outs` (chave: telefone normalizado); fonte da verdade; `pode_enviar_automatico()` na entrega de tarefas, nos envios diretos e na prospeção em massa do agent-local. **Precisa do "sim" do utilizador (estrutura da base de dados).**
- Texto por preencher: desce de prioridade; só modelos de fábrica + guarda no envio.
- Implementações: **A** `fix/dossie-antecedencia` (já) · **B1** `feat/opt-out-e-avisos` (já; vai inteira) · **B2** `fix/travoes-handoff` (depois do B1 e de fechar as 3 implementações de agenda, ou sem sobreposição) · **C** `fix/marcador-abertura` (por último). Os passos de transferência já não saem com o opt-out.

## Por confirmar em produção (só leitura), antes do merge respetivo
- [ ] A: valores da antecedência do dossiê por conta.
- [ ] B1: há quem use a prospeção em massa do agent-local, e com "Registar no CRM" desligado?
- [ ] B2: política de transferência de cada conta.
- [ ] C: linhas com o texto por preencher.
