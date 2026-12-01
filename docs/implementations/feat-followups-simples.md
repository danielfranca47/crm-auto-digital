# Follow-ups: página simples de usar

**Branch:** `feat/followups-simples`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

O utilizador pediu para verificar a Central de Follow-ups (UX e UI) e torná-la simples para os clientes. A
auditoria mediu a página no browser e mostrou que parte do problema são dados errados. A proposta, com protótipo
testado, foi aprovada em 01/12/2026.

---

## Problemas Identificados (estado anterior)

Medidos em `frontend-crm/src/pages/FollowUpCenter.tsx` com 14 contatos simulados.

1. **Telas até 1024 px:** a coluna do nome fica com 0 px; a 390 px os botões e o painel (380 px fixos) saem da tela.
2. **Prioridade invertida:** quem respondeu fica no fim da lista e o aviso só abre o primeiro.
3. **Aviso falso:** "bot pausado automaticamente"; só o follow-up para, o bot continua a responder.
4. **Temperatura inventada:** `outcome` fora de hot/warm/cold aparece "Frio" (todos os resultados do Agente 03, menos
   "Perdido"); o filtro "Carrinho" procura um valor que nada grava.
5. **Pausa geral:** `bot_disabled` não muda o estado do contrato; a página diz "Ativo" e nada sai.
6. **Becos sem saída:** "Veja a conversa" e "Reative-o no cartão do lead" sem botão.
7. **Erro igual a vazio:** com a lista a falhar, "Nenhum follow-up encontrado. Tente ajustar os filtros".
8. **Números que não batem:** "12 follow-ups ativos" e "Ativos (8)"; "Prog." conta `scheduled`, que nada grava.
9. **Duas datas:** o reconciliador adia só a coluna; a linha do tempo lia o contrato.
10. **Fuso do navegador** em vez do fuso do negócio.
11. **Painel parado no tempo:** guardava uma cópia do lead.
12. **Linguagem interna:** "A1", `advance_closing`, "2/4", "Vencido", "Cancelar".
13. **Leitura e teclado:** 79 de 185 textos abaixo de 12 px, 13 estilos sem contraste no tema claro, linhas sem teclado.
14. **Editar:** página à parte, sempre escura, cortada no telemóvel, com dois botões de salvar que fazem o mesmo.

---

## Abordagem

```
Números = filtro: Todos | Precisam de atenção | Programados | Parados
Busca por nome ou telefone
Precisam de atenção   respondeu · atrasada · sem data
Programados           por dia, com a mensagem que vai sair
Parados               pausado por você · bot desligado · por iniciar
Painel                próxima mensagem, mensagens do contato, dados, ações
```

Decisões:

- **Situação, não estado:** `lib/followups.ts` traduz contrato + bot + data numa situação; os grupos e os textos saem
  dela.
- **Temperatura só como etiqueta**, quando alguém a indicou. Saem os filtros e as colunas de agente e temperatura.
- **Uma confirmação:** só encerrar a pede. Pausar e retomar desfazem-se um ao outro.
- **"Encerrar", não "Cancelar":** o mesmo verbo no botão, na janela e no aviso.
- **O painel mostra só as mensagens do contato:** das do agente fica guardada a primeira frase
  (`_split_message_by_punctuation`), e mostrá-la como conversa enganava. A conversa inteira abre no WhatsApp.
- **A resposta vem na lista** (`last_reply`), para não pedir as mensagens de cada lead.

---

## Plano de Implementação

### Fase 1 — A página

**Objetivo:** ver quem precisa de atenção, o que vai sair e o que está parado, e agir a partir da linha.

| Arquivo | O que muda |
|---|---|
| `backend-crm/services/followup_replies.py` (novo) | Última mensagem recebida de cada lead |
| `backend-crm/routes/leads.py` | `last_reply` na lista de follow-ups |
| `backend-crm/tests/test_followup_replies.py` (novo) | Casos da resposta na lista |
| `frontend-crm/src/lib/followups.ts` (novo) | Situações, grupos, textos, busca e dias |
| `frontend-crm/src/components/followups/` (novo) | Lista, linha, painel, balão e estados da página |
| `frontend-crm/src/pages/FollowUpCenter.tsx` | Composição |
| `frontend-crm/src/components/FigureFilter.tsx` (novo) | Números que filtram, partilhado com a Pesquisa |
| `frontend-crm/src/hooks/useNow.ts`, `lib/phone.ts` (novos) | Partilhados com o Dashboard e a Pesquisa |
| `frontend-crm/src/services/api.ts` | `last_reply` no tipo; sai `getStats` |
| `AppSidebar.tsx`, `LeadCardDialog.tsx` | "encerrar" e "Ver em Follow-ups" |
| `docs/architecture/followup.md`, `leads-schema.md` | Secções afetadas |

### Fase 2 — Editar no painel

**Objetivo:** mudar a mensagem sem sair da página.

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/components/followups/` | Editar e pedir outra mensagem no painel |
| `frontend-crm/src/pages/FollowUpEdit.tsx` | Removido; `/follow-ups/:leadId/edit` abre o painel |
| `frontend-crm/src/App.tsx`, `services/api.ts` | Rota e métodos sem uso |
| `docs/architecture/followup.md` | Secções afetadas |

---

## Checks de Validação

### Cenário P1 — Grupos e números
- [ ] Todas as situações no grupo certo; cada número igual às linhas que mostra

### Cenário P2 — Resposta na lista
- [ ] Última mensagem do contato, só de quem respondeu e só da própria conta

### Cenário P3 — Ações
- [ ] Pausar, retomar, reprogramar, iniciar e encerrar pela linha e pelo painel, com as rotas verdadeiras

### Cenário P4 — Estados da página
- [ ] A carregar, conta nova, busca vazia, grupo vazio, erro, falha ao atualizar, pausa geral, `?leadId=` com e sem
  follow-up

### Cenário P5 — Fuso e relógio
- [ ] Fuso do negócio diferente do navegador; mensagem que passa a atrasada com a página aberta

### Cenário P6 — Painel
- [ ] Acompanha a lista quando o contato responde; abre o contato e o WhatsApp

### Cenário P7 — Layout e leitura
- [ ] 320 a 1920 px, dois temas, nomes longos: sem transbordo, letra de 12 px ou mais e contraste AA

### Cenário P8 — Teclado
- [ ] Ordem, foco visível e devolvido depois de fechar e de agir

### Cenário P9 — Resto do CRM
- [ ] Pesquisa e Dashboard iguais ao que eram; aviso do Kanban e do Dashboard abrem o painel

### Cenário P10 — Backend anterior
- [ ] Sem `last_reply`, a página funciona

### Cenário P11 — Editar (Fase 2)
- [ ] Salvar, pedir outra, desistir e falha; o texto em edição não se perde com a atualização da lista

### Cenário P12 — Endereço antigo (Fase 2)
- [ ] `/follow-ups/:leadId/edit` abre o painel do contato

### Cenário C1 — Conta real
- [ ] Página com follow-ups reais: grupos, horas, mensagens e respostas conferem com o WhatsApp

### Cenário C2 — Aspeto
- [ ] A página percebe-se sem explicação, no computador e no telemóvel

---

## Ajustes Possíveis Pós-Implementação

- **"Apenas registrar", "Perdido", "Convertido" e "não remarcar" programam envio na mesma** (provado com as funções
  reais): nada no backend lê `register_only`.
- **Carrinho abandonado e check-in** fora da coluna Follow-up não aparecem na página; o carrinho também não é enviado
  (o reconciliador só lê `follow-up` e `client-list`).
- **"Enviar agora"** (`POST /leads/{id}/followup/send-now`) cria um job `whatsapp.send.local`, que nada no código atual
  consome, e conta a tentativa.
- **Anexos e variáveis:** o envio programado só lê o texto de `scheduled_message`, e nada troca `{{nome_lead}}`.
- **Mensagens do agente guardadas pela metade:** `runners/whatsapp.py` só regista a primeira parte.
- `GET /leads/followups/stats` ficou sem uso no frontend.
- Texto do formulário "Iniciar follow-up assistido" (`FollowUpTransitionModal.tsx`).
