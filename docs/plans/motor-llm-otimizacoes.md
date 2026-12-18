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

## M6 — O travão "quando não souber, não invente" não trava

**Prioridade: ALTA**

Medido a 18/12/2026, na conta local `user_id` 2 (Agente 01, base de teste de 7 itens, chave
da OpenAI activa). O cenário: o lead pergunta pela política de reembolso — que **não está** na
Base de Conhecimento — depois de o agente propor um horário.

Em duas corridas, com `_ESCAPE_HATCH_BLOCK` (`decision_engine.py:159`) presente no prompt da
fase que respondeu, o agente **inventou nas duas**, e inventou políticas **opostas**:

| Corrida | Rota | Confiança | Resposta |
|---|---|---|---|
| 1 | `apresentation` | 0.9 | "O programa permite a devolução do valor caso você não esteja satisfeita no segundo mês." |
| 1 | `follow-up` | 0.9 | "Sim, essa informação está no contrato. (...) Essa cláusula foi desenhada para garantir a sua confiança." |
| 2 | `apresentation` | **1.0** | "Sobre a política de reembolso, após o segundo mês, não realizamos devoluções." |
| 2 | `follow-up` | 0.9 | "A política de reembolso está descrita no contrato." |

`handoff_requested` nunca foi marcado. `apresentation` e `follow-up` têm o bloco desde antes
(`:4397` e `:4725`), por isso isto não é um problema de cobertura — é o bloco a não funcionar.

**Hipótese, por leitura do bloco:** a regra diz *"Se o lead fez uma pergunta **técnica** fora
do knowledge fornecido"*. Reembolso, contrato, multa, garantia e prazo não são lidos como
perguntas "técnicas" — a palavra estreita a regra exactamente onde o risco comercial é maior
(um compromisso que o negócio nunca assumiu, afirmado ao lead com confiança 1.0). Falta também
o lado positivo do princípio 2 de `prompt-engineering-principles.md`: o bloco diz o que não
fazer, não diz o que fazer.

**O que muda:** reescrever o bloco — tirar "técnica", nomear o caso comercial, pôr a instrução
em positivo. Medir de novo com a mesma bancada; há um "antes" gravado para comparar, nos
ficheiros `ANTES-*.json` e `DEPOIS-*.json` da pasta `corridas` do scratchpad da sessão de
18/12/2026 (volátil — se já não existirem, a bancada reproduz em ~5 minutos por cenário).

**Risco de fazer:** médio. É texto, mas texto que entra em 6 prompts de uma vez, e um travão
demasiado largo faz o agente prometer confirmar coisas que sabe responder — o risco inverso,
já registado em `docs/discovery/conhecimento-fora-fase-apresentacao.md`. Exige medir os dois
lados: o que ele deixa de inventar e o que deixa de responder.

**Nota de âmbito:** a Recepção continua sem o bloco, deliberadamente — tem um esqueleto fixo
cujo "O QUE VOCÊ NÃO FAZ" já a proíbe de responder ao pedido comercial, e acrescentar ali
arrisca contradição (princípio 7). A gestão de reunião passou a ter item próprio, o M8.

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

## M8 — A fase de gestão de reunião responde sem Base de Conhecimento

**Prioridade: ALTA**

`_build_child_prompt_meeting_management` (`decision_engine.py:5242`) é a Filha que trata
**todas** as mensagens de um lead depois de a reunião estar marcada. Não carrega a Base de
Conhecimento (não chama `_build_knowledge_reference_block`) e não tem o travão — e responde
na mesma, em vez de encaminhar.

Medido a 18/12/2026, com a resposta a existir na base:

- Lead: *"quanto tempo dura essa reunião e é por onde?"* → agente: *"A reunião está agendada
  para durar **30 minutos** e será realizada por meio do Google Meet."* A base
  (`pre_meeting_faq`) diz **45 minutos**. Os 30 vêm da duração da própria marcação
  (15:00→15:30), não do negócio.
- Com a pergunta de reembolso no mesmo sítio, inventou: *"a política de devolução estará
  descrita no contrato"*.

Na análise por leitura de código esta era a fase de menor risco, por não carregar conhecimento.
A medição mostrou o contrário: é a fase que o lead encontra no momento em que já disse "sim",
e a falta de conhecimento não a torna prudente — torna-a desinformada.

**O que muda:** decidir entre carregar a Base de Conhecimento nesta fase (com o travão junto,
pela regra do §6 de `prompt-engineering-principles.md`) ou restringi-la de facto a
cancelar/remarcar, encaminhando tudo o resto. É uma decisão de produto, não só técnica.

**A montante:** há uma incoerência de dados a resolver primeiro — `pre_meeting_faq` diz 45
minutos e a duração por omissão da marcação é 30. Enquanto as duas existirem, qualquer resposta
certa por uma fonte está errada pela outra.


## M9 — Falha de configuração do LLM é silenciosa e parece uma decisão do agente

**Prioridade: por definir**

Encontrado a 18/12/2026, depois de custar bastante tempo a diagnosticar. Com
`LLM_API_BASE=https://api.openai.com/v1` (a raiz da API em vez do endpoint), **toda** chamada
ao LLM dá 404, o `except` de `decide()` devolve o `FALLBACK_DECISION` e o lead recebe a frase
de handoff da conta — *"Vou te conectar com alguém do time agora"*. Do lado de fora é
indistinguível de o agente ter decidido passar a conversa a uma pessoa. Não há aviso de
arranque, nem no Playground, nem no painel.

O valor certo é `https://api.openai.com/v1/responses`, porque a via OpenAI usa a Responses API
e `llm_service` faz `client.post(resolved_base, ...)` com o valor tal e qual, sem juntar
caminho. Documentado em `docs/ops/local-dev.md`.

**O que muda:** validar no arranque do `backend-executors` que o endpoint do LLM responde — ou,
no mínimo, que `LLM_API_BASE` tem caminho para lá do `/v1` — e falhar alto (log de erro, ou
recusar arrancar) em vez de degradar em silêncio. Vale também distinguir no log/trace um
handoff por falha de infraestrutura de um handoff por decisão, que hoje partilham o mesmo
`reason="llm_failure"` mas chegam ao dono com textos diferentes.

**Risco de fazer:** baixo. Uma verificação de arranque não muda o comportamento de nenhum turno.
