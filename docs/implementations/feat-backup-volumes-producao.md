# Backup da base de dados de produção (os dois volumes do Railway)

**Branch:** `feat/backup-volumes-producao`
**Status:** Em andamento — Fase 1
**Autonomia:** manual
**Origem:** pré-requisito levantado no Plan Mode do contrato da fila automática (04/10/2026; regras em `docs/ops/fila-automatica.md`)

---

## Motivação

Os dados de produção vivem em dois ficheiros SQLite, cada um num volume do
Railway: `backend-core-volume` (51 MB) e `backend-crm-volume` (53 MB), ambos
montados em `/data`. Em 04/10/2026 não havia nenhuma rotina de backup — nem no
código dos backends, nem documentada em `docs/ops/`.

Hoje isso significa que uma alteração errada à estrutura da base de dados, um
ficheiro corrompido ou um volume apagado é perda de dados de clientes sem
volta.

Comportamento desejado: existe uma cópia recente das duas bases de dados
**fora** do volume onde vivem, feita sozinha todos os dias, e está escrito e
testado como se repõe uma cópia.

É também a condição que falta para o agente avaliador da fila automática poder
mandar trabalho para produção sem o utilizador (ver
[`docs/ops/fila-automatica.md`](../ops/fila-automatica.md), "Estado atual").

## Área do sistema

- Railway, ambiente `production`: os dois volumes e os serviços `backend-core`
  e `backend-crm`.
- Job agendado em cada backend + bucket S3-compatível (Cloudflare R2) fora do Railway.
- `docs/ops/` — procedimento de reposição.

---

## Problemas Identificados (estado anterior)

1. **Nenhum backup existe.** Pesquisa por `backup`, `VACUUM INTO` e `.backup(` em `backend-core`, `backend-crm` e `docs/ops` não devolve nada.
2. **Único ponto de falha:** cada base vive só no volume do próprio serviço; apagar o volume ou corromper o ficheiro perde tudo.
3. **Sem procedimento de reposição** escrito nem testado.

## Decisões (Plan Mode, 02/11/2026)

- **Destino:** Cloudflare R2 (API S3), bucket privado, fora do Railway.
- **Frequência/retenção:** diária, 14 dias.
- Cópia feita com `sqlite3.Connection.backup()` (consistente com a base em uso e em modo WAL), nunca copiando o ficheiro à mão.
- Descartado: só backups nativos do Railway — ficam dentro do Railway e não protegem contra perder o projeto/conta.

## Abordagem (*)

```
03:30 UTC (cada backend, sozinho)
  → sqlite3 backup() para ficheiro temporário ao lado da base
  → PRAGMA integrity_check  (falhou? não envia, regista erro)
  → gzip → upload  <servico>/AAAA-MM-DD.db.gz
  → apaga temporário
  → apaga objetos <servico>/ com data > 14 dias
```

Configuração por variáveis do Railway: `BACKUP_S3_ENDPOINT`, `BACKUP_S3_BUCKET`,
`BACKUP_S3_KEY_ID`, `BACKUP_S3_SECRET`. Sem elas o job não corre (dev local intacto);
em produção (`RAILWAY_ENVIRONMENT`) a falta delas regista erro bem visível nos logs.

---

## Plano de Implementação (*)

### Fase 1 — Backup do backend-crm

**Objetivo:** módulo de cópia + upload + retenção e loop diário no `backend-crm`, com testes automáticos.

| Arquivo | O que muda |
|---|---|
| `backend-crm/services/db_backup.py` | novo: snapshot, integrity check, gzip, upload, retenção, leitura de config |
| `backend-crm/app.py` | novo `_db_backup_loop` no `lifespan` (dorme até 03:30 UTC, executa em thread) |
| `backend-crm/requirements.txt` | `boto3` |
| `backend-crm/tests/test_db_backup.py` | novo: cópia íntegra, retenção, sem config não corre |

### Commits Fase 1

| # | Commit | O que foi implementado |
|---|---|---|
| 1 | `4e73954f` | `services/db_backup.py`, `_db_backup_loop` em `app.py`, `boto3`, 6 testes |

### Relatório da Fase 1 — o que mudou na prática

**Antes:** nada copiava a base de dados do CRM; se o volume se perdesse, perdiam-se os leads.
**Agora:** todos os dias às 03:30 UTC o CRM faz uma cópia verificada da base, comprime-a e envia-a para um bucket fora do Railway, guardando 14 dias. Enquanto as 4 variáveis `BACKUP_S3_*` não estiverem no Railway, o backup **não corre** e, em produção, deixa um erro bem visível nos logs.
**Para validar:** Cenário P1 (automático, feito: 6 testes `python -m unittest tests.test_db_backup` passam) e Cenário C1 (só depois de configurar o R2).

### Fase 2 — Backup do backend-core

**Objetivo:** mesmo módulo adaptado, job no APScheduler existente (`backend-core/app/main.py`), `app/jobs/backup_jobs.py`.

### Fase 3 — Reposição testada

**Objetivo:** `scripts/ops/restaurar_backup.py` (descarrega, descomprime, integrity_check, escreve num caminho à escolha — nunca sobrescreve `/data`), `docs/ops/backup-e-reposicao.md`, teste real de restauro com dados de produção, atualizar `docs/ops/fila-automatica.md` e `_mapa-sistema.md`.

---

## Checks de Validação (*)

### Cenário P1 — Backup local do crm (automático)
- [x] `python -m unittest tests.test_db_backup` (em backend-crm) passa
- [x] Cópia gerada passa `PRAGMA integrity_check` e tem as mesmas linhas que a origem
- [x] Retenção apaga só objetos com mais de 14 dias
- [x] Sem variáveis, o job não corre e não rebenta o arranque
- **Validado em:** 02/11/2026 — 6 testes OK, com a base mantida aberta em modo WAL durante a cópia

### Cenário C1 — Produção crm (depois de o utilizador configurar o R2)
- [ ] Objeto `crm/AAAA-MM-DD.db.gz` aparece no bucket após o horário
- [ ] Restauro local do objeto reproduz o nº de leads de produção

### Cenário P2/C2 — core (Fase 2) e Cenário C3 — reposição (Fase 3)
- [ ] a preencher quando a fase começar

---

## Ajustes Possíveis Pós-Implementação

- Alerta ativo (WhatsApp/email) quando o backup falha; hoje só log.
- Backups semanais de longa retenção.
- Criptografia do backup do lado da aplicação (hoje depende do bucket privado do R2).
