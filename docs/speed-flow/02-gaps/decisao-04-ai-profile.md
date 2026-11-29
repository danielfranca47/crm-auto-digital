# Decisão 04 · Perguntas da análise do AI Profile + Fluxo de Venda

Decidida pelo agente consultor a 29/11/2026, com uma revisão crítica (5 pontos aceites, 1 recusado em
parte). Substitui a ordem da [decisão 03](decisao-03-ordem-apos-inventario.md). Caso completo:
`C:\projetos\modelos-agents\briefings\2026-11-29-perguntas-ai-profile-fluxo-venda.md` (sem commit); sessão
`17c00e72-0e55-4c4c-9c51-f4ec909e3671`. Documento decidido:
[análise e plano F1-F6](../03-plano/ai-profile-fluxo-de-venda.md).

**Estado: o plano F1-F6, com estes ajustes, espera a aprovação do utilizador.** Nenhum código antes disso.

## Respostas

| # | Decisão |
|---|---|
| P1 | F1 antes da bancada, num ramo que parte do G44. O V1 e o score (F3) também antes da bancada |
| P2 | Sem link guardado: o agente diz que uma pessoa vai enviar o link e **continua a conversa**; o contacto fica marcado no CRM. Sem aviso por WhatsApp e sem transferir. O travão contra `[link]` fica numa parte do código por onde o Playground também passa |
| P3 | Esconder **e** desligar o travão do score juntos, na F3, antes da bancada. Só desce se o plano da F3 provar que o travão nunca bloqueia |
| P4 | Abertura passa para o Fluxo, também a de quem foi abordado; antes, confirmar que o programa local não lê o campo. Se cair, os "?" dizem que se usa o texto padrão |
| P5 | Não mudar quem ganha no MVP. Tirar falas das regras gerais é alteração de dados: "sim" conta a conta |
| P6 | Instruções de follow-up ficam em campos |
| P7 | Esconder o Fechamento nos agentes 01 e 03; o V4 só interessa ao agente 02 |

## Ajustes ao plano

1. F1 depois do G44.
2. Score: esconder e desligar na mesma fase (F3).
3. O "esconder" que estava na fase 1 da agenda passa para a F2, com o corte no backend das 3 tarefas do
   pós-compra.
4. Agente 02 sem link: só um aviso, não bloqueia a ativação.

## Ordem

| # | Trabalho | Cai se faltar tempo? |
|---|---|---|
| 0 | Aprovar este plano (fecha o entregável 1) | Não |
| 1 | Opt-out: envio real + "sim" (utilizador) | Não trava o resto |
| 2 | G44 + G45a | O G45a cai primeiro |
| 3 | F1 | Não |
| 4 | Atalho de transferência | Não |
| 5 | F3: V1 + score | O V1 cai antes do score |
| 6 | Bancada dos 3 agentes, com o `montar.py` corrigido antes | Não |
| | **Fim da semana** | |
| 7 | F2 + "esconder" vindo da agenda | Só algumas explicações |
| 8 | Agenda: fase 1 (destino + fuso), depois o resto | Fase 1 e F2 obrigatórias antes do 1.º cliente |
| 9 | F4 | O G46 e o G48 |
| 10 | V4 | Cai |
| 11 | F5 | O passo da abertura |
| 12 | Resto da transferência para humano | Cai |
| 13 | F6 | Cai cedo |
| 14 | Texto por preencher (C) | Cai primeiro |

**Risco da semana:** se a bancada ficar em risco, sai primeiro o G45a e depois o V1; a bancada do agente 03
corre então com a limitação escrita.

## O que o utilizador aprova antes do código de cada fase

- **F1:** todas as contas passam a responder de outra maneira, e a regra do P2.
- **F2:** a lista do que se esconde e os textos novos dos "?".
- **F3:** desligar o travão do score, com a contagem das contas afetadas à frente.
- **F4:** blocos de Mensagem e Mídia saem uma vez por contacto, por omissão.
- **F5:** abertura no Fluxo e os dois campos escondidos.
- **F6:** dados de cada conta, uma a uma.

## Escolhas de negócio (segue-se a primeira até o utilizador dizer outra coisa)

1. Sem link: continuar a conversa · ou transferir logo para uma pessoa.
2. Agentes 01 e 03 não vendem.
3. Blocos saem uma vez por contacto.
4. Tirar as falas das regras gerais, conta a conta · ou deixá-las.
5. Esconder, em vez de corrigir, os campos que não fazem nada.
