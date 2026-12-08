# STATUS · CRM Auto Digital · missão MVP (método Speed Flow)

Só a sessão orquestradora escreve neste ficheiro. Contexto e regras: [RETOMADA.md](RETOMADA.md).

## Urgente (30/11/2026)

O repositório `crm-auto-digital` está **público** no GitHub e o ramo principal tem 22 gravações de áudio (não
ouvidas); o histórico tem `backend-crm/.env.local` (`fc44f5e` a `7bab7d8`, não aberto). Confirmado pela
orquestradora; `backup-crm-com-agente` também está público (sem áudios na versão atual, histórico não revisto);
`biz-digitize-hub-35` é privado. Em 14 dias o GitHub contou 221 clones de 129 origens (pode incluir máquinas
automáticas). Por fazer pelo utilizador: tornar privados, trocar as chaves, ouvir os áudios. Não publicar os
documentos de `04-dados/` enquanto estiver público.

## Publicado a 07/12/2026

Opt-out e avisos ao dono, e o destino do follow-up (`006b877`), com autorização do utilizador na sessão do ciclo 25. Confirmado pela orquestradora a 08/12: os 4 serviços do Railway com publicação bem sucedida. Falta o teste real (cenário C2). Os ciclos 4, 25 e 26 ficam publicados, o que substitui o estado escrito nas linhas deles. O utilizador pediu na sessão do ciclo 25 a correção dos lembretes (G35); a sessão parou no limite de uso. Planilha: v8.

## Fecho da semana (30/11/2026)

Prazo terminado. Nada do produto foi publicado. Gaps de produto (52): 13 prontos em ramo, 5 parciais, 33 por
fazer, 1 respondido; críticos (10): 5 prontos, 2 parciais, 3 por fazer (G18, G21, G35). Documentos contra o
código: 9 de 86. Planilha: `02-gaps/gaps-crm-auto-digital-v8.xlsx`.

**Próxima missão** (pedida a 30/11, a começar quando houver limites): base de conhecimento em camadas com busca
semântica. Parecer: [05-base-de-dados/parecer-inicial.md](05-base-de-dados/parecer-inicial.md). Não abrir os
ciclos 15, 12 e seguintes sem o utilizador decidir o que da semana anterior se publica.

## Ciclos

Um ciclo = uma sessão = uma entrega verificável. Estados: `por abrir` · `em curso` · `a verificar` ·
`concluído` · `à espera do utilizador`.

| # | Ciclo | Ramo | Estado | Sessão | Notas |
|---|---|---|---|---|---|
| 0 | Gaps, testes dos 3 agentes, decisão 01, plano | `claude/intelligent-bell-270199` | concluído 27/11 | orquestradora | plano aprovado |
| 1 | B1 fase 3: nada automático sai para quem pediu para parar + verificar lembretes | `feat/opt-out-e-avisos` | concluído 27/11 | `local_67335b5e-a64c-4937-91ca-8844b73fcfcd` | `dec7f3b`; testes repetidos pela orquestradora: CRM 336, executor 557 (2 falhas antigas). Número de destino: 0 de 4 ligações preenchidas, hoje não acontece |
| 2 | A: validar no ecrã e contar em produção | `fix/dossie-antecedencia` | concluído 27/11 | `local_c7460476-5e05-4887-a127-4800ee781d21` | P2 passou; C1 = 1 de 4 perfis. O dossiê nunca é enviado: A fica guardada (decisão 02) |
| 3 | B1 fase 4: ecrã (avisos, reativar, cartão, aviso do Resumo) | `feat/opt-out-e-avisos` | concluído 27/11 | `local_a18c38f6-981d-47cf-8da1-f0b0339f3d79` | `7b0f18e`; repetido pela orquestradora: CRM 346, tipos 66 (iguais ao ramo principal), capturas vistas |
| 4 | B1 fecho: "Retomar todos" salta quem pediu para parar; Playground nos 3 agentes; contagem da prospeção em massa | `feat/opt-out-e-avisos` | à espera do utilizador | `local_9483d003-da40-4bb7-abcf-9e50c5159e56` | `db009e8`; repetido pela orquestradora: CRM 352, executor 557 (2 falhas antigas), tipos 66. Playground 9/9. Fase 5 não feita (sem uso). **Falta o Cenário R1 (envio real, dois telemóveis) e o "sim" para publicar** |
| 5 | Inventário dos envios (só leitura) + 3 contagens da decisão 02 | - | concluído 28/11 | `local_0b435784-3e48-4afb-9beb-daa9e04ea382` | [inventário](02-gaps/inventario-envios.md) (`04f9d36`), gaps G40-G51. G44 (só a 1.ª bolha é guardada) confirmado no código pela orquestradora. Ordem revista pelo consultor (decisão 03) |
| 7 | AI Profile + Fluxo de Venda: analisar e planear | - | à espera do utilizador | `local_6db7ac2f-4f2a-418c-8b8a-37433df1ba67` | entregável 1. [Análise e plano F1-F6](03-plano/ai-profile-fluxo-de-venda.md) (`1d96b12`), P1-P7 decididas ([decisão 04](02-gaps/decisao-04-ai-profile.md)). **Falta aprovar o plano** |
| 13 | G44 + G45a: guardar na conversa tudo o que sai | `feat/opt-out-e-avisos--conversa-inteira` | concluído 29/11 | `local_12e22051-3dbf-4679-bb85-8a129f950458` | `53d18d9`..`0bfb84d`; repetido pela orquestradora: CRM 372, executor 570 (2 falhas antigas). Caminho real local 12/12. Falta C1 depois de publicar, com o opt-out. Junta-se só ao ramo pai |
| 14 | F1: o agente sabe o preço e nunca manda link falso (plano próprio) | `feat/opt-out-e-avisos--oferta-e-link` | concluído 30/11 | `local_396a1668-2fce-4c49-ba8a-e38a41ade9b3` | planos F1 e G52 aprovados pelo utilizador na própria sessão; `7a38c06`..`ade4954`; repetido pela orquestradora: CRM 393, executor 686 (2 falhas antigas). Playground (da sessão): preço certo, 9/9 sem link falso. Por ver: ecrã no browser, WhatsApp real, carrinho pelo caminho real. Antes de publicar: opt-out e conversa inteira primeiro; 1 conta com o "preço antigo" que parece o atual; 1 conta que vende está sem link |
| 11 | Transferência por engano: tirar as palavras soltas do atalho (plano próprio) | `fix/atalho-transferencia` | concluído 29/11 | `local_8725d912-c23e-4aa6-9b05-00398db83f9f` | `b2f1c8b`, `76b8865`; repetido pela orquestradora: executor 632 (2 falhas antigas), junta sem conflitos ao `main` e ao ramo do 13. Playground: horário e "desligar o som" 0 de 9, pedidos de pessoa 9 de 9. **Publica-se só junto com o 21** (decisão 05) |
| 21 | Atalho: frases completas de reclamação e de pessoa; o "vou confirmar com a equipa" cria aviso no CRM | `fix/atalho-transferencia` e `feat/opt-out-e-avisos--aviso-confirmar` | concluído 30/11 | `local_ce2a4112-1a96-4ee1-82a3-6e626e08a99e` | Frases: `9ba3f5a`, `bf03add`, 12/12 e controlos 0/6 (Playground da sessão); repetido: executor 661. Aviso: `f3f7b2f`..`c05397c`, corrigido (promessa sem "equipa" avisa; 5/5 nas respostas guardadas, antes 3); repetido: CRM 400, executor 745 (2 falhas antigas em ambos). Por ver: uma promessa sem "equipa" ao vivo, o cartão no ecrã, WhatsApp real. A pasta do ramo do aviso é a da sessão (`youthful-lederberg-582cc8`): **não arquivar antes de juntar** |
| 23 | verdade-1: o agente não afirma o que não sabe sobre alergias, gravidez, saúde e pagamentos | `feat/opt-out-e-avisos--verdade-1` | à espera do utilizador | `local_b5bda499-ceca-4eec-9cb4-419fd9b5515a` | plano aprovado na própria sessão; `f84a8f7`..`03f4b3f`; repetido pela orquestradora: CRM 407, executor 920 (2 falhas antigas). Playground (da sessão): campo em branco 54/54, 0 "é seguro", 0/27 perguntas normais trocadas. **Não passou:** frases indiretas 11, 11, 14 e 15 em 20 (alvo 18); verificação por IA medida à parte 19-20. Pergunta nessa sessão se a liga. Consultor ouvido (formas de pagamento na trava; recepção fora; branco = "não sei"; frase neutra BR+PT). Não arquivar antes de confirmar a pasta |
| 15 | F3: Fluxo chega à marcação (V1) + esconder e desligar o score | por criar | por abrir | - | o V1 cai antes do score |
| 24 | Proteção de dados: inventário, lacunas e rascunhos (sem código) | `claude/peaceful-ardinghelli-813127` (não enviar) | à espera do utilizador | `local_a925324c-4b3d-4939-9590-6578f4c10b49` | documentos prontos em `15ad5b7`, em `docs/speed-flow/04-dados/` (ficheiro 02 primeiro). Código que bloqueia dados reais: 4 a 6 dias (estimativa da sessão; consultor 1 a 2). Recomenda não pôr dados reais antes (1 a 3 semanas, sobretudo advogado). 8 decisões do dono. Não é parecer jurídico; produção não vista |
| 25 | Preparar a publicação do opt-out e avisos (juntar o ramo principal de 04/12) | `feat/opt-out-e-avisos` | à espera do utilizador | `local_4b16d4db-bb49-4776-84c2-b651bcfe217c` | `7a63f1d`; fechado furo: iniciar e retomar follow-up voltavam a ligar o bot a quem pediu para parar. Repetido pela orquestradora (07/12): CRM 410, executor 561 (2 falhas antigas), 0 commits atrás do `main`. **Falta o teste R1 (dois telemóveis) e o "sim" para publicar** |
| 26 | Destino do follow-up, check-in e lembrete: telefone do contacto (G36) | `fix/destino-follow-up` | à espera do utilizador | `local_acc01c59-eb52-4a09-8357-a92b837b1b2a` (aberta pelo ciclo 25) | `bfccf8a`; repetido pela orquestradora (07/12): CRM 357. Falta validar num WhatsApp real e juntar. Lembretes continuam por enviar (G35) |
| 12 | Os 3 agentes passam a bancada por API, com um cenário pelo caminho real (corrigir `montar.py` antes) | - | por abrir | - | entregável 2. **Fim da semana**. A bancada precisa de `offer_pack.checkout_link` (ciclo 14) |
| 16 | F2: o ecrã deixa de enganar + esconder os envios que não saem | por criar | por abrir | - | obrigatória antes do primeiro cliente |
| 10 | Agenda: fase 1 (destino e fuso), depois lembrete e check-in, depois tarefas antigas | `fix/envios-de-agenda` | por abrir | - | fase 1 obrigatória antes do primeiro cliente |
| 22 | O sinal da Mãe passa a transferir (prova do sinal e medida de avisos falsos) | por criar | por abrir | - | depois da agenda; fora da condição do primeiro cliente |
| 17 | F4: sai uma vez e só conta o que saiu | por criar | por abrir | - | G46 e G48 caem primeiro |
| 18 | V4: intenção de compra em qualquer fase (agente 02) | por criar | por abrir | - | cai |
| 19 | F5: abertura e transferência passam a valer | por criar | por abrir | - | o passo da abertura cai |
| 5b | Resto de B2: transferência para humano | `fix/travoes-handoff` | por abrir | - | depois das 3 implementações de agenda; cai |
| 20 | F6: falas antigas mudam para o Fluxo | por criar | por abrir | - | cai cedo |
| 6 | C: texto por preencher (plano próprio) | `fix/marcador-abertura` | por abrir | - | cai primeiro |
| 8 | Blocos 2 e 3 do MVP: verdade e conversa natural | - | por abrir | - | análise fundamentada + consultor |
| 9 | Documentos contra o código (77 por verificar) | - | por abrir | - | só leitura |

Ordem (de cima para baixo a partir do 7; o 21 e depois o 23 vêm entre o 14 e o 15) e razões:
[decisão 04](02-gaps/decisao-04-ai-profile.md) (29/11), ajustada pela
[decisão 05](02-gaps/decisao-05-transferencia-e-carrinho.md) e pela
[decisão 06](02-gaps/decisao-06-aviso-ao-dono.md) e [decisão 07](02-gaps/decisao-07-invencoes.md) (30/11).
Planilha mais recente:
`02-gaps/gaps-crm-auto-digital-v6.xlsx` (G01-G52).

**Condição:** nenhum cliente liga o WhatsApp antes de publicadas a fase 1 da agenda (destino e fuso), a F2
(esconder os envios que não saem), o atalho com as frases novas e o aviso das Filhas (11 + 21) e a verdade-1
(23).

**MVP entregue** (publicar não conta): plano da análise aprovado; os 3 agentes passam a bancada; um cenário
pelo caminho real confirma a conversa guardada inteira.

Observado no ciclo 4, sem correção: "Qual é o horário de atendimento?" transfere para uma pessoa nos 3
agentes (ciclo 11); a "A que horas abrem?" os agentes 01 e 02 respondem com outra pergunta (ciclo 12).
O envio em lote do programa local não respeita o "parar" (limitação escrita em B1).

Resposta do utilizador (30/11): o dono lê as conversas no próprio telemóvel "em muitos casos". Resultado na
decisão 06; as respostas às dúvidas C1-C6 do 14 foram enviadas à sessão.

Observado no ciclo 14, sem correção (falta pôr na planilha e levar ao consultor): o agente às vezes pergunta
se pode ser ele a enviar o link; o agente 01 com "preço só depois" ignora a pergunta do preço; links em blocos
de Mensagem do Fluxo não iniciam a recuperação de carrinho; gravar no ecrã apaga os `items` com preço do
assistente inicial; recibo de reserva com "Massagista" fixo; a 3.ª tentativa do carrinho diz "a oferta
expira hoje" sem configuração.

Resposta do utilizador (30/11): os clientes serão na maioria **do Brasil e de Portugal**. Textos fixos,
listas de palavras, moedas e proteção de dados têm de servir os dois (a rever em todos os ciclos com frases
fixas: opt-out, link, atalho, verdade-1).

Observado no ciclo 21, sem correção: "Vou confirmar o horário e os ingredientes" não avisa pela frase;
"Irei confirmar", inglês e espanhol precisam de "equipa"; "Vamos ver qual é o melhor plano" pode avisar a mais.

Observado no ciclo 23, sem correção: o agente 03 disse 2 em 3 "Confirmei a sua massagem" quando nada estava
gravado; estacionamento, certificado e porta continuam a ser inventados (8 em 9), fora desta trava.

Sessões dos ciclos 1, 2, 3, 5, 11 e 13 arquivadas a 30/11, a pedido do utilizador; os ramos ficam.

## Guardado até o utilizador autorizar

Não se volta a perguntar a cada relatório (pedido de 27/11); o resto avança sem confirmação.

| Fica por fazer | Porquê espera |
|---|---|
| Aprovar o plano F1-F6 com os ajustes da decisão 04 | decisão do utilizador; fecha o entregável 1 |
| Publicar as skills com commits locais | vai para o ramo principal e para o GitHub |
| Publicar B1, depois de validada (CRM e executor juntos) | muda produção, envios e base de dados |
| Publicar o atalho de transferência, junto com o 21 | muda produção e as regras do agente |
| Publicar o preço e o link (ciclo 14), depois do opt-out e da conversa inteira | muda as respostas de todas as contas, pagamento e envios |
| Confirmar o "preço antigo" de 1 conta e guardar o link de pagamento na conta que vende | dados de clientes |
| Frase honesta, temas de risco e o dono a ler as conversas do 1.º cliente (seguidos por omissão) | escolhas de negócio (decisão 07) |
| Aviso ao dono só no CRM; frases novas no atalho com o bot ligado; aviso no ecrã a quem usa o "preço antigo" como atual (seguidos por omissão) | escolhas de negócio do utilizador (decisão 06) |
| Cenário R1: envio real do opt-out (passos no ficheiro de B1) | precisa de dois telemóveis (um faz de negócio, nunca o de um cliente) e do computador ligado; envia mensagens reais |
| Esconder no MVP (seguido por omissão): dossiê, "Enviar agora", prospeção pelo ecrã, pós-compra, anexo do follow-up | escolha de negócio do utilizador |
| Data do primeiro cliente e quem liga o WhatsApp (por omissão: sem data, liga o utilizador) | só o utilizador sabe |
| Commit dos casos do consultor em `C:\projetos\modelos-agents` | é outro projeto, no ramo principal dele |
| Corrigir valores, fusos ou reuniões já gravados | altera dados, conta a conta |
