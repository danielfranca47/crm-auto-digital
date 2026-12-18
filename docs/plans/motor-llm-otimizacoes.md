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

## M6 — O travão "quando não souber, não invente" falta na Recepção e na gestão de reunião

**Prioridade: BAIXA**

`_ESCAPE_HATCH_BLOCK` (`decision_engine.py:159`) está hoje nas seis Filhas que carregam a
Base de Conhecimento. Falta em `_build_child_prompt_recepcao` (3347) e
`_build_child_prompt_meeting_management` (5242) — as duas que **não** carregam conhecimento
nenhum, e por isso o risco de inventar é bem menor.

Ficaram de fora deliberadamente ao corrigir as fases de agendamento (18/12/2026):

- **Recepção:** tem um esqueleto fixo cujo "O QUE VOCÊ NÃO FAZ" já a proíbe de responder ao
  pedido comercial — ela só o regista em `pending_commercial_text` e devolve a saudação.
  Acrescentar "se não souber, prometa confirmar com a equipa" arrisca contradizer isso
  (princípio 7 de [`prompt-engineering-principles.md`](../architecture/prompt-engineering-principles.md)):
  a Recepção não deve prometer coisa nenhuma, deve passar o assunto adiante.
- **Gestão de reunião:** prompt de um lead com reunião confirmada e bot desativado. O âmbito
  é cancelar/remarcar; fora disso já encaminha.

**O que decidir, se for pegado:** o bloco faz duas coisas no mesmo texto — o travão de
invenção e a cláusula de não inventar o nome do lead. Para estas duas Filhas pode bastar a
segunda. Separar `_ESCAPE_HATCH_BLOCK` em duas constantes resolveria isso sem tocar nos
prompts que hoje recebem as duas.

**Risco de fazer:** médio, apesar de ser só texto — o risco não é técnico, é de contradição
com instruções já presentes nesses dois prompts. Exige reler o prompt final inteiro de cada
um, não só o bloco novo.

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
