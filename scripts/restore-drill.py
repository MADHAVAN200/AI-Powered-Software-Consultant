"""Exercise backup and restore on a temporary copy; never replace the live database."""
import importlib.util
import json
import sqlite3
import sys
import tempfile
from contextlib import closing
from pathlib import Path
from shutil import copyfile
spec=importlib.util.spec_from_file_location('backup',Path(__file__).with_name('backup-sqlite.py'))
backup=importlib.util.module_from_spec(spec);spec.loader.exec_module(backup)
source=Path(sys.argv[1])
with tempfile.TemporaryDirectory(prefix='restore-drill-') as directory:
    snapshot=Path(directory)/'snapshot.sqlite3';restored=Path(directory)/'restored.sqlite3'
    backup.backup(source,snapshot)
    copyfile(snapshot,restored)
    with closing(sqlite3.connect(snapshot)) as original, closing(sqlite3.connect(restored)) as recovery:
        assert recovery.execute('PRAGMA integrity_check').fetchall()==[('ok',)]
        assert not recovery.execute('PRAGMA foreign_key_check').fetchall()
        counts={}
        for (table,) in original.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"):
            quoted='"'+table.replace('"','""')+'"'
            before=original.execute('SELECT * FROM '+quoted).fetchall()
            after=recovery.execute('SELECT * FROM '+quoted).fetchall()
            assert before==after,table
            counts[table]=len(after)
        recovery.execute('CREATE TABLE restore_drill_probe(value TEXT)')
        recovery.execute("INSERT INTO restore_drill_probe VALUES('writable')")
        recovery.commit()
    with closing(sqlite3.connect(restored)) as reopened:
        assert reopened.execute('SELECT value FROM restore_drill_probe').fetchone()[0]=='writable'
    print(json.dumps({'ok':True,'tables_verified':len(counts),'records_verified':sum(counts.values()),'checks':['consistent backup','restore to separate path','integrity','foreign keys','exact table contents','write and reopen']},indent=2))
