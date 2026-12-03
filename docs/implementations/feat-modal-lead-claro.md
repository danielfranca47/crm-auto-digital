# Modal do lead: claro e objetivo

**Branch:** `feat/modal-lead-claro`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

O modal que abre ao clicar num lead (Kanban, Dashboard e Follow-ups) é o mesmo componente,
`frontend-crm/src/components/LeadCardDialog.tsx`. Era uma coluna comprida de secções com o
mesmo peso, e o cliente não via logo o essencial: em que etapa está o lead, se o bot está a
falar com ele e qual é o próximo passo. O pedido foi melhorar o layout e a clareza **sem mudar
a lógica nem as funcionalidades**: todos os botões chamam as mesmas funções, com os mesmos
pedidos à API.

---

## Problemas Identificados (estado anterior)

1. **Cabeçalho sobrecarregado:** "Desativar bot", "Excluir" (vermelho cheio, o botão mais
   chamativo), "Editar", "Cancelar" e "Salvar" lado a lado e encostados ao X de fechar. Num
   ecrã estreito não quebravam de linha.
2. **O bot em 3 sítios com 3 nomes:** selo "Agente desativado", faixa "⚠️ Bot pausado" e o
   botão "Desativar bot" no topo.
3. **Etapa em branco:** o selo só conhecia 9 etapas; Monitorado, Pré-Agendamento e
   Agendamento ficavam vazios. Dizia "Follow-up" onde a coluna diz "Acompanhamento".
4. **O mesmo compromisso duas vezes:** em "Próxima Ação Agendada" e em "Compromissos >
   Próximos". "Agendar follow-up" e "Novo" abriam o mesmo formulário.
5. **Selos contraditórios:** um compromisso com falta aparecia com "Concluído" e "No-show"
   ao mesmo tempo (o backend grava falta como `completed`, `appointment_outcomes.py:62`).
6. **Horas erradas no follow-up:** "Último envio", "Próximo envio" e as mensagens liam a hora
   UTC do SQLite como hora local (`new Date(iso)`). Com o navegador em Lisboa e o negócio em
   São Paulo, mostrava 13:00 em vez de 10:00.
7. **Gíria e códigos crus:** "No-show", "Closing (humano assume)", "SDR", "Híbrido",
   "turno"; os motivos `meeting_scheduled` e `category_checkin_closed`, e os estados de
   follow-up `manually_paused` e `closed`, apareciam como código. "MENSAGENS RECENTES" sem
   dizer quem escreveu cada mensagem.
8. **"Última Interação" errada:** o valor era `lastMovement` (última alteração do lead), não a
   última conversa.
9. **Editar e salvar longe:** o "Salvar" estava no topo; quem editava as observações, no fundo,
   tinha de subir.
10. **Secções misturadas:** "Mensagens e Notas" juntava a mensagem de prospecção, os critérios
    do bot, o registo de conversa antiga e as notas internas.

---

## Abordagem

```
┌ Título (empresa ou nome) · contato · (● Etapa) (Monitorado)            ✕ ┐
├──────────────────────────────────────────────────────────────────────────┤
│ Faixa do bot: "Bot ativo…" [Desativar bot]  ou  "Bot pausado…" [Reativar]│
│                                                                          │
│ Agenda [+ Novo compromisso]                  │ Dados do lead             │
│   Próxima ação (só se não estiver repetida)  │   Contato · Origem ·      │
│   Próximos · Anteriores ("Como foi?")        │   Observações · Mensagem  │
│ Follow-up [Ver em Follow-ups]                │   personalizada · Registro│
│ Critérios de qualificação [Preencher]        │                           │
│ Registrar conversa anterior (sem mensagens)  │                           │
├──────────────────────────────────────────────────────────────────────────┤
│ [Excluir lead]                       [Editar dados] / [Cancelar][Salvar] │
└──────────────────────────────────────────────────────────────────────────┘
```

- À esquerda o que está a acontecer; à direita a ficha, que é o que "Editar dados" altera.
- Um só destaque: a faixa do bot, que junta o estado e o botão que o muda.
- Selos com ponto colorido (etapa, resultado, estado do follow-up): a cor fica só no ponto e
  o texto na cor normal, legível nos dois temas. Etapa com nome e cor de `KANBAN_COLUMNS` /
  `ARCHIVED_COLUMNS`.
- Topo e rodapé fixos; só o corpo rola. "Excluir lead" discreto, à esquerda, longe de
  "Salvar alterações". No telemóvel é uma coluna, e em edição a ficha sobe para o topo.
- Sem cores, letras ou componentes base novos: tokens do tema e `src/components/ui/`.

---

## Plano de Implementação

### Fase 1 — Modal reorganizado

**Objetivo:** layout, textos e correções de exibição, com a lógica intacta.

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/components/LeadCardDialog.tsx` | Só JSX e textos. Ajudantes locais `DotChip`, `SectionTitle`, `ViewField`, `InfoRow` e a tabela de etapas; `FollowUpContractSummary` com tokens, fuso do negócio e os estados reais do backend. Na lógica, só `bodyRef` (voltar ao topo ao editar) e a tabela de textos de `botPauseReason`. |
| `docs/architecture/pipeline-phases.md` | "Registrar conversa anterior" e a secção de critérios |
| `docs/architecture/agents.md` | "Desativar bot" e "Reativar bot" na faixa do bot |
| `docs/architecture/followup.md` | Critérios ("Preencher") e a secção Follow-up do modal |

Notas de implementação:
- A caixa do modal usa `overflow-clip`, não `overflow-hidden`. Com `hidden`, os textos
  `sr-only` (ex.: "(obrigatório)") davam à caixa uma altura invisível e ela podia rolar
  sozinha (Ctrl+F, leitor de ecrã), escondendo o cabeçalho. O corpo tem `relative` pelo
  mesmo motivo.
- Os campos dos critérios ganharam `id` (`qualif-<key>`) e rótulo ligado (`htmlFor`).
- As caixas de "Estou ciente…" passaram a ser o `Checkbox` do sistema; o botão de confirmar
  continua desligado até a caixa ser marcada.

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `pendente` | feat: modal do lead claro e objetivo |

### Relatório da Fase 1 — o que mudou na prática

**Antes:** o modal era uma lista comprida com tudo ao mesmo nível. O botão mais chamativo era
"Excluir", o estado do bot aparecia em três sítios, algumas etapas ficavam em branco e as
horas do follow-up saíam três horas desfasadas quando o navegador não estava no fuso do
negócio.

**Agora:** o modal abre com o nome, a etapa (igual à coluna do Kanban) e uma faixa que diz se
o bot está a falar com o lead, com o botão para o ligar ou desligar. Por baixo, à esquerda,
fica o que está a acontecer: agenda, follow-up, critérios e, se o lead ainda não tem
mensagens, o registo de uma conversa anterior. À direita fica a ficha do lead. "Editar dados"
e "Salvar alterações" estão sempre visíveis no rodapé, e "Excluir lead" fica discreto, longe
deles. Os textos estão em linguagem simples ("Realizado", "Não compareceu", "Só
registrado"…) e as horas são as do negócio, iguais às da página Follow-ups.

**Para validar:** Cenários P1 a P8 (já feitos com o Chrome automatizado) e C1, abaixo.

---

## Checks de Validação

### Cenário P1 — Lead completo
- [x] Bot pausado por reunião, 2 compromissos futuros e 2 passados (um "Não compareceu", um
  sem resultado), follow-up ativo com mensagens, critérios com pendentes; tema claro e escuro,
  1440 e 375 px; nada transborda e o X não tapa nada
- **Validado em:** 03/12/2026, Chrome automatizado com API simulada: 24 capturas (6 leads × 2
  temas × 2 larguras), sem transbordo nem erros na consola

### Cenário P2 — Lead mínimo
- [x] Sem empresa, e-mail, compromissos nem mensagens: "Não informado", "Nenhum compromisso
  marcado." e a secção "Registrar conversa anterior"
- **Validado em:** 03/12/2026, Chrome automatizado com API simulada

### Cenário P3 — Etapa em todas as colunas
- [x] O selo mostra a etapa com o nome da coluna em Monitorado, À Prospectar, Qualificação,
  Apresentação, Pré-Agendamento, Agendamento, Acompanhamento, Fechamento, Lista de Clientes,
  Prospecção Recusada e Desqualificados; selo "Monitorado" num lead monitorado noutra etapa
- **Validado em:** 03/12/2026, Chrome automatizado com API simulada: 11 etapas, nenhuma em
  branco (em `main`, Monitorado, Pré-Agendamento e Agendamento ficavam vazias)

### Cenário P4 — Os botões fazem o mesmo que antes
- [x] O mesmo roteiro de 28 passos em `main` e na branch, gravando cada pedido à API: reativar
  (com e sem aviso), desativar com a caixa, editar e cancelar, editar e salvar, critérios,
  realizado, não compareceu, cancelar, reagendar (futuro e passado), novo compromisso,
  cancelar a próxima ação, "Ver em Follow-ups", conversa anterior (adicionar, remover, trocar
  Lead/Eu, salvar), excluir, e "Tentar de novo" com a agenda em erro
- **Validado em:** 03/12/2026, Chrome automatizado com API simulada: pedidos que mudam dados
  iguais em todos os passos (método, caminho e corpo) e as mesmas confirmações do navegador

### Cenário P5 — Horas no fuso do negócio
- [x] Negócio em São Paulo e navegador em Lisboa: "Última enviada", "Próxima" e as mensagens
  batem com o painel da página Follow-ups
- **Validado em:** 03/12/2026, Chrome automatizado com API simulada: modal e página mostram
  02/12 10:00 e amanhã 10:00; `main` mostrava 13:00

### Cenário P6 — Editar dados
- [x] Rodapé sempre visível; ao editar, o corpo volta ao topo e, no telemóvel, a ficha sobe
  para logo a seguir à faixa do bot; a caixa do modal nunca rola (cabeçalho sempre no lugar)
- **Validado em:** 03/12/2026, Chrome automatizado com API simulada: 375 px nos dois temas

### Cenário P7 — Estados do follow-up
- [x] Ativo (com "Próxima"), Pausado (motivo "Lead respondeu"), "Só registrado" (follow-up
  "Apenas registrar") e Encerrado (motivo "Todas as mensagens foram enviadas")
- **Validado em:** 03/12/2026, Chrome automatizado com API simulada

### Cenário P8 — Diálogos do bot
- [x] Desativar e reativar (pausa manual) pedem a caixa marcada; textos com "o bot"; no
  telemóvel a caixa fica ao lado do texto
- **Validado em:** 03/12/2026, Chrome automatizado com API simulada

### Cenário C1 — Conta real
- [ ] Abrir alguns leads verdadeiros (um com reunião marcada, um em follow-up, um novo) e
  confirmar que etapa, compromissos, horas e dados batem com o cartão do Kanban e com a
  página Follow-ups

---

## Ajustes Possíveis Pós-Implementação

- Os leads do formulário do site guardam o UTM em JSON no campo "Mensagem personalizada"
  (`backend-crm/routes/public.py:178`): o JSON aparece cru no modal e poderia ser enviado na
  prospecção.
- Trocar `window.confirm` (excluir) e `window.prompt` (observação do resultado) por diálogos da
  app — muda o fluxo, por isso ficou de fora.
- Botão de WhatsApp e barra "Etapa X de Y" no modal (funcionalidades novas).
- Depois de "Reagendar", a "Próxima ação agendada" desaparece: o pedido de resultado termina
  depois e `KanbanBoard.handleUpdateLead` regrava o lead com uma cópia antiga
  (`selectedLead` do render anterior). Já acontecia em `main`; é lógica, não layout.
- "Reagendar" sem mudar a data também grava o resultado "Reagendado" (comportamento de `main`).
