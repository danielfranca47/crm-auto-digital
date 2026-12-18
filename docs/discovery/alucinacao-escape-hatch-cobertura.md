# Cobertura e medição da regra "admitir que não sabe"

**Status:** Levantado
**Origem:** `levantamentos/2026-09-23-busca-vetorial-gemini.txt` — recomendação do Gemini: obrigar o agente a admitir desconhecimento; relato do utilizador: "às vezes, sim, ele alucina"
**Meta ligada:** M2 — O agente responde certo e não perde leads
**Área do sistema:** backend-executors (decision_engine), backend-crm (registo de handoff)

---

## Pergunta a responder

Temos forma de saber quando o agente **inventou** uma resposta?

As outras duas metades da pergunta original ficaram respondidas (18/12/2026) e estão
fechadas em baixo: a regra não estava em todas as fases, e não havia rasto de quando o
agente pedia ajuda à equipa. Ambas corrigidas.

## O que já se sabe

- A regra existe: `_ESCAPE_HATCH_BLOCK` (`decision_engine.py:159`) manda devolver
  `confidence < 0.5`, perguntar em vez de inventar, e em perguntas técnicas fora do
  conhecimento dizer "Vou confirmar essa informação com a equipa" com
  `handoff_requested = true`.
- **Cobertura — respondido e corrigido (18/12/2026).** Estava em 4 dos 8 builders de Filha;
  faltava nos dois que mais importavam, pré-agendamento e agendamento, que carregam a Base
  de Conhecimento sem regra de contenção. O bloco passou a ser injetado nos dois, com uma
  ressalva que exclui horários e datas (vêm da agenda, não do conhecimento). Continua de
  fora na Recepção e na gestão de reunião, que não carregam conhecimento nenhum — decisão
  deliberada, registada em `docs/plans/motor-llm-otimizacoes.md` M6. Cobertura atual por
  Filha: `docs/architecture/prompt-engineering-principles.md` §6.
- **Rasto de "pediu ajuda" — respondido e corrigido (18/12/2026).** Era o buraco maior:
  `signals_structured.handoff_requested` não era lido por ninguém, por isso o agente
  prometia confirmar com a equipa e a equipa nunca sabia. Agora
  `handoff_policy.notify_signalled_handoff()` grava uma linha em `prospection_logs`
  (`action = 'handoff_requested'`, com `reason = "ai_unsure"`) e cria um aviso ao dono
  (`notifications`, tipo `handoff_other`, "A IA não soube responder e prometeu confirmar
  consigo"). Ou seja: **quantas vezes o escape hatch dispara é agora contável**, por conta
  e por lead, sem precisar de painel novo.
- Também há regras "NUNCA prometa descontos… não presentes em knowledge_items"
  (`decision_engine.py:3829`, `4396`, `4726`, `4851`).
- **Medir invenção: resolvido como método (18/12/2026).** A bateria no Playground com cenários
  cuja resposta é *deliberadamente* retirada da base deteta invenção de forma fiável e barata —
  reproduziu-a à primeira, duas corridas, duas políticas de reembolso opostas, uma com
  `confidence = 1.0`. Exige a chave de LLM a funcionar (atenção ao `LLM_API_BASE`: tem de ser o
  endpoint completo, `https://api.openai.com/v1/responses`, senão tudo cai em handoff silencioso).
  O resultado está em `docs/plans/motor-llm-otimizacoes.md` M6 e M8.
- **Continua em aberto:** detetar invenção *em produção, depois do facto* — os casos reais em
  que o agente inventou sem sinalizar nada não deixam rasto nenhum, e nenhuma das correções
  acima os apanha. A `confidence` devolvida não serve de alarme: nos casos medidos foi 0.9 e
  1.0 precisamente quando a resposta era inventada. Exige ou amostragem de conversas reais
  (leitura autorizada pelo utilizador — ver `_guia-discovery.md`, Passo 3) ou um segundo modelo
  a avaliar a resposta contra o conhecimento carregado, antes do envio.
- Risco a vigiar na direção oposta: o travão disparar **demais**, quando a informação existe
  mas não foi carregada naquela fase (ver `conhecimento-fora-fase-apresentacao.md` e
  `docs/architecture/knowledge-base.md` — as categorias órfãs foram resolvidas a 27/09/2026).
