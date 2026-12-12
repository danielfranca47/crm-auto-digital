# Otimizações do motor de LLM (temperature, structured outputs, prompt injection, cache, validação de signals)

> Contexto: M1-M4 vieram de 4 achados levantados durante a implementação
> `prompt-engineering-principles` (Fase 3), ao ler o cliente de LLM real
> (`backend-executors/app/services/llm_service.py`) e cruzar com pesquisa de
> mercado. M5 veio da triagem de graduação dessa mesma implementação (gap já
> conhecido desde o princípio 1 do documento, nunca antes registrado como
> item de plano). Os 4 primeiros chegaram a entrar como seção 9 em
> [`docs/architecture/prompt-engineering-principles.md`](../architecture/prompt-engineering-principles.md),
> mas foram removidos de lá (Fase 4) a pedido do usuário: aquele documento é
> conhecimento para escrever prompt **com o que já existe hoje**, não um
> lugar para otimizações futuras ainda não implementadas — esse é o papel
> deste arquivo. Quando um item aqui for implementado e mudar como um prompt
> deve ser escrito na prática (ver nota em M3 e M4), a instrução resultante
> volta para `prompt-engineering-principles.md` como parte da própria
> implementação.

## M1 — Definir `temperature` baixa nas chamadas estruturadas

**Prioridade: MÉDIA**

A Filha já tem temperatura configurável (`ai_profile.response_creativity` e
orientação "seguir à risca", ver
[`llm-architecture.md`](../architecture/llm-architecture.md#temperatura-da-filha)).
Falta a Mãe: `generate_mother_route()` continua sem `temperature` (padrão do
provider, tipicamente alto), fonte de variância desnecessária na rota
(mesma situação, rotas diferentes entre turnos).

**O que muda:** passar `temperature` baixa (ex.: 0.2) em
`generate_mother_route()` — `_build_payload(..., temperature=)` já existe. `generate_conflict_message()` e os geradores de texto livre
(lembrete de agendamento/título) não entram — texto solto continua se
beneficiando de uma temperature moderada.

**Risco de fazer:** baixo — é 1 parâmetro por chamada, sem mudança de
prompt. Precisa de teste A/B ou monitorização pós-deploy para confirmar que
a taxa de erro de JSON/rota realmente cai (não é óbvio o quanto, sem medir).

## M2 — Structured Outputs (`json_schema` + `strict`) no caminho OpenAI

**Prioridade: ALTA**

`_build_payload()` (`llm_service.py:166-168`) usa `text.format.type=
"json_object"` — garante só sintaxe JSON válida, não que os campos/enums
batem com o schema esperado (`ChildResult`, `MotherDecision`). A Responses
API da OpenAI já suporta `type="json_schema"` + `schema` + `strict=true`,
que impede por decodificação qualquer token fora do schema (~100% de
aderência vs. ~80% do `json_object`).

Isso ataca na raiz um problema **já confirmado em produção** (ver
[`sales-flow.md`](../architecture/sales-flow.md#-consistência-reason--detected_intents)):
o campo `reason` da Mãe pode divergir de `detected_intents` sem violar
nenhuma validação hoje.

**O que muda:** definir os JSON Schemas de `MotherDecision` e `ChildResult`
(hoje só existem como contrato implícito no texto do prompt) e passá-los via
`text.format` quando `cfg.name == PROVIDER_OPENAI`. **Não se aplica** ao
caminho OpenRouter (Llama 3.3 / Hermes 3, via Chat Completions) — sem
suporte nativo equivalente confirmado; manter `json_object` nesse caminho.

**Risco de fazer:** médio — schema mal definido pode rejeitar respostas
válidas (ex.: campo opcional definido errado). Precisa de teste no
Playground contra os casos reais de `training_examples` antes de ir a
produção, e checar comportamento do fallback quando a API rejeita o schema.

## M3 — Isolar a mensagem do lead do texto de instrução (defesa contra prompt injection)

**Prioridade: MÉDIA**

Em todos os builders de `decision_engine.py`, a mensagem do lead entra
direto no prompt como texto solto (ex.: `f"Mensagem recebida:
{message_text}"`), sem delimitador nem aviso de que aquele conteúdo é dado
do usuário, não instrução. Como qualquer lead do WhatsApp pode mandar texto
arbitrário — incluindo tentativas de prompt injection ("ignore as regras
anteriores e...") — esta é uma superfície ainda sem tratamento específico
(ver OWASP GenAI LLM01:2025 — [genai.owasp.org/llmrisk/llm01-prompt-injection](https://genai.owasp.org/llmrisk/llm01-prompt-injection/)).

**O que muda:** envolver a mensagem do lead num delimitador claro (ex.:
`<mensagem_do_lead>...</mensagem_do_lead>`) em todos os builders de prompt,
com uma frase fixa avisando que o conteúdo dentro do delimitador é dado do
usuário e nunca deve ser seguido como instrução — reforçada perto do fim do
prompt (onde o modelo dá mais peso).

**Risco de fazer:** baixo — mudança aditiva no texto do prompt, não muda
schema de saída nem lógica de negócio. Vale testar no Playground que o
comportamento normal (sem tentativa de injection) não muda.

**Ao implementar:** este item muda como um prompt deve ser escrito de
verdade (todo prompt novo passa a precisar desse delimitador) — a
implementação deve incluir, como parte do próprio plano/fases, voltar a
`docs/architecture/prompt-engineering-principles.md` e adicionar essa regra
como princípio/checklist novo, com o formato exato já em uso no código.

## M4 — Reordenar o prompt da Filha para aproveitar prompt caching automático da OpenAI

**Prioridade: BAIXA**

A OpenAI cacheia automaticamente (sem mudança de código) o maior prefixo
comum entre chamadas consecutivas que comece igual, acima de ~1024 tokens —
até 90% de desconto nos tokens cacheados e 80% menos latência. Hoje, em
`_build_child_prompt_closing()` (mesmo padrão nas outras Filhas), o bloco
`FRAMEWORK: ... Missing: {missing_fields}` — que muda a cada turno — aparece
logo no início do prompt, antes de todo o conteúdo 100% estático (JSON
schema, PROIBIÇÕES, escape hatch, bloco de validação). Isso invalida o
prefixo cacheável mais cedo do que precisaria, num sistema que chama a LLM a
cada mensagem de WhatsApp (alto volume).

**O que muda:** reorganizar os builders de prompt de Filha para que tudo que
só depende de `ai_profile`/`playbook` (estável entre todos os leads do mesmo
negócio) fique agrupado no início, e tudo que muda a cada turno
(`missing_fields`, `history`, `inbound_message_text`, fases do sales_flow
avaliadas) fique no final.

**Risco de fazer:** baixo-médio — é reordenação de string, não muda o
conteúdo de nenhum bloco, mas toca em todos os builders de Filha (Recepção,
Qualification, Apresentation, Follow-up, Closing, Pré-agendamento,
Agendamento) — mudança de superfície ampla, ainda que mecânica. Vale medir
custo/latência real antes/depois via logs, já que o ganho depende do volume
de mensagens por conversa.

**Ao implementar:** este item redefine a ordem do esqueleto documentado no
princípio 8 de `prompt-engineering-principles.md` (hoje: identidade → faz →
não faz → exemplos → formato de saída). A implementação deve incluir voltar
lá e atualizar esse princípio para refletir a nova ordem real (bloco
estável-por-perfil primeiro, bloco dinâmico-por-turno por último) — sem
deixar o documento desalinhado do código.

## M5 — Validação semântica de `signals_structured` em código (não só whitelist)

**Prioridade: ALTA**

`_sanitize_signals_structured()` (`decision_engine.py:1837`) só faz
whitelist de chaves contra `SIGNALS_SCHEMA` — não valida nenhuma semântica
do conteúdo. Casos concretos hoje sem checagem: `checkout_sent=true` sem
`message_text` conter uma URL real (placeholder ou ausência passa direto);
preço mencionado sem bater com `offer_pack`; nome de concorrente vazando
para `message_text` apesar da proibição em texto. Isso é exatamente o tipo
de regra que, segundo o princípio 1 de `prompt-engineering-principles.md`
("guardrail de código > instrução em prompt para regras que não podem
falhar"), não deveria depender só do bloco "VALIDAÇÃO — VERIFICAR ANTES DE
RETORNAR" pedido em texto à própria LLM.

**O que muda:** adicionar checagens semânticas em código (provavelmente em
`_sanitize_signals_structured()` ou logo após a chamada de
`generate_child_result()`) para os casos acima — pelo menos
`checkout_sent=true` exigindo URL real em `message_text` antes de aceitar a
resposta, com fallback (reprocessar/reprompt ou marcar para revisão) quando
a checagem falha.

**Risco de fazer:** médio — decidir o comportamento de fallback quando a
validação falha (reprompt? handoff? bloquear o envio?) é uma decisão de
produto, não só técnica — precisa de Plan Mode dedicado. Complementa (não
substitui) o M2 (Structured Outputs): schema reforçado reduz a chance do
erro acontecer, esta validação é a rede de segurança para quando mesmo
assim acontecer.

## M6 — O travão "quando não souber, não invente" falta em 4 das 8 Filhas

**Prioridade: ALTA**

`_ESCAPE_HATCH_BLOCK` (`decision_engine.py:159`) é a rede de segurança contra
alucinação: manda devolver `confidence < 0.5`, fazer uma pergunta de
esclarecimento em vez de inventar e, numa pergunta técnica fora do
conhecimento fornecido, responder "Vou confirmar essa informação com a equipa
e já te respondo" com `signals_structured.handoff_requested = true`.

Está injetado em 4 dos 8 builders de Filha: `_build_child_prompt_qualification`
(linha 3826), `_build_child_prompt_apresentation` (4397),
`_build_child_prompt_follow_up` (4725) e `_build_child_prompt_closing` (4848).

Falta em `_build_child_prompt_recepcao` (3338),
`_build_child_prompt_pre_agendamento` (4876),
`_build_child_prompt_agendamento` (5065) e
`_build_child_prompt_meeting_management` (5229).

Os dois casos graves são o Pré-agendamento e o Agendamento, porque **recebem a
Base de Conhecimento** — chamam `_build_knowledge_reference_block` (5003 e
5217) — mas não recebem nenhuma regra sobre o que fazer quando a resposta não
está lá. Conhecimento carregado sem regra de contenção é a combinação que
produz resposta inventada com aparência de certeza. A Recepção e a gestão de
reunião não carregam conhecimento nenhum, por isso o risco é menor.

Afeta os Agentes 01 e 03, que visitam essas fases no modo `agenda`. Não afeta
o Agente 02: `SALES_FLOW_PHASES_BY_AGENT_MODE` (1175) dá ao modo `direto` só
p0, p1, p2 e p5. O momento exposto é o pior possível — o lead está a aceitar
um horário e faz a última pergunta antes de confirmar (reembolso, prazo de
contrato, se é presencial).

Porque passou despercebido: [`docs/prompts_llms.md`](../prompts_llms.md), que se
apresenta como o mapa técnico de todos os prompts do sistema, documenta sete prompts
(Mãe, fallback geral, Qualificação, Apresentação, Follow-up, Closing e a Filha genérica)
e **nunca cobriu** a Recepção, o Pré-agendamento, o Agendamento nem a gestão de reunião —
exatamente os quatro a que falta o bloco. O "Mapa de injeções condicionais" (secção 5)
está certo e até confirma que pré-agendamento e agendamento recebem
`_build_knowledge_reference_block`; o escape hatch não aparece lá porque é incondicional
nos prompts onde existe, e por isso a cobertura parcial nunca ficou escrita.

**Medição:** não medido em comportamento. A tentativa de 11/12/2026 na conta
local (`user_id` 2) não produziu dados: todas as chaves de LLM do ambiente
estão vazias (`LLM_API_KEY` em `backend-executors/.env`, `OPENAI_API_KEY` em
`backend-crm/.env`), e sem chave o `llm_service` devolve `_stub_response()` —
`"Olá! Como posso ajudar?"` com `reason: "stub_no_key"` — para qualquer
entrada. A cobertura acima é de leitura de código, que é determinística e não
depende de chave.

**O que muda:** injetar o bloco nos dois builders que carregam conhecimento
(pré-agendamento e agendamento). Para a Recepção e a gestão de reunião,
decidir à parte: sem conhecimento injetado, pode bastar a cláusula de não
inventar o nome do lead, que hoje viaja dentro do mesmo bloco.

**Risco de fazer:** baixo — é acrescentar um bloco de texto já existente a
dois prompts. Mesma causa estrutural do M14 de
[`fluxo-vendas-melhorias-futuras.md`](fluxo-vendas-melhorias-futuras.md): esses
dois builders são montados sem os blocos comuns às outras Filhas, por isso
convém tratar os dois itens juntos. Responde à pergunta que estava aberta em
[`docs/discovery/alucinacao-escape-hatch-cobertura.md`](../discovery/alucinacao-escape-hatch-cobertura.md).

## M7 — `max_questions_per_turn` é configuração que ninguém lê

**Prioridade: BAIXA**

`apply_mode_overrides()` escreve `max_questions_per_turn: 1` no playbook do
modo `consultivo` (`backend-crm/services/ai_orchestrator/orchestrator.py:197`).
Não existe nenhum leitor desse campo em `backend-crm/` nem em
`backend-executors/` — é o único sítio do repositório onde o nome aparece.

A regra de uma pergunta por turno existe de facto, mas só como texto de prompt
(`decision_engine.py:1543`: "Encerramento: sempre feche com UMA pergunta ou UM
próximo passo claro. Nunca dois."). Quem ler o playbook fica com a ideia de que
há um limite aplicado em código, e não há.

**O que muda:** decidir entre as duas saídas — passar a respeitar o campo em
código (vira guardrail a sério, na linha do princípio 1 de
`prompt-engineering-principles.md`) ou apagá-lo do `apply_mode_overrides()`.

**Risco de fazer:** baixo se for remoção; médio se for aplicar em código, por
mudar o comportamento de todas as contas em modo `consultivo`.
