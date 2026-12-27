/**
 * controllers/databaseController.js
 */
import { randomUUID } from "node:crypto";
import { all, get, run, transaction } from "../config/db.js";
import { asyncHandler } from "../middleware/errorHandler.js";

import { solveDatabase } from "../constraints/database.solver.js";

function parseJson(str, fallback = []) {
  if (!str) return fallback;
  try { return JSON.parse(str); } catch { return fallback; }
}

async function loadFullDatabaseState(pid) {
  const tables = await all(
    "SELECT * FROM database_tables WHERE project_id = ? ORDER BY table_name ASC",
    [pid]
  );
  const columns = await all(
    "SELECT * FROM database_columns WHERE project_id = ? ORDER BY column_name ASC",
    [pid]
  );
  const indexes = await all(
    "SELECT * FROM database_indexes WHERE project_id = ? ORDER BY index_name ASC",
    [pid]
  );
  const slowQueries = await all(
    "SELECT * FROM database_slow_queries WHERE project_id = ? ORDER BY avg_exec_time_ms DESC",
    [pid]
  );

  const tableMap = tables.map(t => ({
    ...t,
    columns: columns.filter(c => c.table_id === t.id),
    indexes: indexes.filter(i => i.table_id === t.id).map(idx => ({ ...idx, columns: parseJson(idx.columns, []) })),
  }));

  const parsedIndexes = indexes.map(i => ({ ...i, columns: parseJson(i.columns, []) }));

  return { tables: tableMap, indexes: parsedIndexes, slowQueries };
}

export const getDatabaseWorkspace = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { tables, indexes, slowQueries } = await loadFullDatabaseState(pid);
  const solver = solveDatabase({ tables, indexes, slowQueries });

  res.json({
    tables,
    indexes,
    slowQueries,
    solver,
  });
});

export const validateDatabase = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { tables, indexes, slowQueries } = await loadFullDatabaseState(pid);
  const solver = solveDatabase({ tables, indexes, slowQueries });
  res.json(solver);
});

export const repairDatabase = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { tables, indexes, slowQueries } = await loadFullDatabaseState(pid);
  const analysis = solveDatabase({ tables, indexes, slowQueries });

  const repairsApplied = [];
  const now = new Date().toISOString();

  // Find missing FK index violations and apply them
  for (const v of analysis.violations) {
    if (v.rule === "DB-002" && v.table && v.column) {
      const targetTable = tables.find(t => t.table_name === v.table);
      if (targetTable) {
        const indexName = `idx_${v.table}_${v.column}`;
        const existingIdx = await get(
          "SELECT id FROM database_indexes WHERE project_id = ? AND index_name = ?",
          [pid, indexName]
        );
        if (!existingIdx) {
          const idxId = randomUUID();
          await run(
            `INSERT INTO database_indexes
             (id, project_id, table_id, index_name, columns, is_unique, index_type, created_at)
             VALUES (?, ?, ?, ?, ?, 0, 'btree', ?)`,
            [idxId, pid, targetTable.id, indexName, JSON.stringify([v.column]), now]
          );
          repairsApplied.push({
            type: "INDEX_CREATED",
            table: v.table,
            column: v.column,
            index_name: indexName,
            rationale: "Added missing index on foreign key to prevent full table scans during joins and cascade deletes.",
          });
        }
      }
    }
  }

  // Re-run solver to get fresh metrics after repair
  const updatedState = await loadFullDatabaseState(pid);
  const updatedAnalysis = solveDatabase(updatedState);

  res.json({
    success: true,
    repairsApplied,
    solverBefore: analysis.metrics,
    solverAfter: updatedAnalysis.metrics,
    remainingViolations: updatedAnalysis.violations,
  });
});

export const upsertTable = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { id, schema_name = "public", table_name, rows_count = 0, size_bytes = "16 KB", description, columns = [] } = req.body;
  const targetId = id || randomUUID();
  const now = new Date().toISOString();

  const result = await transaction(async () => {
  const existing = await get("SELECT id FROM database_tables WHERE id = ?", [targetId]);
  if (existing) {
    await run(
      `UPDATE database_tables
       SET schema_name = ?, table_name = ?, rows_count = ?, size_bytes = ?, description = ?, updated_at = ?
       WHERE id = ?`,
      [schema_name, table_name, rows_count, size_bytes, description, now, targetId]
    );
  } else {
    await run(
      `INSERT INTO database_tables
       (id, project_id, schema_name, table_name, rows_count, size_bytes, description, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [targetId, pid, schema_name, table_name, rows_count, size_bytes, description, now, now]
    );
  }

  // Insert columns if provided
  if (columns.length > 0) {
    await run("DELETE FROM database_columns WHERE table_id = ?", [targetId]);
    for (const c of columns) {
      const colId = c.id || randomUUID();
      await run(
        `INSERT INTO database_columns
         (id, project_id, table_id, column_name, data_type, is_pk, is_nullable, is_unique, default_value, fk_to, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [colId, pid, targetId, c.column_name, c.data_type, c.is_pk ? 1 : 0, c.is_nullable ? 1 : 0, c.is_unique ? 1 : 0, c.default_value || null, c.fk_to || null, now]
      );
    }
  }

  const row = await get("SELECT * FROM database_tables WHERE id = ?", [targetId]);
  const cols = await all("SELECT * FROM database_columns WHERE table_id = ?", [targetId]);
  return { ...row, columns: cols };
  });
  res.json(result);
});

export const deleteTable = asyncHandler(async (req, res) => {
  const { id } = req.params;
  await transaction(async () => {
  await run("DELETE FROM database_columns WHERE table_id = ?", [id]);
  await run("DELETE FROM database_indexes WHERE table_id = ?", [id]);
  await run("DELETE FROM database_tables WHERE id = ?", [id]);
  });
  res.json({ success: true, id });
});

export const addSlowQuery = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { query_text, avg_exec_time_ms, calls_count = 1, recommendation } = req.body;
  const id = randomUUID();
  const now = new Date().toISOString();

  await run(
    `INSERT INTO database_slow_queries
     (id, project_id, query_text, avg_exec_time_ms, calls_count, last_seen, recommendation, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, pid, query_text, avg_exec_time_ms, calls_count, now, recommendation, now]
  );

  const row = await get("SELECT * FROM database_slow_queries WHERE id = ?", [id]);
  res.json(row);
});
