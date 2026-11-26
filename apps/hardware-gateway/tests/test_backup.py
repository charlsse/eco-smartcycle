import importlib.util
from pathlib import Path
import sqlite3
import pytest

spec = importlib.util.spec_from_file_location('backup', Path(__file__).resolve().parents[3] / 'scripts/backup-sqlite.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


def test_backup_includes_committed_wal_and_never_overwrites(tmp_path):
    source, target = tmp_path / 'source.sqlite', tmp_path / 'backup.sqlite'
    with sqlite3.connect(source) as conn:
        conn.execute('PRAGMA journal_mode=WAL')
        conn.execute('CREATE TABLE evidence(id TEXT PRIMARY KEY)')
        conn.execute("INSERT INTO evidence VALUES('unresolved-deposit')")
        conn.commit()
        module.backup(source, target)
    with sqlite3.connect(target) as restored:
        assert restored.execute('SELECT id FROM evidence').fetchone()[0] == 'unresolved-deposit'
    with pytest.raises(FileExistsError):
        module.backup(source, target)
    with pytest.raises(ValueError):
        module.backup(source, source)
