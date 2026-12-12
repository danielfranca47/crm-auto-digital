# Plano de Sprint — Agenda do agente Sensi Vitae (bateria PROD07)

> Gerado em 26/10/2026 a partir dos 4 problemas da bateria PROD07 do agente Sensi Vitae.
> **Aparado em 12/12/2026:** 5 dos 6 itens foram feitos e graduados — ficaram só o item C
> (agendamento ler o Fluxo de Venda) e a configuração c14. O detalhe de cada item já feito
> está em `docs/architecture/agenda.md` e `llm-architecture.md`.

**Conta:** Sensi Vitae — produção user_id 4, ai_profile 3 (`Europe/Lisbon`,
`agent_mode=agenda`, `confirm_exact`)

**Já feito e graduado em 26/10/2026:** A (conflito de horário comparado como texto + 409),
A2 (margem entre sessões), B (confirmação gravava proposta antiga), D (saudação pela hora
local), W1 (disponibilidade de duplo sentido) e W2 (temperatura das respostas). As sobras
desses itens estão em `agentes-agenda-melhorias-futuras.md` (M11–M21) e
`cancelamento-reagendamento-melhorias-futuras.md` (M5).

---

## O que falta — item C: o agendamento ignora o Fluxo de Venda

Metade é configuração (c14, abaixo), metade é código: o pré-agendamento e o agendamento não
leem as orientações do Fluxo de Venda, e o roteiro fixo do pré-agendamento compete com as
instruções da conta. Sintomas na PROD07: assume o tipo de massagem, diz que "relaxante só tem
60 min", ignora perguntas múltiplas na mesma mensagem.

**Implementação:** [`fix-agendamento-le-fluxo-de-venda.md`](../implementations/fix-agendamento-le-fluxo-de-venda.md)
(origem: `fluxo-vendas-melhorias-futuras.md` M14, Prioridade ALTA). As três dependências que
tinha — W1, W2 e B — estão todas em `main`, por isso pode arrancar.

### Prompt de início (colar numa conversa nova)

```
Lê CLAUDE.md, docs/implementations/_guia-documentar-implementacao.md e
docs/implementations/fix-agendamento-le-fluxo-de-venda.md (diagnóstico pronto de 26/10/2026;
origem docs/plans/fluxo-vendas-melhorias-futuras.md M14). Antes de mexer em prompts, ler
docs/architecture/prompt-engineering-principles.md, docs/prompts_llms.md e
docs/architecture/sales-flow.md. No Plan Mode, ver em produção (só leitura) que contas têm
blocos em p3a/p3b. Validar com a c14 aplicada na bancada: p-relax-sem-tipo, p-micas,
p-varias-perguntas, p-ruben; regressão p-ricardo, p-cedo-tarde, pos-marcacao.
Toca instruções da IA: só se junta a main com o meu "sim".
```

---

## Configuração c14 (não é implementação — aplicar na conversa principal)

Alterações a `CUSTOM_INSTRUCTIONS` / `INBOUND_OPENER` em
`.claude/agentes/sensi-vitae/gerar_config.py`, como `c14-tipo-perguntas` = c13 + texto.
O paliativo da saudação deixou de ser preciso (o item D entrou em código).

1. **Tipo de massagem — secção própria antes do passo 3** (sai do parágrafo dos horários):
   "MASSAGENS — antes de propor dia e hora, saiba qual massagem o cliente quer. Se disser só
   'relaxante' ou 'massagem', pergunte: 'Prefere a Relaxante Clássica ou a Relaxante Exótica
   (Lomi Lomi)?'. Se pedir 'relaxante de 90 min' (ou 1h30), responda: 'A de 90 min é a
   Relaxante Exótica (Lomi Lomi), 110 €. Pode ser essa?' — a Clássica vai até 1h. Nunca diga
   que a relaxante só tem 60 min." (mantém a tabela de preços e "Exótica = Lomi Lomi").
2. **Várias perguntas na mesma mensagem — exceção em COMO ESCREVER:** "Se o cliente fizer
   várias perguntas na mesma mensagem, responda a cada uma, uma frase curta por pergunta, e
   só depois faça a pergunta do próximo passo."
3. **Não anunciar marcação antes do sim** (PROD07 `p-ruben`: "Perfeito, fica agendada… Como se
   chama?") — no passo 5: "Enquanto faltar um dos 4 dados, não diga 'fica agendada' nem 'está
   marcado': peça o dado que falta."
4. **Pedido de marcar com dados em falta** (PROD07 `p-fora-horario`) — no passo 5: "Se o cliente
   disser 'pode marcar' mas ainda não disse o tipo de massagem, a duração ou o nome, pergunte o
   que falta antes de confirmar."
5. **Horários dos terapeutas no campo próprio:** passar para `professional_availability` e apagar
   do passo 4 a frase "ATENÇÃO: o bloco 'DISPONIBILIDADE DO PROFISSIONAL' (08:00-22:00)…" — o W1
   já está em `main`, a frase deixou de ser necessária.

Validar na bancada: `python simular.py p-relax-sem-tipo c14`, `p-varias-perguntas`, `p-micas`,
`p-ruben`, `p-fora-horario`, `p-manha`; regressão `p-ricardo`, `p-joaquim`, `pos-marcacao`.
