"""Conservative duplicate-code repair. Dry-run by default; never guesses text references."""
from contextlib import closing
import argparse
import datetime
import json
import re
import sqlite3
from pathlib import Path
from uuid import uuid4

TABLES = {'requirements': 'REQ', 'user_stories': 'US', 'test_cases': 'TC',
          'test_defects': 'BUG', 'project_risks': 'RSK', 'knowledge_articles': 'KB'}


def identifier(value):
    return '"' + value.replace('"', '""') + '"'


def plan(connection):
    tables = [row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
    fields = {table: [row[1] for row in connection.execute('PRAGMA table_info(' + identifier(table) + ')')] for table in tables}
    changes, blocked = [], []
    for table, prefix in TABLES.items():
        if table not in tables:
            continue
        groups = connection.execute(f'SELECT project_id,code FROM {table} WHERE code IS NOT NULL AND code!=? GROUP BY project_id,code HAVING count(*)>1', ('',)).fetchall()
        reserved = {}
        for project, code in groups:
            references = []
            pattern = re.compile(r'(?<![A-Za-z0-9_-])' + re.escape(code) + r'(?![A-Za-z0-9_-])')
            for other in tables:
                if other in ('record_code_reconciliation', 'security_events', 'schema_migrations'):
                    continue
                columns = fields[other]
                query = 'SELECT * FROM ' + identifier(other)
                params = ()
                if 'project_id' in columns:
                    query += ' WHERE project_id IS ?'
                    params = (project,)
                for row in connection.execute(query, params):
                    for column, value in zip(columns, row):
                        if other == table and column == 'code':
                            continue
                        if isinstance(value, str) and pattern.search(value):
                            references.append({'table': other, 'column': column, 'id': str(row[columns.index('id')]) if 'id' in columns else None, 'created_at': row[columns.index('created_at')] if 'created_at' in columns else None, 'updated_at': row[columns.index('updated_at')] if 'updated_at' in columns else None})
            # A reference written before every later duplicate can only identify the
            # original record. Missing/invalid timestamps still require manual review.
            resolved_history = False
            if references and 'created_at' in fields[table]:
                def timestamp(value):
                    if not value: raise ValueError('Missing timestamp')
                    parsed = datetime.datetime.fromisoformat(value.replace('Z', '+00:00'))
                    return parsed.replace(tzinfo=datetime.timezone.utc) if parsed.tzinfo is None else parsed
                try:
                    dated_candidates = sorted((timestamp(r[1]), r[0]) for r in connection.execute(f'SELECT id,created_at FROM {table} WHERE project_id IS ? AND code=?', (project, code)))
                    births = [entry[0] for entry in dated_candidates]
                    resolved_history = births[0] < births[1] and all(births[0] <= timestamp(ref['created_at']) < births[1] and (not ref['updated_at'] or timestamp(ref['updated_at']) < births[1]) for ref in references)
                except (ValueError, TypeError):
                    pass
            if references and not resolved_history:
                candidate_columns = ['id'] + (['title'] if 'title' in fields[table] else [])
                candidates = [dict(zip(candidate_columns, row)) for row in connection.execute(f'SELECT {",".join(candidate_columns)} FROM {table} WHERE project_id IS ? AND code=? ORDER BY id', (project, code))]
                blocked.append({'table': table, 'project_id': project, 'code': code, 'candidates': candidates, 'references': references})
                continue
            key = (table, project)
            if key not in reserved:
                reserved[key] = {r[0] for r in connection.execute(f'SELECT code FROM {table} WHERE project_id IS ?', (project,))}
            used = reserved[key]
            number = max([int(m.group(1)) for c in used if c and (m := re.fullmatch(re.escape(prefix) + r'-(\d+)', c, re.I))] or [0])
            order = 'created_at,id' if 'created_at' in fields[table] else 'id'
            rows = connection.execute(f'SELECT id FROM {table} WHERE project_id IS ? AND code=? ORDER BY {order}', (project, code)).fetchall()
            if resolved_history:
                rows.sort(key=lambda row: (row[0] != dated_candidates[0][1], row[0]))
            for (record_id,) in rows[1:]:
                number += 1
                new = f'{prefix}-{number:03d}'
                used.add(new)
                changes.append({'table': table, 'project_id': project, 'record_id': record_id, 'old_code': code, 'new_code': new, 'retained_record_id': rows[0][0], 'reference_resolution': 'All stored references predate later duplicates' if resolved_history else 'No stored code references', 'reference_evidence': references})
    return {'changes': changes, 'blocked': blocked}


def reconcile(path, apply=False, backup=None):
    path = Path(path).resolve(strict=True)
    connection = sqlite3.connect(path.as_uri() + ('?mode=rw' if apply else '?mode=ro'), uri=True, timeout=10)
    try:
        connection.execute('PRAGMA foreign_keys=ON')
        connection.execute('BEGIN IMMEDIATE' if apply else 'BEGIN')
        if connection.execute('PRAGMA integrity_check').fetchall() != [('ok',)] or connection.execute('PRAGMA foreign_key_check').fetchall():
            raise RuntimeError('Database integrity checks failed; no changes made')
        result = plan(connection)
        result['applied'] = False
        if apply and result['changes']:
            if not backup:
                raise ValueError('--backup is required when applying changes')
            backup = Path(backup).resolve()
            backup.parent.mkdir(parents=True, exist_ok=True)
            # Exclusive creation prevents accidental overwrites. Backup runs under the writer lock.
            with backup.open('xb'):
                pass
            with closing(sqlite3.connect(path.as_uri() + '?mode=ro', uri=True)) as source, closing(sqlite3.connect(backup)) as target:
                source.backup(target)
                if target.execute('PRAGMA integrity_check').fetchall() != [('ok',)]:
                    raise RuntimeError('Backup integrity check failed')
            batch = str(uuid4())
            timestamp = datetime.datetime.now(datetime.timezone.utc).isoformat()
            connection.execute('CREATE TABLE IF NOT EXISTS record_code_reconciliation(batch_id TEXT,table_name TEXT,record_id TEXT,project_id TEXT,old_code TEXT,new_code TEXT,retained_record_id TEXT,changed_at TEXT,PRIMARY KEY(batch_id,table_name,record_id))')
            for change in result['changes']:
                cursor = connection.execute(f'UPDATE {change["table"]} SET code=? WHERE id=? AND project_id IS ? AND code=?', (change['new_code'], change['record_id'], change['project_id'], change['old_code']))
                if cursor.rowcount != 1:
                    raise RuntimeError('Record changed during reconciliation')
                connection.execute('INSERT INTO record_code_reconciliation VALUES(?,?,?,?,?,?,?,?)', (batch, change['table'], change['record_id'], change['project_id'], change['old_code'], change['new_code'], change['retained_record_id'], timestamp))
            if connection.execute("SELECT 1 FROM sqlite_master WHERE name='security_events'").fetchone():
                connection.execute('INSERT INTO security_events(id,actor_id,action,target_id,metadata,created_at) VALUES(?,?,?,?,?,?)', (str(uuid4()), 'host-administrator', 'records.codes_reconciled', batch, json.dumps({'count': len(result['changes'])}), timestamp))
            result.update(applied=True, batch_id=batch, backup=str(backup))
        connection.commit()
        return result
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('database')
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--backup')
    parser.add_argument('--report', required=True)
    args = parser.parse_args()
    with Path(args.report).open('x', encoding='utf-8') as report:
        result = reconcile(args.database, args.apply, args.backup)
        json.dump(result, report, indent=2)
    print(json.dumps({'applied': result['applied'], 'renamed_records': len(result['changes']), 'blocked_groups': len(result['blocked'])}))
