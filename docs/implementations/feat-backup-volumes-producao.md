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

### Fase 2 — Backup do backend-core

**Objetivo:** mesmo módulo adaptado, job no APScheduler existente (`backend-core/app/main.py`), `app/jobs/backup_jobs.py`.

### Fase 3 — Reposição testada

**Objetivo:** `scripts/ops/restaurar_backup.py` (descarrega, descomprime, integrity_check, escreve num caminho à escolha — nunca sobrescreve `/data`), `docs/ops/backup-e-reposicao.md`, teste real de restauro com dados de produção, atualizar `docs/ops/fila-automatica.md` e `_mapa-sistema.md`.

---

## Checks de Validação (*)

### Cenário P1 — Backup local do crm (automático)
- [ ] `pytest backend-crm/tests/test_db_backup.py` passa
- [ ] Cópia gerada passa `PRAGMA integrity_check` e tem as mesmas linhas que a origem
- [ ] Retenção apaga só objetos com mais de 14 dias
- [ ] Sem variáveis, o job não corre e não rebenta o arranque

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
