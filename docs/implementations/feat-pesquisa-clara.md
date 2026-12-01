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

### Fase 2 — Nova página

**Objetivo:** perceber de relance quem recebeu, quem falhou e porquê.

| Arquivo (`frontend-crm/src/`) | O que muda |
|---|---|
| `pages/Pesquisa.tsx` | Composição com React Query |
| `components/prospection-history/` (novo) | Filtro com os números, lista por dia, extensões |
| `lib/prospectionHistory.ts` (novo) | Estados, motivos e agrupamento por dia |
| `services/api.ts` | Tipos e `status` em `prospeccao.history` |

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

### Cenário C1 — Conta real
- [ ] Página Pesquisa: os envios feitos pelo app aparecem, com a hora certa e sem códigos
- [ ] App Gerador de Leads, Histórico: os mesmos envios, sem registros internos

---

## Ajustes Possíveis Pós-Implementação

- `manual_outbound` não guarda canal (`backend-crm/routes/leads.py`): o envio individual do app aparece em
  "Todos os canais" e some ao escolher WhatsApp.
