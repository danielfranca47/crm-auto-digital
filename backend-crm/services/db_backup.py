"""Backup diário do SQLite do CRM para um bucket S3-compatível (Cloudflare R2).

Fluxo: sqlite3 backup() -> integrity_check -> gzip -> upload -> retenção.
Ver docs/ops/backup-e-reposicao.md e docs/implementations/feat-backup-volumes-producao.md.
"""
from __future__ import annotations

import gzip
import logging
import os
import re
import shutil
import sqlite3
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

logger = logging.getLogger(__name__)

SERVICE_NAME = "crm"
RETENTION_DAYS = int(os.getenv("BACKUP_RETENTION_DAYS", "14"))
BACKUP_HOUR_UTC = 3
BACKUP_MINUTE_UTC = 30

_KEY_RE = re.compile(r"^(?P<service>[^/]+)/(?P<date>\d{4}-\d{2}-\d{2})\.db\.gz$")


@dataclass(frozen=True)
class BackupConfig:
    endpoint: str
    bucket: str
    key_id: str
    secret: str


def config_from_env() -> Optional[BackupConfig]:
    """Devolve a configuração ou None se faltar alguma variável."""
    endpoint = os.getenv("BACKUP_S3_ENDPOINT", "").strip()
    bucket = os.getenv("BACKUP_S3_BUCKET", "").strip()
    key_id = os.getenv("BACKUP_S3_KEY_ID", "").strip()
    secret = os.getenv("BACKUP_S3_SECRET", "").strip()
    if not (endpoint and bucket and key_id and secret):
        return None
    return BackupConfig(endpoint, bucket, key_id, secret)


def make_s3_client(cfg: BackupConfig) -> Any:
    import boto3  # import tardio: dev local sem boto3 continua a arrancar

    return boto3.client(
        "s3",
        endpoint_url=cfg.endpoint,
        aws_access_key_id=cfg.key_id,
        aws_secret_access_key=cfg.secret,
        region_name="auto",
    )


def create_snapshot(db_path: str, dest_path: str) -> None:
    """Cópia consistente (segura com a base em uso/WAL) e verificada."""
    src = sqlite3.connect(db_path)
    try:
        dst = sqlite3.connect(dest_path)
        try:
            src.backup(dst)
        finally:
            dst.close()
    finally:
        src.close()

    check = sqlite3.connect(dest_path)
    try:
        result = check.execute("PRAGMA integrity_check").fetchone()
    finally:
        check.close()
    if not result or result[0] != "ok":
        raise RuntimeError(f"integrity_check falhou na cópia: {result}")


def _gzip_file(src_path: str, dest_path: str) -> None:
    with open(src_path, "rb") as f_in, gzip.open(dest_path, "wb", compresslevel=6) as f_out:
        shutil.copyfileobj(f_in, f_out)


def backup_key(now: datetime, service: str = SERVICE_NAME) -> str:
    return f"{service}/{now.strftime('%Y-%m-%d')}.db.gz"


def prune_old_backups(
    client: Any,
    bucket: str,
    now: datetime,
    service: str = SERVICE_NAME,
    retention_days: int = RETENTION_DAYS,
) -> int:
    """Apaga objetos `<service>/AAAA-MM-DD.db.gz` mais velhos que a retenção.

    Só toca em chaves que obedecem exactamente ao padrão — nada mais é apagado.
    """
    cutoff = (now - timedelta(days=retention_days)).date()
    to_delete: list[str] = []
    token: Optional[str] = None
    while True:
        kwargs = {"Bucket": bucket, "Prefix": f"{service}/"}
        if token:
            kwargs["ContinuationToken"] = token
        resp = client.list_objects_v2(**kwargs)
        for obj in resp.get("Contents", []) or []:
            m = _KEY_RE.match(obj["Key"])
            if not m or m.group("service") != service:
                continue
            day = datetime.strptime(m.group("date"), "%Y-%m-%d").date()
            if day < cutoff:
                to_delete.append(obj["Key"])
        if resp.get("IsTruncated"):
            token = resp.get("NextContinuationToken")
        else:
            break
    for key in to_delete:
        client.delete_object(Bucket=bucket, Key=key)
    return len(to_delete)


def run_backup(
    db_path: str,
    client: Any,
    bucket: str,
    now: Optional[datetime] = None,
    service: str = SERVICE_NAME,
    retention_days: int = RETENTION_DAYS,
) -> dict:
    """Executa um backup completo. Lança excepção se algo falhar."""
    now = now or datetime.now(timezone.utc)
    if not os.path.exists(db_path):
        raise FileNotFoundError(f"Base não encontrada: {db_path}")

    snap = f"{db_path}.backup-tmp"
    gz = f"{snap}.gz"
    try:
        create_snapshot(db_path, snap)
        _gzip_file(snap, gz)
        key = backup_key(now, service)
        with open(gz, "rb") as fh:
            client.put_object(Bucket=bucket, Key=key, Body=fh)
        size = os.path.getsize(gz)
    finally:
        for p in (snap, gz):
            try:
                os.remove(p)
            except OSError:
                pass

    pruned = prune_old_backups(client, bucket, now, service, retention_days)
    return {"key": key, "bytes": size, "pruned": pruned}


def run_backup_from_env(db_path: str) -> Optional[dict]:
    """Ponto de entrada do job. Nunca lança — falhas ficam no log como ERROR."""
    cfg = config_from_env()
    if cfg is None:
        if os.getenv("RAILWAY_ENVIRONMENT"):
            logger.error(
                "[db_backup] BACKUP_S3_* não configuradas em produção — "
                "NENHUM backup está a ser feito (ver docs/ops/backup-e-reposicao.md)"
            )
        else:
            logger.info("[db_backup] sem BACKUP_S3_* — backup desligado (dev local)")
        return None
    try:
        result = run_backup(db_path, make_s3_client(cfg), cfg.bucket)
        logger.info(
            "[db_backup] ok key=%s bytes=%d apagados_por_retencao=%d",
            result["key"], result["bytes"], result["pruned"],
        )
        return result
    except Exception as exc:
        logger.error("[db_backup] FALHOU: %s", exc, exc_info=True)
        return None


def seconds_until_next_run(now: Optional[datetime] = None) -> float:
    now = now or datetime.now(timezone.utc)
    target = now.replace(hour=BACKUP_HOUR_UTC, minute=BACKUP_MINUTE_UTC, second=0, microsecond=0)
    if target <= now:
        target += timedelta(days=1)
    return (target - now).total_seconds()
