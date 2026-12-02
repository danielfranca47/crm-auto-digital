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

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `29ed1f8f` | Página por situação, resposta na lista, painel, filtro partilhado, docs |

### Relatório da Fase 1 — o que mudou na prática

**Antes:** uma tabela de 7 colunas que, até 1024 px, escondia os nomes; números que se contradiziam, "Frio" inventado e
quem respondeu no fim da lista.
**Agora:** três blocos dizem quem precisa de você, o que vai sair (com o texto) e o que está parado; cada linha tem a
ação que resolve, e quem respondeu aparece primeiro, com a resposta.
**Para validar:** Cenários P1 a P10, C1 e C2.

### Fase 2 — Editar no painel

**Objetivo:** mudar a mensagem sem sair da página.

| Arquivo | O que muda |
|---|---|
| `frontend-crm/src/components/followups/MessageEditor.tsx` (novo) | Editar, salvar e pedir outra ao agente |
| `frontend-crm/src/components/followups/FollowUpPanel.tsx` | Modo de edição; confirmação ao sair com texto por salvar |
| `frontend-crm/src/lib/followups.ts`, `lib/refusalReason.ts` (novo) | Quando se pode salvar; texto das recusas |
| `frontend-crm/src/pages/FollowUpEdit.tsx` | Removido; `/follow-ups/:leadId/edit` abre o painel (`App.tsx`) |
| `frontend-crm/src/services/api.ts` | Saem os métodos sem uso |
| `backend-crm/routes/leads.py` | Texto padrão de "pedir outra" sem códigos e `generated` verdadeiro; recusas sem estado interno |
| `backend-crm/tests/test_followup_panel_routes.py` (novo) | Casos destas rotas |
| `docs/architecture/followup.md` | Secções afetadas |

Ajustes ao plano feitos durante a execução:

- **"Pedir outra" sem IA devolvia "avançar com advance_closing"** e dizia `generated: true`. O texto padrão deixou de
  usar o objetivo, e `generated` diz se foi a IA.
- **Recusas como "status atual é 'paused'"** passam a "Este follow-up já tinha parado." e "Este follow-up já não está
  parado."; depois de uma recusa a página atualiza a lista.
- **Durante a edição esconde-se "Abrir contato" e as ações do painel:** fechariam o painel e perdia-se o texto.

### Commits Fase 2

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `75796d79` | Edição no painel, página antiga removida, textos do backend, docs |

### Relatório da Fase 2 — o que mudou na prática

**Antes:** editar abria outra página, sempre escura e cortada no celular, com dois botões de salvar iguais e opções que
não chegavam ao contato (variáveis e anexos). Sem IA, "pedir outra" escrevia "avançar com advance_closing".
**Agora:** a mensagem edita-se no próprio painel: salvar, pedir outra ao agente (com desfazer) ou voltar. O texto não se
perde se a lista mudar, e sair sem salvar pergunta primeiro.
**Para validar:** Cenários P11, P12, C1 e C2.

---

## Checks de Validação

Validados em 01 e 02/12/2026: P1 a P12 no Chrome automatizado com API simulada (283 verificações, mais 13 no build de
produção), regras da página em 13 testes de funções puras, e P2, P3 e P11 também com as rotas verdadeiras sobre uma
base temporária.

### Cenário P1 — Grupos e números
- [x] Todas as situações no grupo certo; cada número igual às linhas que mostra

### Cenário P2 — Resposta na lista
- [x] Última mensagem do contato, só de quem respondeu e só da própria conta
- **Validado em:** 02/12/2026 — 8 testes novos, postos à prova com 14 erros propositados; 1200 respostas em 160 ms

### Cenário P3 — Ações
- [x] Pausar, retomar, reprogramar, iniciar e encerrar pela linha e pelo painel, com as rotas verdadeiras
- **Validado em:** 02/12/2026 — rotas da worktree sobre uma base temporária (44 verificações), incluindo a resposta
  do contato pela função do webhook, a pausa geral e a data adiada pelo reconciliador

### Cenário P4 — Estados da página
- [x] A carregar, conta nova, busca vazia, grupo vazio, erro, falha ao atualizar, pausa geral, `?leadId=` com e sem
  follow-up

### Cenário P5 — Fuso e relógio
- [x] Fuso do negócio diferente do navegador; mensagem que passa a atrasada com a página aberta

### Cenário P6 — Painel
- [x] Acompanha a lista quando o contato responde; abre o contato e o WhatsApp

### Cenário P7 — Layout e leitura
- [x] 320 a 1920 px, dois temas, nomes longos: sem transbordo, letra de 12 px ou mais e contraste AA

### Cenário P8 — Teclado
- [x] Ordem, foco visível e devolvido depois de fechar e de agir

### Cenário P9 — Resto do CRM
- [x] Pesquisa e Dashboard iguais ao que eram; aviso do Kanban e do Dashboard abrem o painel
- **Validado em:** 02/12/2026 — Pesquisa igual byte a byte em 4 capturas; Dashboard e Kanban levam ao painel

### Cenário P10 — Backend anterior
- [x] Sem `last_reply`, a página funciona

### Cenário P11 — Editar (Fase 2)
- [x] Salvar, pedir outra, desistir e falha; o texto em edição não se perde com a atualização da lista

### Cenário P12 — Endereço antigo (Fase 2)
- [x] `/follow-ups/:leadId/edit` abre o painel do contato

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
- **Rotas sem uso no frontend:** `GET /followups/stats`, `GET /{id}/followup/scheduled-message`,
  `POST /{id}/followup/upload-media` e `POST /{id}/followup/send-now`, que cria um job `whatsapp.send.local` que nada no
  código atual consome e conta a tentativa.
- **Anexos e variáveis:** o envio programado só lê o texto de `scheduled_message`, e nada troca `{{nome_lead}}`. Os
  anexos já gravados ficam guardados sem efeito; o painel avisa das `{{ }}`.
- **Mensagens do agente guardadas pela metade:** `runners/whatsapp.py` só regista a primeira parte.
- Texto do formulário "Iniciar follow-up assistido" (`FollowUpTransitionModal.tsx`).
- "Ontem" na página Pesquisa (`lib/prospectionHistory.ts`) conta 24 horas para trás: falha na noite da mudança de hora,
  como falhava aqui o "Amanhã".
