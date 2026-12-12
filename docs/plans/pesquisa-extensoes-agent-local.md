# Extensões de pesquisa — os cartões vendem, o agent-local ainda não executa

> Contexto: nasce de `docs/feedback-pesquisa-e-assistente-ia.md` (notas de 18/04/2026 sobre as
> páginas Pesquisa e Assistente IA, apagadas em 12/12/2026). Quase tudo o que essas notas
> propunham **já está feito** — ver "O que já foi implementado" no fim. Sobra este item.

## M1 — Os módulos de coleta por canal não existem no agent-local

**Prioridade: por definir** (depende de vender o primeiro upsell)

A página Pesquisa mostra 4 cartões de extensão
(`frontend-crm/src/components/prospection-history/AppExtensions.tsx`): `website_audit`,
`instagram_profile`, `linkedin_company`, `google_reviews`. O admin liga-os por utilizador em
`frontend-admin/src/pages/AdminUsers.tsx` → `enabled_extensions` no AI Profile.

**O que falta:** nenhum desses 4 ids é executado em sítio algum. O `agent-local` só tem
`maps_research_runner.py` e `whatsapp_runner.py`; não há pasta `extensions/` nem nada que faça
auditoria de site ou leitura de Instagram/LinkedIn/avaliações. Procurar por `website_audit`,
`instagram_profile`, `linkedin_company` ou `google_reviews` no `agent-local` e no `backend-crm`
não dá resultado nenhum (verificado em 12/12/2026).

**Por desenho, não é um bug:** o cartão bloqueado abre um CTA de "Tenho interesse" para o
WhatsApp do dono, exatamente para não construir canal nenhum antes de haver procura real. O
risco é ligar `enabled_extensions` a um cliente antes de o módulo existir — aí o cartão fica
desbloqueado e não faz nada.

**Quando houver a primeira venda:**
1. Criar `agent-local/extensions/<source_type>.py` — um ficheiro por canal, recebendo a lista de
   empresas da pesquisa base e devolvendo colunas extra.
2. Canais sensíveis a bots (Instagram, LinkedIn) correm no Chrome do utilizador via Selenium, no
   agent-local; canais abertos podem ir por API direta.
3. Confirmar que o ciclo de versões do agent-local é respeitado — ver
   [`_versionamento-agent-local.md`](_versionamento-agent-local.md): empacotamento é sempre a
   última fase.
4. Antes de ligar a extensão a um cliente, confirmar que o módulo dela existe e corre.

**Nota de desalinhamento:** em abril o `website_audit` foi descrito como "já existe —
webscraping de site". Hoje não existe no `agent-local`. Se algum cliente já tem
`website_audit` em `enabled_extensions`, esse cartão está desbloqueado sem executar nada.

---

## O que já foi implementado (não refazer)

Verificado no código em 12/12/2026:

| Proposta de abril | Estado |
|---|---|
| Pesquisa deixar de assumir o nicho "site" | Feito — `backend-crm/routes/prospeccao.py` já não valida proposta fixa |
| Assistente IA aceitar qualquer planilha, com mapeamento de colunas | Feito — `columnMap` + `autoDetectMapping` em `frontend-crm/src/pages/AssistenteIA.tsx` |
| Assistente IA ler o AI Profile ao gerar copy | Feito — `fetch_core_ai_profile` em `backend-crm/routes/assistente_ia.py` |
| Campo `enabled_extensions` por utilizador | Feito — `backend-core/app/models/ai_profile.py`, migração em `db.py`, API em `api/ai_profiles.py` |
| Cartões de extensão com cadeado + CTA de upsell | Feito — `AppExtensions.tsx` na página Pesquisa |
| Painel para o dono ligar extensões por utilizador | Feito — `AdminUsers.tsx` no `frontend-admin` (não no `frontend-crm`, como abril supunha) |
