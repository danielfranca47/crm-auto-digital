# Cobertura e medição da regra "admitir que não sabe"

**Status:** Levantado
**Origem:** `levantamentos/2026-09-23-busca-vetorial-gemini.txt` — recomendação do Gemini: obrigar o agente a admitir desconhecimento; relato do utilizador: "às vezes, sim, ele alucina"
**Meta ligada:** M2 — O agente responde certo e não perde leads
**Área do sistema:** backend-executors (decision_engine), backend-crm (registo de handoff)

---

## Pergunta a responder

Temos forma de saber quando o agente inventou uma resposta, ou quando pediu ajuda à
equipa em vez de inventar?

A outra metade da pergunta original — se a regra está em todas as fases — ficou respondida:
não está. Ver "O que já se sabe" e `docs/plans/motor-llm-otimizacoes.md` M6.

## O que já se sabe

- A regra existe: `_ESCAPE_HATCH_BLOCK` (`decision_engine.py:159`) manda devolver
  `confidence < 0.5`, perguntar em vez de inventar, e em perguntas técnicas fora do
  conhecimento dizer "Vou confirmar essa informação com a equipa" com
  `handoff_requested = true`.
- **Cobertura verificada (11/12/2026, leitura de código):** está em 4 dos 8 builders de
  Filha — qualificação (`decision_engine.py:3826`), apresentação (`4397`), follow-up
  (`4725`) e fecho (`4848`). Falta na recepção (`_build_child_prompt_recepcao`, 3338), no
  pré-agendamento (4876), no agendamento (5065) e na gestão de reunião (5229).
  Pré-agendamento e agendamento são o caso grave, porque carregam a Base de Conhecimento
  (`_build_knowledge_reference_block`, 5003 e 5217) sem a regra de contenção. Afeta os
  Agentes 01 e 03; o modo `direto` não visita essas fases
  (`SALES_FLOW_PHASES_BY_AGENT_MODE`, 1175). Item de plano:
  `docs/plans/motor-llm-otimizacoes.md` M6.
- Também há regras "NUNCA prometa descontos… não presentes em knowledge_items"
  (`decision_engine.py:3820`, `4387`, `4717`).
- Medição possível com conversas reais de produção (leitura autorizada pelo
  utilizador — ver `_guia-discovery.md`, Passo 3). O Playground local não serve para isto
  sem chave de LLM: sem `LLM_API_KEY` em `backend-executors/.env`, o `llm_service`
  devolve `_stub_response()` ("Olá! Como posso ajudar?", `reason: "stub_no_key"`) para
  qualquer entrada.
- **Não se sabe** se há métrica/painel de quantas vezes o escape hatch dispara, nem
  forma de detetar alucinação depois do facto. Há também o risco de ele disparar
  **demais** quando a informação existe mas não foi carregada na fase (ver
  `conhecimento-fora-fase-apresentacao.md` e
  `docs/architecture/knowledge-base.md` (resolvido pela correção das categorias órfãs, 27/09/2026)).
