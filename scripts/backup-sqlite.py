"""Create a consistent SQLite backup, including committed WAL data.

Usage: python scripts/backup-sqlite.py SOURCE_DB NEW_BACKUP_FILE
Restore only while both Node services are stopped; see docs/OPERATIONS.md.
"""
import os
import sqlite3
import sys
from pathlib import Path
from contextlib import closing


def backup(source: Path, target: Path):
    source, target = source.resolve(strict=True), target.resolve()
    if source == target:
        raise ValueError('Backup destination must differ from the source')
    target.parent.mkdir(parents=True, exist_ok=True)
    # Exclusive creation avoids accidentally replacing an earlier recovery point.
    fd = os.open(target, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    os.close(fd)
    try:
        with closing(sqlite3.connect(source.as_uri() + '?mode=ro', uri=True)) as src:
            with closing(sqlite3.connect(target)) as dest:
                src.backup(dest, pages=256, sleep=0.1)
                if dest.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
                    raise RuntimeError('Backup integrity check failed')
    except Exception:
        target.unlink(missing_ok=True)
        raise
    print(f'Validated backup: {target}')


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit('Usage: python scripts/backup-sqlite.py SOURCE_DB NEW_BACKUP_FILE')
    backup(Path(sys.argv[1]), Path(sys.argv[2]))
