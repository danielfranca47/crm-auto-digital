# Kanban: cartões que mostram com quem falar agora

**Branch:** `feat/kanban-cartoes`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

No Kanban todos os dados do cartão têm o mesmo peso, e quem abre o quadro não vê
que lead precisa de atenção. O cartão passa a mostrar primeiro o que está pendente.
Cores, temas, componentes base e arrastar ficam como estão.

---

## Problemas Identificados (estado anterior)

1. **Sem hierarquia:** telefone, origem, observações e datas com o mesmo estilo (`LeadCard.tsx`).
2. **Notificação com texto errado:** o raio dizia "Lead respondeu ao follow-up" para qualquer
   tipo, mas também existem `buying_signal_detected` e `payment_confirmed`.
3. **Hora no fuso errado:** o compromisso usava o fuso do navegador; a agenda usa o do negócio.
4. **`lastMovement` lido como hora local:** a API devolve UTC sem fuso (`CURRENT_TIMESTAMP`).
5. **Etapa ilegível:** bolinhas de 6–8 px, com o nome só ao passar o rato.
6. **Coluna vazia sem orientação:** "Nenhum lead", mesmo quando a causa é a pesquisa.
7. **URL longa alarga a página no telemóvel:** `break-words` não reduz a largura mínima.

---

## Abordagem

```
Nome                      WhatsApp, menu
Notificações → compromisso → follow-up   (só o que existe)
Barra de etapas + "Etapa 3 de 7"
Observações
Telefone, origem e última atualização    (secundário)
```

Decisões:

- **"Atualizado há N dias", não "Parado há N dias":** `lastMovement` muda com qualquer edição
  e com ações automáticas; não mede o silêncio do cliente.
- **"Etapa 3 de 7", não o nome da fase:** a fase vem de `lead.category`, que é o título da
  coluna. O nome fica no tooltip e no texto para leitores de ecrã.
- **"Compromisso", não "Reunião":** a lista de leads não traz o tipo do compromisso.
- **O efeito de levantar sai só deste cartão:** `.lead-card` é partilhado com a Prospecção.

---

## Plano de Implementação

### Fase 1 — Cartão

**Objetivo:** mostrar primeiro o que está pendente em cada lead.

| Arquivo (`frontend-crm/src/`) | O que muda |
|---|---|
| `components/LeadCard.tsx` | Nova hierarquia, pendências, barra de etapas, foco de teclado |
| `hooks/useNotifications.ts` | `notificationTypesByLead` |
| `components/KanbanBoard.tsx`, `KanbanColumn.tsx` | Passam os tipos e o fuso do negócio |
| `contexts/LeadsContext.tsx` | `lastMovement` sem fuso lido como UTC |
| `lib/leadCardDates.ts` (novo) | Textos de data do cartão |

### Relatório da Fase 1 — o que mudou na prática

**Antes:** o cartão era uma lista cinzenta; o que precisava de resposta confundia-se com o resto.
**Agora:** o cartão mostra, por esta ordem, a notificação (com o texto certo), o compromisso, o
follow-up e a etapa da venda. Telefone, origem e data ficam no fim.
**Para validar:** Cenários P1 a P6 e P8.

### Fase 2 — Colunas vazias

**Objetivo:** explicar como os leads chegam a cada coluna.

| Arquivo (`frontend-crm/src/`) | O que muda |
|---|---|
| `types/crm.ts`, `data/mockData.ts` | `emptyHint` por coluna |
| `components/KanbanColumn.tsx`, `KanbanBoard.tsx` | Mostram a frase, ou o aviso de pesquisa sem resultados |

---

## Checks de Validação

### Cenário P1 — Hierarquia
- [ ] Cartão com todas as pendências e cartão sem nenhuma, em tema claro e escuro

### Cenário P2 — Notificações
- [ ] Cada tipo mostra o texto certo e abre o destino certo (follow-up → Central; outros → lead)

### Cenário P3 — Datas
- [ ] Compromisso hoje, amanhã e mais tarde, com o fuso do negócio diferente do navegador

### Cenário P4 — Barra de etapas
- [ ] 4, 5 e 7 etapas conforme o agente; escondida em Monitorado, À Prospectar, Clientes e arquivados

### Cenário P5 — Interação
- [ ] Arrastar, menu, WhatsApp e abrir cartão; menu e notificação também por teclado

### Cenário P6 — Textos longos
- [ ] Nome, URL e observação longos não transbordam, no computador e em 375 px

### Cenário P7 — Coluna vazia
- [ ] Frase própria sem pesquisa; "Nenhum lead corresponde à pesquisa" com pesquisa

### Cenário P8 — Prospecção
- [ ] Página sem alterações visuais

### Cenário C1 — Conta real
- [ ] Quadro de uma conta com leads reais: notificação, compromisso e follow-up conferem com o lead aberto

---

## Ajustes Possíveis Pós-Implementação

- Métrica real de "sem resposta há N dias" (exige backend).
- Ordenar colunas por urgência.
- `feat-tags-de-contato` também vai mexer no cartão: conflito provável se forem feitas em paralelo.
