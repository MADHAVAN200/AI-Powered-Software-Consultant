import importlib.util
import sqlite3
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('backup', Path(__file__).parents[1] / 'scripts/backup-sqlite.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class BackupTests(unittest.TestCase):
    def test_committed_wal_and_no_overwrite(self):
        with tempfile.TemporaryDirectory() as directory:
            source, target = Path(directory) / 'source.db', Path(directory) / 'backup.db'
            connection = sqlite3.connect(source)
            try:
                connection.execute('PRAGMA journal_mode=WAL')
                connection.execute('CREATE TABLE records(value TEXT)')
                connection.execute("INSERT INTO records VALUES('committed')")
                connection.commit()
                module.backup(source, target)
                restored = sqlite3.connect(target)
                try:
                    self.assertEqual(restored.execute('SELECT value FROM records').fetchone()[0], 'committed')
                finally:
                    restored.close()
                with self.assertRaises(FileExistsError):
                    module.backup(source, target)
            finally:
                connection.close()


if __name__ == '__main__':
    unittest.main()
