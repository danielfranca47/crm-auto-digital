# AI Profile + Fluxo de Venda · análise e plano

Ciclo 7 · 29/11/2026 · nenhum código mudou · base: `origin/main` (`bad536d`) · **plano por aprovar**

## Em poucas linhas

1. **O mais grave não estava na planilha: o que escreves em "Produto ou serviço" não chega a quem escreve as
   respostas.** No fecho, o agente inventou o preço 3 em 3 (97 €, 97 €, 39,90 €; o certo era 47 €). Com o
   preço repetido no "Perfil gerado", acertou 3 em 3.
2. **Sem sítio para o link de pagamento, o cliente recebe `[link do checkout]`** (3 em 3). Gravar o perfil
   apaga um link que lá estivesse.
3. **Muitos cartões não fazem nada** e vários prometem o contrário na ajuda "?".
4. **O Fluxo de Venda funciona para falas** (mensagem fixa, orientação "à risca", follow-up), mas há fases e
   gatilhos que se configuram e nunca correm.
5. **Regra proposta (a que aceitaste a 26/11):** dados e regras fixas em campos, que chegam a todas as fases;
   falas e momentos no Fluxo de Venda.

**Plano:** 6 fases pequenas. Primeiro o agente responder certo (F1), o ecrã deixar de enganar (F2) e o Fluxo
chegar à marcação (F3).

**Meta:** M2 (o agente responde certo e não perde leads), ao serviço da M1 (primeiros clientes).

---

## 1. Campos com problema

Só os ambíguos, repetidos, sem efeito ou enganadores. ① a ⑧ são os separadores do ecrã. A última coluna
junta a proposta e a fase do plano; as provas estão no registo técnico, pelo mesmo número.

### A. Estragam a resposta ao cliente

| # | Campo · o que o "?" promete | O que acontece | O Fluxo faz o mesmo? | Proposta |
|---|---|---|---|---|
| 1 | **② Produto ou serviço** · "o agente contextualiza a oferta nas conversas" | Só o lê quem escolhe a fase. Quem escreve nunca o vê. Preço errado 3 em 3 | Não deve: é um dado | **Manter e corrigir** (F1) |
| 2 | **⑥ Link de pagamento** (não existe) · o "?" da Plataforma diz "o agente envia o link de checkout automaticamente" | Não há onde o escrever. Cliente recebe `[link do checkout]` | Em parte: orientação no Fechamento enviou o link certo 3 em 3 | **Criar o campo** e explicar melhor a Plataforma (F1) |
| 3 | **⑥ Preço âncora** · "percepção de valor" | Só chega à Apresentação. Com o Fluxo a dizer outro preço antigo, o agente disse o âncora (97 €) como preço atual 3 em 3 | Em parte | **Manter**, chamar "Preço antigo" e chegar ao fecho (F1) |
| 4 | **⑥ Garantia** · "reduz a objeção de risco" | Só chega à Apresentação | Em parte: o que está numa fase não aparece nas outras (1 em 3) | **Manter**, chegar ao fecho (F1) |
| 5 | **① Prioridades do atendimento** · "orienta o foco do agente em cada conversa" | Só o lê quem escolhe a fase | Sim, com as regras gerais | **Esconder**: o texto passa para as regras gerais, revisto conta a conta (F2) |

### B. Não fazem nada

| # | Campo · o que o "?" promete | O que acontece | O Fluxo faz o mesmo? | Proposta |
|---|---|---|---|---|
| 6 | **① Abertura inbound e outbound** · "primeira mensagem" | Grava num sítio, o agente lê de outro (texto de fábrica) | Sim para quem chega (3 em 3). Não distingue quem foi abordado | **Passar para o Fluxo** (F5) |
| 7 | **① Social proof** · "enviada durante o aquecimento" | Nunca é lida. Mesmo gravada no sítio certo, não chega num perfil em modo exploratório | Sim | **Passar para o Fluxo** (F2 esconde, F6 move o texto) |
| 8 | **① Preview da sessão** · "prepara o lead" | Igual à anterior | Sim | **Passar para o Fluxo** (F2, F6) |
| 9 | **① Mensagem de handoff** · "enviada quando o bot passa a uma pessoa" | O cliente recebe o texto padrão | Não há ação "transferir" | **Manter e corrigir a gravação** (F5) |
| 10 | **② Ticket médio, Principal dor, Objeção comum** · "o agente usa isso" | Não chegam a fase nenhuma | Base de Conhecimento | **Esconder** (F2) |
| 11 | **② Score mínimo** · "cada campo respondido vale 1 ponto" | O ecrã não grava (fica 6). A conta real é outra: 0 a 3 pontos em 4 campos fixos, por palavras soltas | Não | **Esconder** (F2) e **desligar o travão** (F3, ver P3) |
| 12 | **⑧ Nurture vs Descarte** · "arquivado imediatamente" | Ninguém usa a escolha | Não | **Esconder** (F2) |
| 13 | **② Sinais de compra** · "o agente acelera o funil" | Grava no sítio errado; o aviso nunca sai com as tuas palavras | Em parte: gatilho por palavra | **Esconder** (F2) |
| 14 | **⑥ Upsell pós-compra** · "enviada após a compra" | Nunca é enviada. O texto entra na Apresentação (em 3 conversas não apareceu) | - | **Esconder e deixar de o dar ao agente** (F1, F2). Pós-compra já escondido (decisão 03) |
| 15 | **⑧ Lembretes de reunião** · "reduz faltas" | Nunca saem (G35) | Não | **Esconder** (já decidido; na F2 se a agenda demorar) |
| 16 | **⑤ Dossiê e número do operador** | Nunca saem (G37) | Não | **Esconder** (já decidido; na F2 se a agenda demorar) |
| 17 | **⑤ Calendário** · "cria eventos" | A escolha não é lida | - | **Esconder** (F2) |
| 18 | **③ Opt-out, LGPD, limite diário, intervalo, reativação** | Sem efeito no código publicado | - | **Nada a fazer**: o ramo `feat/opt-out-e-avisos` já os esconde ou substitui |

### C. Repetidos com o Fluxo

| # | Campo | O que acontece | O Fluxo faz o mesmo? | Proposta |
|---|---|---|---|---|
| 19 | **① Perfil gerado** · "perfil injetado" | Chega a todas as fases e **ganha ao Fluxo** (3 em 3). O botão "Regenerar" troca tudo o que escreveste por um texto genérico | Sim, quando lá há falas | **Explicar melhor**: "Regras gerais" (tom e limites), pedir confirmação antes de regenerar (F2) |
| 20 | **⑧ Instruções de follow-up** (7 caixas) | Funcionam. Uma orientação do Fluxo ganha-lhes (3 em 3). A "por objetivo" não vale no follow-up automático | Em parte: o Fluxo não sabe "2.ª tentativa" nem o resultado da sessão | **Manter** no MVP e explicar qual ganha (F2); rever a caixa geral (F6) |
| 21 | **⑥ Mídia do pitch** | Envia na Apresentação (lido no código, não testado) | Sim: bloco Mídia | **Passar para o Fluxo** depois (F6) |

### D. Explicação enganadora ou confusa

| # | Onde | O que confunde | Proposta (F2) |
|---|---|---|---|
| 22 | **① Política de handoff** | O "?" fala de "quando um humano assume"; vale quando o **bot decide** passar. O cartão some em "Assistente virtual", mas a regra aplica-se | Explicar melhor e mostrar sempre |
| 23 | **① e ② Modo de resposta** | A mesma escolha em dois sítios | Deixar só em ② |
| 24 | **① Provedor de IA** | Escolha técnica | Esconder |
| 25 | **Resumo** | "Fluxo de Venda: nenhuma regra" mesmo com blocos (conta o sistema antigo) | Corrigir |
| 26 | **④ Conhecimento, "Para mover"** | Manda levar textos para "Sem resposta", "Preview da sessão" e "Upsell", que não funcionam | Corrigir os destinos |

---

## 2. O que falta ao Fluxo de Venda

**Já funciona:** mensagem fixa sai letra por letra (3 em 3); orientação "à risca" sai quase igual, só adapta
o cumprimento (3 em 3); link numa orientação do Fechamento (3 em 3); orientação no Follow Up ganha ao campo
(3 em 3).

| # | Falta | Prova | O que fazer | Fase |
|---|---|---|---|---|
| V1 | Orientações no **Pré-agendamento e Agendamento** não chegam | prompts montados; teste de 26/10 | Ligar as duas fases | F3 |
| V2 | **Fechamento** nunca corre nos agentes 01 e 03 | 03: 0 em 3 conversas; 01: código | Esconder a fase nesses dois e avisar se houver blocos | F2 |
| V3 | Gatilho **"Sem resposta"** nunca dispara e trava o que vem a seguir | motor | Retirar do construtor; o follow-up fica no separador ⑧ | F2 |
| V4 | Cliente que salta logo para "quero comprar" não ativa o gatilho de intenção do Fechamento | 0 em 3; motor | Procurar a intenção em todas as fases seguintes | F3 |
| V5 | Blocos **repetem-se**: sem gatilho, em cada mensagem; no follow-up, em cada envio (G48) | motor; inventário | Mensagem e Mídia saem uma vez por contacto por omissão; gravar o disparo no follow-up | F4 |
| V6 | **Sai em dobro** numa nova tentativa; envio **falhado é dado por feito** (G45, G46) | inventário (local) | Não repetir o que saiu; marcar só depois de entregue | F4 |
| V7 | As **regras gerais ganham** ao Fluxo | 3 em 3 na mesma fase | Falas só no Fluxo; ver P5 | F2 |
| V8 | Prioridade "Alta" igual a "Normal"; "Canal" não muda nada | motor; envio | Retirar os dois | F2 |
| V9 | Rodapé diz que os blocos correm "quando o lead entra na fase" (é em cada mensagem); aparecem nomes internos ("NO REPLY TRIGGER", "24 hours") | ecrã | Reescrever em português simples | F2 |
| V10 | Sem condição "veio até nós / foi abordado", sem ações "transferir" e "avisar" | código | **Fora do MVP** | - |

**O que não vai para o Fluxo:** preço, garantia, link, descrição do produto. Escritos numa fase, desaparecem
quando a pergunta cai noutra.

---

## 3. Capturas (piores casos)

Contas fictícias, ecrã local, código publicado.

**1. Qualificação:** "Produto ou serviço" não chega a quem responde; dor, objeção e ticket não fazem nada.
`C:\crm-auto-digital\.claude\worktrees\sweet-goldberg-4e0666\docs\speed-flow\03-plano\capturas\1-qualificacao-contexto-do-negocio.png`

![Qualificação](capturas/1-qualificacao-contexto-do-negocio.png)

**2. Oferta:** promete enviar o link e não há campo para ele; o upsell nunca sai.
`C:\crm-auto-digital\.claude\worktrees\sweet-goldberg-4e0666\docs\speed-flow\03-plano\capturas\2-oferta-sem-campo-de-link.png`

![Oferta](capturas/2-oferta-sem-campo-de-link.png)

**3. Fluxo de Venda:** a orientação do Agendamento não chega ao agente; "Sem resposta" nunca dispara.
`C:\crm-auto-digital\.claude\worktrees\sweet-goldberg-4e0666\docs\speed-flow\03-plano\capturas\3-fluxo-de-venda-fases-que-nao-correm.png`

![Fluxo de Venda](capturas/3-fluxo-de-venda-fases-que-nao-correm.png)

**4. Identidade:** quatro textos preenchidos e nenhum é usado.
`C:\crm-auto-digital\.claude\worktrees\sweet-goldberg-4e0666\docs\speed-flow\03-plano\capturas\4-identidade-textos-que-nao-chegam.png`

![Identidade](capturas/4-identidade-textos-que-nao-chegam.png)

---

## 4. Plano em fases

Cada fase é uma implementação, com plano próprio antes do código. **Publicar qualquer uma precisa do teu
"sim".**

### F1 · O agente sabe o que vende e nunca manda um link falso

- **Vês:** campo "Link de pagamento" na Oferta; o agente diz o preço certo no fecho.
- **Faz:** (1) produto, preço antigo e garantia chegam a todas as fases que escrevem; tirar do texto interno
  os exemplos que vazam ("Dra. Maria", "De R$997"); (2) campo do link, que gravar não apaga; sem link
  guardado, nunca sai um `[link]` (o agente diz que vai pedir a uma pessoa). Vale igual no Playground.
- **Testa:** conversas 3 em 3, comparadas com hoje. Passa se: preço certo 3 em 3 (hoje 0 em 3); zero
  `[link]` em 9 conversas (hoje 6 em 6 sem link utilizável); link exato 3 em 3.
- **Riscos:** muda respostas em todas as contas; contas com preço também na base de conhecimento podem ter
  dois valores (comparar na bancada da Sensi Vitae).
- **Precisa do teu "sim":** juntar (instruções da IA e pagamento) e publicar.

### F2 · O ecrã deixa de enganar (só ecrã)

- **Vês:** menos cartões; ajudas "?" verdadeiras; Resumo a contar os blocos.
- **Faz:** (1) separadores: esconder 7, 8, 10, 11, 12, 13, 14, 17 e 24 (e 15, 16 se a agenda demorar);
  explicar 19, 20, 22; juntar 23;
  (2) Fluxo e Resumo: V2, V3, V8, V9, 25, 26. Prioridades (5) só se esconde depois de o texto de cada conta
  estar revisto. Enquanto a F3 não sair, aviso nas fases 3A e 3B.
- **Não apaga dados:** o que está escrito fica guardado.
- **Testa:** gravar o perfil e comparar antes e depois (nenhum valor muda); capturas novas.
- **Riscos:** os mesmos ficheiros do opt-out: partir desse ramo ou esperar que seja publicado. Quem já tem
  blocos "Sem resposta" ou no Fechamento (01 e 03) precisa de os ver, com aviso.
- **Precisa do teu "sim":** publicar.

### F3 · O Fluxo chega à marcação e ao fecho

- **Vês:** uma orientação no Agendamento passa a ter efeito.
- **Faz:** (1) V1, na implementação já escrita `fix-agendamento-le-fluxo-de-venda.md` (as dependências que
  ela lista já estão em `main`); (2) V4; (3) desligar o travão do score, se P3 for aceite.
- **Testa:** os cenários dessa implementação, mais "quero comprar" logo de início 3 em 3 (hoje 0 em 3).
- **Riscos:** blocos hoje ignorados nessas fases passam a valer (contar antes em produção); o texto fixo da
  marcação pode continuar a ganhar.
- **Precisa do teu "sim":** juntar (instruções da IA), ativar blocos conta a conta, publicar.

### F4 · Sai uma vez e só conta como feito o que saiu

- **Vês:** vídeos e frases deixam de repetir; um envio falhado volta a ser tentado.
- **Faz:** (1) V6 (a parte de reenvio do G45 e o G46); (2) V5 (G48).
- **Testa:** envio simulado com falha, sem WhatsApp (há guiões do ciclo 5): zero duplicados, zero perdidos.
- **Riscos:** os mesmos ficheiros do G44: fazer **por cima** desse ramo.
- **Precisa do teu "sim":** juntar (envio a clientes) e publicar.

### F5 · Abertura e transferência passam a valer

- **Vês:** a tua mensagem de transferência chega ao cliente; a abertura vive na Recepção do Fluxo.
- **Faz:** (1) transferência gravada onde o agente lê; (2) abertura como bloco da Recepção, esconder os dois
  campos e deixar de usar o texto de fábrica quando há bloco.
- **Testa:** 3 em 3 com o texto próprio; contas sem bloco respondem como hoje.
- **Riscos:** textos antigos passam a valer: **revisto conta a conta** (já aceite). A caixa C (texto por
  preencher, G23) toca na mesma abertura.
- **Precisa do teu "sim":** o texto de cada conta antes de ativar; juntar e publicar.

### F6 · Falas antigas mudam para o Fluxo

- **Vês:** esses textos passam a estar na fase onde são ditos.
- **Faz:** levar prova social, preview e mídia do pitch para blocos; rever a caixa geral de follow-up.
- **Testa:** a mesma conversa antes e depois diz o mesmo.
- **Riscos:** um texto num bloco só vale na fase dele.
- **Precisa do teu "sim":** alterar dados de cada conta e publicar.

### Ordem e o que cai

| Ordem | Quando | Cai se faltar tempo? |
|---|---|---|
| F1 | depois dos ciclos 13 e 11, **antes da bancada** (12) | Não |
| F2 | a seguir à F1 | Não (as explicações de 19, 20 e 22 podem esperar) |
| F3 | antes da bancada do agente 03 | Só o V4 |
| F4 | por cima do ramo do G44 | O G46 e o G48 podem esperar |
| F5 | depois da bancada | O passo 2 (abertura) |
| F6 | por último | **Cai primeiro** |

**Se só houver tempo para uma: F1.**

---

## 5. Perguntas em aberto (para o agente consultor)

| # | Pergunta | Recomendação |
|---|---|---|
| P1 | A F1 passa à frente da bancada dos 3 agentes, que está no lugar 5 da decisão 03? | **Sim.** Testar com o preço a ser inventado mede um defeito já conhecido |
| P2 | Sem link guardado e o cliente pede para pagar: o que diz o agente? | Que vai pedir o link a uma pessoa, e avisa o dono. Travão em código, não só instrução |
| P3 | Score mínimo: esconder e **desligar** o travão, corrigir a gravação, ou esconder deixando 6? | **Esconder e desligar**; ficam os campos obrigatórios. Contar antes as contas afetadas. Esconder deixando 6 prende leads sem ninguém ver |
| P4 | Abertura: passar para o Fluxo e esconder também a de "abordado por nós"? | **Sim.** A prospeção pelo ecrã já fica escondida; a condição de origem fica para depois |
| P5 | Regras gerais contra Fluxo: mudar quem ganha? | **Não no MVP.** Chamar "Regras gerais", tirar de lá as falas e dizer no ecrã que ganham. Mudar a ordem só com medição própria |
| P6 | Instruções de follow-up: ficam em campos? | **Sim no MVP**: o Fluxo não distingue tentativa nem resultado |
| P7 | Fechamento nos agentes 01 e 03: esconder ou passar a correr? | **Esconder.** Esses agentes marcam, não fecham vendas |

---

## Como foi verificado

- **Bancada isolada** (cópia das bases, portas 8170-8172, contas fictícias, sem WhatsApp, perfil gravado com o
  mesmo corpo que o ecrã envia). Servidores desligados e cópias apagadas no fim.
- **42 conversas no Playground** por API (`gpt-4o-mini`), 3 por cenário. Três não contam para o campo de
  follow-up (o guião não o gravava; corrigido e repetido).
- **Prompts montados sem IA:** uma marca única em cada campo, em 4 perfis, e verificação de em que fases
  aparece. É isto que quer dizer "não chega".
- **Ler no código** não é o mesmo que testar: onde só houve leitura, está escrito.
- Amostra pequena: 3 em 3 mostra que acontece, não a frequência em produção. Não foi consultada a produção.
- **Fonte externa:** a Anthropic recomenda
  [a solução mais simples e só depois complexidade](https://www.anthropic.com/engineering/building-effective-agents),
  o que apoia esconder em vez de criar. A OpenAI diz que, com instruções em conflito, o
  [GPT-4.1 tende a seguir a que está mais perto do fim](https://developers.openai.com/cookbook/examples/gpt4-1_prompting_guide).
  Nenhuma trata de ecrãs com campos que se contradizem, e o nosso modelo é outro: no nosso teste as regras
  gerais, anunciadas como "prioridade máxima", ganharam mesmo com o Fluxo no fim. A recomendação assenta na
  nossa prova.
- **Alternativas deixadas:** (a) corrigir a gravação de todos os campos: não chega, a prova social continuava
  sem efeito e o produto também; (b) um campo novo por fase (`docs/plans/ai-profile-instrucoes-por-fase.md`):
  contraria a regra aceite e aumenta a confusão; esse plano deve ser marcado como ultrapassado.
- **Como saberemos que errámos:** se depois da F1 houver um preço errado ou um `[link]` em 9 conversas, a
  causa não era só o que o agente recebe e passa a ser preciso travão em código para o preço.

## Visto de passagem

- O follow-up escreveu "A Dra. Maria tem horário…" ao cliente (2 em 6): é um exemplo do texto interno. Entra
  na F1.
- O follow-up propõe horas que ninguém lhe deu. Para a bancada (ciclo 12).
- A disponibilidade da profissional só chega à fase de Agendamento. Para a bancada.
- O guião `montar.py` da bancada não grava as 7 instruções de follow-up. Corrigir antes do ciclo 12.

## Registo técnico

`EX` = `backend-executors/app/`, `CRM` = `backend-crm/`, `FE` = `frontend-crm/src/`. Cenários `S…` são os
desta sessão; "marcas" = prompts montados.

| # | Prova |
|---|---|
| 1 | marcas: só o prompt da Mãe · `EX services/decision_engine.py:2208-2229` (a descrição só serve se `offer_pack` vier vazio; o ecrã envia-o sempre, `FE services/api.ts:1596-1642`), `:4462-4479`, `:4772-4787` · S3 0 em 3, S9b 3 em 3 |
| 2 | `FE services/api.ts:1636-1641` · API: `offer_pack.items` desaparece ao gravar · S4a e S4b `[link…]` 6 em 6, S4c 3 em 3 · `EX runners/whatsapp.py:202-276`: no envio real o `[link]` só é trocado se houver link; o Playground não passa por aqui |
| 3, 4 | marcas: só Apresentação · `EX decision_engine.py:4383-4384` · S1, S2 |
| 5 | marcas: só Mãe · `EX decision_engine.py:2889`, `:3100` |
| 6-9 | marcas: nenhuma fase · gaps G05-G07 (6 e 9 provados a 26/11) · S5a, S5b |
| 7, 8 | com a coluna preenchida e `presentation_variant=scheduler`, não entram: `EX decision_engine.py:4088-4112`; o ecrã grava `scheduler` em exploratório (`FE services/api.ts:1674-1676`) |
| 10 | marcas: nenhuma fase |
| 11 | `FE services/api.ts:1613` · `CRM services/qualification_guardrails.py:111-126` · `CRM services/qualification_state.py:81-120` |
| 12 | `CRM services/qualification_guardrails.py:72-77`: a função que a lê não é chamada |
| 13 | `FE services/api.ts:1614` · `EX decision_engine.py:6953` |
| 14 | `EX decision_engine.py:2256` · G43 · S3 |
| 15-17 | inventário dos envios; G11 |
| 19 | marcas: todas as fases · `EX decision_engine.py:1741-1745` · S8b · `FE components/agente/CamadaIdentidade.tsx:437-441` |
| 20 | marcas: chegam ao follow-up da sua variante · S7 · `CRM services/followup_state.py:421` (objetivo "reengage") |
| 21 | `EX decision_engine.py:6225-6238` |
| 22 | `EX services/handoff_policy.py:30-40` · `FE CamadaIdentidade.tsx:479`, `:692` |
| 23, 24 | `FE CamadaIdentidade.tsx:598-615`, `:557-567`; `CamadaQualificacao.tsx:1198` |
| 25 | `FE pages/AiProfile.tsx:238-245` |
| 26 | `FE types/agente.ts:1067-1079`; `components/agente/CamadaConhecimento.tsx:1488` |
| V1 | marcas: 3A e 3B em nenhum prompt · M14 |
| V2 | `EX decision_engine.py:5550-5599` · S6 |
| V3, V5, V8 | motor chamado diretamente: `EX decision_engine.py:690-707`, `:847`, `:889` · `EX runners/whatsapp.py:355-396` |
| V4 | `EX decision_engine.py:1180` (`_collect_intent_triggers_for_lead_phase`) · S4b |
| V6 | G45 `EX runners/whatsapp.py:1042-1064`; G46 `:370-396`; G48 `CRM routes/executor.py:980` |
| V9 | `FE components/agente/CamadaFluxoVenda.tsx:1930-1933` · captura 3 |
| "Dra. Maria" | `EX decision_engine.py:1564` |
