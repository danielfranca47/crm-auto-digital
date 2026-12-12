# Diagnóstico de agentes — melhorias futuras

Itens deixados de fora da implementação `feat-documentacao-diagnostico-agentes.md` (graduada em
16/11/2026). Triagem: o utilizador pediu para não decidir item a item — todos ficam com
`Prioridade: por definir`, para a revisão com `/statusplans`.

## M1 — Follow-up de carrinho abandonado arranca com qualquer link
**Prioridade: por definir**
**Estado atual:** `routes/executor.py` arranca o carrinho abandonado quando a resposta contém "http".
**O que construir:** usar o sinal `checkout_sent` ou o domínio do checkout configurado.

## M2 — Prompts contraditórios sobre o link de pagamento
**Prioridade: por definir**
**Estado atual:** em `decision_engine.py`, a validação exige "URL real" e a apresentação aceita "real ou
placeholder". Relacionado com `motor-llm-otimizacoes.md` M5.
**O que construir:** uma regra única sobre o link de pagamento nas duas Filhas.

## M3 — Modo do Agente 01 lido de duas formas
**Prioridade: por definir**
**Estado atual:** o executor passa `sdr_scheduler` a `consultivo` com `human_in_loop`/`requires_handoff`;
o orquestrador do CRM não faz essa normalização.
**O que construir:** uma só normalização do modo, partilhada pelos dois serviços.

## M4 — Promessas da página Tipos de Agentes sem código
**Prioridade: por definir**
**Estado atual:** a página promete Calendly, PagSeguro, multicanal, upsell, NPS e renovação de pacote, que
o código não faz (ver "prometido vs. código" em `docs/architecture/agentes/`).
**O que construir:** decidir se a página muda ou se cada promessa vira item de produto (candidato a
`docs/discovery/`).

## M5 — Onboarding sem conversas de referência
**Prioridade: por definir**
**Estado atual:** as skills `diagnosticar-agente` e `configuracao-personalizada` partem de conversas reais,
prints ou de um prompt do comportamento desejado.
**O que construir:** um modo de entrevista ao dono do negócio que gere o comportamento esperado e os
cenários da bancada (candidato a `docs/discovery/`).

## M6 — A exportação do agente não leva a Base de Conhecimento
**Prioridade: por definir**
**Estado atual:** `AgentExportImportPanel.tsx` exporta o AI Profile e, se se escolher, o treinamento
(`playground_training_items`). A Base de Conhecimento (`/api/knowledge`: itens, informações do negócio,
mídias) fica de fora, e na entrega a um cliente novo tem de ser refeita à mão.
**O que construir:** uma opção "com Base de Conhecimento" na exportação e na importação, com as mídias.

## M7 — Mudar o tipo de agente deixa as instruções do agente antigo
**Prioridade: MÉDIA** (o agente entregue ao cliente fica com duas ordens contrárias no prompt: o preset
diz uma coisa e o texto das instruções diz outra — e nada avisa)
**Medição (11/12/2026, conta local `user_id` 2, ambiente local):** a conta estava em `closer_agressivo`/`direto`
e tinha em `custom_instructions` "Você é Fidele, colaborador(a) da Quem Sabe Mais, atuando como
Vendedor Direto". Ao mudar o preset para o Agente 01 (`sdr_padrao`/`sdr_scheduler`) por
`PUT /ai-profiles/me`, o texto ficou igual — a descrever um vendedor que fecha, num agente cujo desenho
proíbe o bot de fechar (`_enforce_scheduling_agent_no_closing`).
**Estado atual:** `_META_PROMPTER_FIELDS` (`backend-core/app/api/ai_profiles.py:382`) é
`{"niche", "target_audience", "tone_of_voice", "offer_description"}`. `template_key` e `agent_mode` não
estão lá, por isso a edição do preset não dispara `_trigger_meta_prompter_bg` e as instruções não são
regeradas. O `custom_instructions` é global: `_build_custom_instructions_block` entra em 7 dos 8
builders de Filha (todos menos a Recepção; não entra na Mãe), e por isso a contradição viaja por quase
todas as fases.
**O que construir:** decidir entre regerar as instruções quando o preset muda (acrescentar `template_key`
e `agent_mode` aos campos que disparam o meta-prompter) ou avisar no ecrã que as instruções continuam a
descrever o agente anterior e precisam de revisão. A segunda é mais barata e não reescreve texto que o
cliente possa ter afinado à mão. Relacionado com `ai-profile-instrucoes-por-fase.md` (instruções por fase)
e com `central-ajuda-usuario.md` (descoberta do `custom_instructions`).
