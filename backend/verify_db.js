import sqlite3 from 'sqlite3';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { all, get, ensureIndexes } from './src/config/db.js';

async function main() {
  await ensureIndexes();
  const rows = await all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name");
  console.log(`Found ${rows.length} tables in configured DB:`);
  let totalRows = 0;
  for (const r of rows) {
    const cRow = await get(`SELECT count(*) as c FROM "${r.name}"`);
    console.log(`  ${r.name.padEnd(32)}: ${cRow.c} rows`);
    totalRows += cRow.c;
  }
  console.log(`\nTOTAL ROWS ACROSS ALL TABLES: ${totalRows}`);
  process.exit(0);
}
main().catch(err => {
  console.error(err);
  process.exit(1);
});
