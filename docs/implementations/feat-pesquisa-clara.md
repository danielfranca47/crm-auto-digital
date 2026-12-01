# Pesquisa: página clara, só com envios de prospecção

**Branch:** `feat/pesquisa-clara`
**Status:** Em andamento
**Autonomia:** manual

---

## Motivação

O utilizador pediu uma página Pesquisa com melhor layout e fácil de entender. Ela devia responder
"quem recebeu, quem falhou e porquê, quem está na fila"; hoje não responde, e só parte da razão é visual.

---

## Problemas Identificados (estado anterior)

1. **Registros internos na lista:** `GET /api/prospeccao/history` não filtrava `action` e mostrava `ai_decided`,
   `moved_stage`, `followup_*`, com JSON em "Notas". Com o limite de 200, empurravam os envios para fora.
2. **Envio repetido:** a linha `queued` ficava ao lado de `sent`/`failed`, e o Agente Local grava um `failed`
   por tentativa.
3. **Números que não batiam:** o resumo contava tudo e a lista só via 200 registros. O `queued` do resumo
   incluía mensagens do bot.
4. **Hora errada:** UTC do SQLite mostrado como hora local.
5. **Motivos ilegíveis:** `invalid_number`, `composer_timeout`, `phone=+55…`.
6. **Textos:** título diferente do menu, "agent-local", português misturado, vazio errado com filtro.
7. **Extensões:** nenhum código as executa; "Quero contratar" abria um número de exemplo; sem teclado.
8. **Telemóvel:** tabela de 6 colunas com scroll horizontal.

---

## Abordagem

```
prospection_logs + jobs → services/prospection_history.py
  ├─ lista  → /history          → página Pesquisa e app Gerador de Leads
  └─ resumo → /history/summary  → mesmos números
```

Decisões do utilizador: corrigir layout e dados; extensões discretas como "em breve"; o nome "Pesquisa" fica
no menu e no título.

O formato das respostas não muda, porque o app Gerador de Leads já instalado usa as mesmas rotas.

Ajuste ao plano feito durante a execução: a regra olha para o envio e não para o evento. O teste com o código
real mostrou 3 falhas para um só envio de WhatsApp. A gravação por tentativa não mudou: os registros antigos já
são assim.

---

## Plano de Implementação

### Fase 1 — Dados certos

**Objetivo:** a lista e o resumo só têm envios de prospecção, um por linha, com números iguais.

| Arquivo | O que muda |
|---|---|
| `backend-crm/services/prospection_history.py` (novo) | Lista e resumo, com a mesma regra |
| `backend-crm/routes/prospeccao.py` | Rotas finas; `status` opcional em `/history` |
| `backend-crm/services/jobs_service.py` | Sai `get_prospection_summary` |
| `backend-crm/tests/test_prospection_history.py` | Substitui `test_jobs_service_prospection_summary.py` |
| `docs/architecture/agent-local-app.md`, `agents.md` | Regra do histórico e do resumo |

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `4e01a1f8` | Lista e resumo com a mesma regra, testes e docs |

### Relatório da Fase 1 — o que mudou na prática

**Antes:** a lista misturava registros internos do sistema, repetia o mesmo envio e mostrava números diferentes
dos da lista.
**Agora:** só aparecem envios de prospecção, um por linha, e os números são sempre os da lista. O Histórico do app
Gerador de Leads também ficou limpo, sem precisar de atualizar o app.
**Para validar:** Cenários P1, P2, P13 e C1.

### Fase 2 — Nova página

**Objetivo:** perceber de relance quem recebeu, quem falhou e porquê.

| Arquivo (`frontend-crm/src/`) | O que muda |
|---|---|
| `pages/Pesquisa.tsx` | Composição com React Query |
| `components/prospection-history/` (novo) | Filtro com os números, lista por dia, extensões |
| `lib/prospectionHistory.ts` (novo) | Estados, motivos, telefone e agrupamento por dia |
| `services/api.ts` | Tipos e `status` em `prospeccao.history`; `enabled_extensions` no tipo do perfil |
| `agent-local/tests/test_pyautogui_FGHI.py` | Título da página no guião manual H1 |
| `docs/architecture/agent-local-app.md` | Página Pesquisa do CRM |

Descartado: tabela (6 colunas não cabem com o menu aberto), janela das extensões e abrir o lead a partir da linha
(fora do pedido).

### Commits Fase 2

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | a registar | Página nova, textos e extensões |

### Relatório da Fase 2 — o que mudou na prática

**Antes:** uma tabela com códigos, hora errada e o estado cortado; para saber porque um envio falhou era preciso
deslizar para o lado e decifrar o motivo.
**Agora:** quatro números no topo dizem quantos envios saíram, falharam ou esperam, e clicar num deles mostra só
esses. A lista vem por dia, com a hora certa e o motivo da falha em português, também no telemóvel. As extensões
ficam no fim, como "em breve".
**Para validar:** Cenários P3 a P15 e C1 a C3.

---

## Checks de Validação

### Cenário P1 — Lista e resumo (Fase 1)
- [x] Registros internos, mensagens do bot e dados de outro utilizador ficam de fora
- [x] Uma linha por envio, com ou sem novas tentativas; na fila só com job por concluir
- [x] Números do resumo iguais à lista, por estado e por canal; páginas sem repetição
- **Validado em:** 01/12/2026 — 23 testes novos, postos à prova com 19 erros propositados; suíte do backend-crm
  com 320 aprovados

### Cenário P2 — Rotas com o esquema real (Fase 1)
- [x] 100 mil eventos internos e 2 mil envios: resumo igual à lista, menos de 200 ms por pedido
- [x] Formato da resposta igual ao que o app já instalado lê; `status` inválido devolve 422
- **Validado em:** 01/12/2026 — FastAPI `TestClient` sobre uma base temporária

Cenários P3 a P12 e P14 validados em 01/12/2026, Chrome automatizado com API simulada (146 verificações).

### Cenário P3 — Números e filtro
- [x] Cada número igual às linhas que mostra; clicar outra vez não desmarca

### Cenário P4 — Canal
- [x] WhatsApp e e-mail, por rato e teclado, sozinhos e com estado; aviso sobre envios sem canal

### Cenário P5 — Carregar mais
- [x] 50, 80 e 120 envios; envio novo a meio; falha e recuperação

### Cenário P6 — Estados
- [x] A carregar, conta nova, filtro vazio, erro total, erro só no resumo, falha ao atualizar e recuperação

### Cenário P7 — Textos
- [x] 18 motivos de falha, conhecidos e desconhecidos; telefones do Brasil e de Portugal; campos vazios; data
  inválida

### Cenário P8 — Dia e hora
- [x] Fuso do negócio com o navegador em São Paulo, Tóquio e Honolulu; perfil em Lisboa

### Cenário P9 — Layout
- [x] 10 larguras de 1920 a 320 px, dois temas, nomes e números extremos: sem transbordo e motivo inteiro

### Cenário P10 — Extensões
- [x] Número configurado, sem número, extensão liberada, perfil com erro

### Cenário P11 — Teclado e leitura
- [x] Ordem, foco visível e mantido ao atualizar e carregar mais, setas no filtro, títulos e contraste mínimo de
  4,5 nos dois temas

### Cenário P12 — Resto do CRM
- [x] Dashboard abre e o menu chega à página

### Cenário P13 — Ponta a ponta com o backend real
- [x] Enfileirar, concluir e falhar WhatsApp e e-mail pelas rotas verdadeiras, com mensagens do bot e outra conta
  na base: a página mostra os 6 envios certos
- **Validado em:** 01/12/2026 — rotas e esquema da worktree sobre uma base temporária (15 verificações)

### Cenário P14 — Build de produção
- [x] Cores, filtro e layout no build, em 1440 e 375 px

### Cenário P15 — Página nova com o backend anterior
- [x] Durante o deploy, os eventos internos são ignorados e a página não cai
- **Validado em:** 01/12/2026 — Chrome automatizado (3 verificações; sem a proteção, a página caía)

### Cenário C1 — Conta real
- [ ] Página Pesquisa: os envios feitos pelo app aparecem, com a hora certa e sem códigos

### Cenário C2 — App Gerador de Leads
- [ ] Histórico do app: os mesmos envios, sem registros internos

### Cenário C3 — Aspeto
- [ ] O visual agrada e a página percebe-se sem explicação, no computador e no telemóvel

---

## Ajustes Possíveis Pós-Implementação

- `manual_outbound` não guarda canal (`backend-crm/routes/leads.py`): o envio individual do app aparece em
  "Todos os canais" e some ao escolher WhatsApp.
- **`VITE_WHATSAPP_UPGRADE_NUMBER` não está no deploy** (`.github/workflows/deploy-frontend-crm.yml`): em produção
  o botão "Tenho interesse" não aparece, nem o "Falar com suporte" da página Assinatura.
- O Agente Local grava um `failed` por tentativa (`jobs_service._handle_whatsapp_report`); o e-mail só grava o
  definitivo.
- Abrir o cartão do lead a partir da linha, para corrigir o telefone de um envio que falhou.
- Busca por nome ou telefone.
