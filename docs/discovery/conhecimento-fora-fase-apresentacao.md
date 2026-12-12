# Perguntas do lead fora da fase de apresentação

**Status:** Levantado
**Origem:** `levantamentos/2026-09-23-busca-vetorial-gemini.txt` — relato do utilizador: "às vezes pergunto uma informação, ele não responde"
**Meta ligada:** M2 — O agente responde certo e não perde leads
**Área do sistema:** backend-executors (decision_engine — prompt da Mãe e das filhas)

---

## Pergunta a responder

Quando o lead faz uma pergunta (preço, garantia, como funciona) nas fases de
qualificação ou fecho, o agente responde com o conhecimento cadastrado — ou cai no
"vou confirmar com a equipa" por não ter a FAQ disponível?

## O que já se sabe

- **Verificado a 11/12/2026 (leitura de código): a qualificação e o fecho já recebem a
  Base de Conhecimento.** `_build_child_prompt_qualification`
  (`decision_engine.py:3847`) e `_build_child_prompt_closing` (`4868`) chamam
  `_build_knowledge_reference_block`, além do `business_info`. Na qualificação só ficam
  de fora as categorias de preço e oferta comercial
  (`_QUALIFICATION_WITHHELD_CATEGORIES`, 1302: `service_pricing_table`, `price_policy`,
  `active_promotion`, `urgency_offer`, `payment_policy`, `commercial_objections`) — e
  mesmo essas entram quando o operador põe `qualification_price_disclosure` em
  `"on_request"` (`_qualification_price_disclosure`, 1345).
- A Mãe também já não precisa de desviar para apresentação: a PRIORIDADE 1B (3268) manda
  uma pergunta direta para `qualification` com `next_action_hint = "reply"`, com a ordem
  expressa de a Filha responder antes de qualificar ("NUNCA ignore uma pergunta direta do
  lead").
- **O que resta em aberto é a primeira mensagem de cada lead.**
  `_enforce_greeting_first` (5529) força a rota para `recepcao` sempre que o bot nunca
  respondeu ainda (`outbound_count == 0`), olhando só para o histórico e **nunca para o
  conteúdo** da mensagem — mesmo que ela traga uma pergunta a sério. A Filha da Recepção
  não recebe `business_info`, nem Base de Conhecimento, nem o bloco "quando não souber".
- Existe compensação: a Filha da Recepção extrai a parte não-social para
  `pending_commercial_text` e o sistema reenfileira esse pedaço como nova mensagem
  inbound (6349-6362), para o ciclo seguinte correr a Mãe sem overrides de rota. Ou seja,
  a pergunta deve ser respondida numa segunda mensagem. Mas isso depende de a Filha
  preencher o campo — há teste em `test_recepcao_pending_commercial_extraction.py`.
- **Hipótese, não confirmada:** falta medir com que frequência a pergunta da primeira
  mensagem se perde na prática.
  Leitura de conversas reais de produção autorizada pelo utilizador (ver
  `_guia-discovery.md`, Passo 3): contar respostas "vou confirmar com a equipa" nas
  fases de qualificação e fecho e verificar se a resposta estava na base.
