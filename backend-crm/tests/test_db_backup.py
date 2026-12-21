import gzip
import os
import sqlite3
import sys
import tempfile
import unittest
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.dirname(__file__)))

from services import db_backup  # noqa: E402


class FakeS3:
    def __init__(self):
        self.objects = {}

    def put_object(self, Bucket, Key, Body):
        self.objects[Key] = Body.read()

    def list_objects_v2(self, Bucket, Prefix, ContinuationToken=None):
        return {
            "Contents": [{"Key": k} for k in self.objects if k.startswith(Prefix)],
            "IsTruncated": False,
        }

    def delete_object(self, Bucket, Key):
        self.objects.pop(Key, None)


def _make_db(path, rows=50):
    conn = sqlite3.connect(path)
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("CREATE TABLE leads (id INTEGER PRIMARY KEY, name TEXT)")
    conn.executemany("INSERT INTO leads (name) VALUES (?)", [(f"l{i}",) for i in range(rows)])
    conn.commit()
    return conn  # mantida aberta: simula a base em uso


class DbBackupTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.db = os.path.join(self.tmp.name, "crm.db")
        self.live = _make_db(self.db)
        self.now = datetime(2026, 11, 2, 3, 30, tzinfo=timezone.utc)

    def tearDown(self):
        self.live.close()
        self.tmp.cleanup()

    def test_backup_e_integro_e_tem_as_mesmas_linhas(self):
        s3 = FakeS3()
        result = db_backup.run_backup(self.db, s3, "b", now=self.now)
        self.assertEqual(result["key"], "crm/2026-11-02.db.gz")

        restored = os.path.join(self.tmp.name, "restored.db")
        with open(restored, "wb") as f:
            f.write(gzip.decompress(s3.objects["crm/2026-11-02.db.gz"]))
        conn = sqlite3.connect(restored)
        try:
            self.assertEqual(conn.execute("PRAGMA integrity_check").fetchone()[0], "ok")
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM leads").fetchone()[0], 50)
        finally:
            conn.close()

    def test_nao_deixa_temporarios_no_volume(self):
        db_backup.run_backup(self.db, FakeS3(), "b", now=self.now)
        leftovers = [f for f in os.listdir(self.tmp.name) if "backup-tmp" in f]
        self.assertEqual(leftovers, [])

    def test_retencao_apaga_so_antigos_e_so_chaves_do_padrao(self):
        s3 = FakeS3()
        s3.objects = {
            "crm/2026-10-01.db.gz": b"x",  # > 14 dias
            "crm/2026-10-19.db.gz": b"x",  # > 14 dias (14 dias = 19/10 cutoff 19/10 -> mantém?)
            "crm/2026-10-20.db.gz": b"x",  # dentro
            "crm/notas.txt": b"x",  # fora do padrão: nunca apagar
        }
        pruned = db_backup.prune_old_backups(s3, "b", self.now, retention_days=14)
        # cutoff = 2026-10-19 -> só < 19/10 é apagado
        self.assertEqual(pruned, 1)
        self.assertNotIn("crm/2026-10-01.db.gz", s3.objects)
        self.assertIn("crm/2026-10-19.db.gz", s3.objects)
        self.assertIn("crm/2026-10-20.db.gz", s3.objects)
        self.assertIn("crm/notas.txt", s3.objects)

    def test_sem_config_nao_corre_nem_lanca(self):
        for k in ("BACKUP_S3_ENDPOINT", "BACKUP_S3_BUCKET", "BACKUP_S3_KEY_ID", "BACKUP_S3_SECRET"):
            os.environ.pop(k, None)
        self.assertIsNone(db_backup.run_backup_from_env(self.db))

    def test_base_inexistente_lanca(self):
        with self.assertRaises(FileNotFoundError):
            db_backup.run_backup(os.path.join(self.tmp.name, "nao.db"), FakeS3(), "b", now=self.now)

    def test_proxima_execucao_e_as_0330_utc(self):
        before = datetime(2026, 11, 2, 1, 0, tzinfo=timezone.utc)
        self.assertEqual(db_backup.seconds_until_next_run(before), 2.5 * 3600)
        after = datetime(2026, 11, 2, 4, 0, tzinfo=timezone.utc)
        self.assertEqual(db_backup.seconds_until_next_run(after), 23.5 * 3600)


if __name__ == "__main__":
    unittest.main()
