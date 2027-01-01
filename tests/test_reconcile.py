from contextlib import closing
import importlib.util
import sqlite3
import tempfile
import unittest
from pathlib import Path
spec = importlib.util.spec_from_file_location('reconcile', Path(__file__).parents[1] / 'scripts/reconcile-record-codes.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

class ReconciliationTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.db = Path(self.temp.name) / 'db.sqlite3'
        self.backup = Path(self.temp.name) / 'backup.sqlite3'
        with closing(sqlite3.connect(self.db, isolation_level=None)) as c:
            c.executescript("CREATE TABLE requirements(id TEXT PRIMARY KEY,project_id TEXT,code TEXT,created_at TEXT); CREATE TABLE artifacts(id TEXT,project_id TEXT,content TEXT); INSERT INTO requirements VALUES('a','p','REQ-001','1'),('b','p','REQ-001','2'),('c','p','REQ-007','3');")
    def codes(self, path=None):
        with closing(sqlite3.connect(path or self.db)) as c:
            return c.execute('SELECT id,code FROM requirements ORDER BY id').fetchall()
    def test_dry_run_backup_apply_and_idempotence(self):
        before = self.codes()
        self.assertFalse(module.reconcile(self.db)['applied'])
        self.assertEqual(self.codes(), before)
        result = module.reconcile(self.db, True, self.backup)
        self.assertTrue(result['applied'])
        self.assertEqual(self.codes(self.backup), before)
        self.assertEqual(self.codes(), [('a','REQ-001'),('b','REQ-008'),('c','REQ-007')])
        self.assertEqual(module.reconcile(self.db)['changes'], [])
    def test_ambiguous_text_reference_blocks(self):
        with closing(sqlite3.connect(self.db, isolation_level=None)) as c:
            c.execute("INSERT INTO artifacts VALUES('x','p','See REQ-001 for details')")
        result = module.reconcile(self.db, True, self.backup)
        self.assertEqual(len(result['blocked']), 1)
        self.assertFalse(result['applied'])
    def test_other_project_reference_does_not_block(self):
        with closing(sqlite3.connect(self.db, isolation_level=None)) as c:
            c.execute("INSERT INTO artifacts VALUES('x','other','See REQ-001')")
        self.assertEqual(len(module.reconcile(self.db)['changes']), 1)
    def test_historical_reference_predates_later_duplicate(self):
        with closing(sqlite3.connect(self.db, isolation_level=None)) as c:
            c.execute("ALTER TABLE artifacts ADD COLUMN created_at TEXT")
            c.execute("UPDATE requirements SET created_at=CASE id WHEN 'a' THEN '2026-01-01' ELSE '2026-03-01' END")
            c.execute("INSERT INTO artifacts VALUES('x','p','See REQ-001','2026-02-01')")
        result = module.reconcile(self.db, True, self.backup)
        self.assertTrue(result['applied'])
        self.assertEqual(result['changes'][0]['retained_record_id'], 'a')
        with closing(sqlite3.connect(self.db)) as c:
            self.assertEqual(c.execute('SELECT content FROM artifacts').fetchone()[0], 'See REQ-001')
    def test_reference_after_duplicate_remains_ambiguous(self):
        with closing(sqlite3.connect(self.db, isolation_level=None)) as c:
            c.execute("ALTER TABLE artifacts ADD COLUMN created_at TEXT")
            c.execute("UPDATE requirements SET created_at=CASE id WHEN 'a' THEN '2026-01-01' ELSE '2026-03-01' END")
            c.execute("INSERT INTO artifacts VALUES('x','p','See REQ-001','2026-04-01')")
        self.assertEqual(len(module.reconcile(self.db)['blocked']), 1)
    def test_backup_no_overwrite(self):
        self.backup.write_text('preserve')
        before = self.codes()
        with self.assertRaises(FileExistsError):
            module.reconcile(self.db, True, self.backup)
        self.assertEqual(self.codes(), before)
        self.assertEqual(self.backup.read_text(), 'preserve')
    def test_failure_rolls_back(self):
        with closing(sqlite3.connect(self.db, isolation_level=None)) as c:
            c.execute("CREATE TRIGGER deny BEFORE UPDATE ON requirements BEGIN SELECT RAISE(ABORT,'injected failure'); END")
        before = self.codes()
        with self.assertRaises(sqlite3.IntegrityError):
            module.reconcile(self.db, True, self.backup)
        self.assertEqual(self.codes(), before)

if __name__ == '__main__':
    unittest.main()
