import sqlite3 from 'sqlite3';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const DB_PATH = resolve('db.sqlite3');
const db = new sqlite3.Database(DB_PATH);

db.all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name", [], (err, rows) => {
  if (err) {
    console.error(err);
    process.exit(1);
  }
  console.log(`Found ${rows.length} tables in ${DB_PATH}:`);
  let pending = rows.length;
  if (pending === 0) process.exit(0);
  for (const r of rows) {
    db.get(`SELECT count(*) as c FROM "${r.name}"`, [], (err2, cRow) => {
      console.log(`  ${r.name.padEnd(30)}: ${cRow ? cRow.c : 'err'} rows`);
      pending--;
      if (pending === 0) {
        db.close();
      }
    });
  }
});
