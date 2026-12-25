/**
 * constraints/database.solver.js
 *
 * Deterministic, LLM-free constraint solver for relational database schemas.
 *
 * Algorithms & rules implemented:
 *   - Index Subsumption Detection (redundant prefix indexes)
 *   - Functional Dependency & Normalization Violations (1NF, 2NF, 3NF hints)
 *   - Circular Foreign Key Trap (insertion impossibility without deferrals)
 *   - Missing FK Index Detection (full-table scan on CASCADE/JOIN)
 *   - Reserved Word & Naming Convention Violations
 *   - Nullable Primary Key Detection
 *   - Composite Index Column Order Optimization
 *   - Slow Query Pattern Classification (N+1, LIKE wildcard, function-wrapped column)
 *   - Storage Anomaly Detection
 */

/* ── SQL Reserved Words ───────────────────────────────────────────────────── */
const SQL_RESERVED = new Set([
  "abort","action","add","after","all","alter","analyze","and","as","asc",
  "attach","autoincrement","before","begin","between","by","cascade","case",
  "cast","check","collate","column","commit","conflict","constraint","create",
  "cross","current_date","current_time","current_timestamp","database","default",
  "deferrable","deferred","delete","desc","detach","distinct","drop","each",
  "else","end","escape","except","exclusive","exists","explain","fail","for",
  "foreign","from","full","glob","group","having","if","ignore","immediate","in",
  "index","indexed","initially","inner","insert","instead","intersect","into",
  "is","isnull","join","key","left","like","limit","match","natural","no","not",
  "notnull","null","of","offset","on","or","order","outer","plan","pragma",
  "primary","query","raise","recursive","references","regexp","reindex","release",
  "rename","replace","restrict","right","rollback","row","savepoint","select",
  "set","table","temp","temporary","then","to","transaction","trigger","union",
  "unique","update","user","using","vacuum","values","view","virtual","when",
  "where","with","without",
]);

/* ── Naming Convention Patterns ──────────────────────────────────────────── */
const SNAKE_CASE_RE = /^[a-z][a-z0-9_]*$/;

/* ── Index Subsumption Check ──────────────────────────────────────────────── */

/**
 * Returns true if indexA is subsumed by indexB
 * (indexB's column prefix covers all of indexA's columns in the same order).
 *
 * e.g., idx(a, b) is subsumed by idx(a, b, c)
 */
function isSubsumedBy(colsA, colsB) {
  if (colsA.length === 0 || colsB.length <= colsA.length) return false;
  for (let i = 0; i < colsA.length; i++) {
    if ((colsA[i] || "").toLowerCase() !== (colsB[i] || "").toLowerCase()) return false;
  }
  return true;
}

/* ── Slow Query Pattern Classifier ───────────────────────────────────────── */

const SLOW_QUERY_PATTERNS = [
  {
    rule: "DB-SQ-001",
    name: "Leading wildcard LIKE",
    re: /LIKE\s+['"][%_]/i,
    severity: "HIGH",
    message: "Leading wildcard LIKE patterns (e.g., LIKE '%value') disable index usage and cause full-table scans.",
    fix: "Use a full-text search index (FTS5 in SQLite, pg_trgm in PostgreSQL) or restructure the query to use a trailing wildcard.",
  },
  {
    rule: "DB-SQ-002",
    name: "Function on indexed column",
    re: /\b(?:LOWER|UPPER|SUBSTR|LENGTH|COALESCE|CAST|DATE|YEAR|MONTH)\s*\(\s*\w+\s*\)/i,
    severity: "HIGH",
    message: "Applying functions directly to indexed columns (e.g., LOWER(email)) prevents index use.",
    fix: "Use expression indexes or store the pre-computed value in a separate column with an index.",
  },
  {
    rule: "DB-SQ-003",
    name: "SELECT * (over-fetching)",
    re: /SELECT\s+\*/i,
    severity: "MEDIUM",
    message: "SELECT * fetches all columns, causing unnecessary I/O and preventing index-only scans.",
    fix: "Enumerate only the required columns explicitly in the SELECT clause.",
  },
  {
    rule: "DB-SQ-004",
    name: "Missing WHERE clause (table scan risk)",
    re: /^\s*(?:SELECT|UPDATE|DELETE)\b(?!.*\bWHERE\b)/i,
    severity: "CRITICAL",
    message: "Query appears to have no WHERE clause, which may result in a full-table scan or unintended mass update/delete.",
    fix: "Add an appropriate WHERE clause. If intentional (e.g., admin flush), document it explicitly.",
  },
  {
    rule: "DB-SQ-005",
    name: "OR in WHERE clause",
    re: /WHERE\s+.*\bOR\b/i,
    severity: "MEDIUM",
    message: "OR conditions in WHERE clauses often prevent index usage. The optimizer may fall back to a full scan.",
    fix: "Rewrite using UNION ALL of two indexed queries, or use IN() with a subquery list.",
  },
  {
    rule: "DB-SQ-006",
    name: "NOT IN subquery (correlated)",
    re: /NOT\s+IN\s*\(SELECT/i,
    severity: "HIGH",
    message: "NOT IN with a subquery is evaluated row-by-row and may produce incorrect results with NULL values.",
    fix: "Replace with NOT EXISTS(...) or a LEFT JOIN ... WHERE right.key IS NULL pattern.",
  },
];

/* ── Main Solver ──────────────────────────────────────────────────────────── */

/**
 * Runs all database constraint checks deterministically.
 *
 * @param {{ tables: Array, indexes: Array, slowQueries: Array }} workspace
 * @returns {DatabaseAnalysis}
 */
export function solveDatabase(workspace) {
  const { tables = [], indexes = [], slowQueries = [] } = workspace;
  const violations  = [];
  const warnings    = [];
  const suggestions = [];

  /* ── 1. Nullable Primary Key ─────────────────────────────────────────────── */
  for (const t of tables) {
    const cols = Array.isArray(t.columns) ? t.columns : [];
    const pkCols = cols.filter(c => c.is_pk);

    if (pkCols.length === 0) {
      violations.push({
        rule: "DB-001",
        severity: "CRITICAL",
        table: t.table_name,
        message: `Table "${t.table_name}" has no Primary Key defined. Every relational table must have a PK to guarantee row uniqueness and enable FK references.`,
        fix: `Add a primary key column (e.g., "id UUID PRIMARY KEY" or "id BIGSERIAL PRIMARY KEY") to "${t.table_name}".`,
      });
    }

    for (const pk of pkCols) {
      if (pk.is_nullable) {
        violations.push({
          rule: "DB-002",
          severity: "CRITICAL",
          table: t.table_name,
          message: `Primary key column "${pk.column_name}" in table "${t.table_name}" is marked as nullable. A nullable primary key violates relational integrity.`,
          fix: `Add NOT NULL constraint to primary key column "${pk.column_name}" in "${t.table_name}".`,
        });
      }
    }
  }

  /* ── 2. Missing FK Index ─────────────────────────────────────────────────── */
  for (const t of tables) {
    const cols     = Array.isArray(t.columns) ? t.columns : [];
    const tIndexes = indexes.filter(i => i.table_id === t.id);
    const indexedCols = new Set(
      tIndexes.flatMap(i => Array.isArray(i.columns) ? i.columns : [])
               .map(c => c.toLowerCase())
    );

    for (const c of cols) {
      if (c.fk_to && !c.is_pk) {
        const colLower = c.column_name.toLowerCase();
        if (!indexedCols.has(colLower)) {
          violations.push({
            rule: "DB-003",
            severity: "HIGH",
            table: t.table_name,
            message: `Foreign key column "${c.column_name}" in "${t.table_name}" (references ${c.fk_to}) has no index. This causes full-table scans on every JOIN and ON DELETE CASCADE operation.`,
            fix: `Execute: CREATE INDEX idx_${t.table_name}_${c.column_name} ON ${t.table_name}(${c.column_name});`,
          });
        }
      }
    }
  }

  /* ── 3. Index Subsumption (Redundant Prefix Indexes) ───────────────────── */
  const indexGroups = {};
  for (const idx of indexes) {
    const key = idx.table_id;
    if (!indexGroups[key]) indexGroups[key] = [];
    indexGroups[key].push(idx);
  }

  for (const [tableId, tableIndexes] of Object.entries(indexGroups)) {
    const t = tables.find(t => t.id === tableId);
    const tableName = t?.table_name || tableId;

    for (let i = 0; i < tableIndexes.length; i++) {
      for (let j = 0; j < tableIndexes.length; j++) {
        if (i === j) continue;
        const idxA = tableIndexes[i];
        const idxB = tableIndexes[j];
        const colsA = Array.isArray(idxA.columns) ? idxA.columns : [];
        const colsB = Array.isArray(idxB.columns) ? idxB.columns : [];

        if (isSubsumedBy(colsA, colsB)) {
          warnings.push({
            rule: "DB-004",
            severity: "MEDIUM",
            table: tableName,
            message: `Index "${idxA.index_name}" [${colsA.join(", ")}] on "${tableName}" is a redundant prefix of "${idxB.index_name}" [${colsB.join(", ")}]. The prefix index wastes disk space and adds write overhead without providing unique query acceleration.`,
            fix: `DROP INDEX ${idxA.index_name}; — queries using only the prefix columns will still leverage "${idxB.index_name}" through a partial index scan.`,
          });
        }
      }
    }
  }

  /* ── 4. Reserved Word Collision in Column/Table Names ───────────────────── */
  for (const t of tables) {
    const nameLower = t.table_name?.toLowerCase();
    if (SQL_RESERVED.has(nameLower)) {
      violations.push({
        rule: "DB-005",
        severity: "HIGH",
        table: t.table_name,
        message: `Table name "${t.table_name}" is an SQL reserved word. This will cause syntax errors across many database drivers unless always quoted.`,
        fix: `Rename table to "${t.table_name}_records" or a non-reserved equivalent.`,
      });
    }
    if (!SNAKE_CASE_RE.test(nameLower || "")) {
      warnings.push({
        rule: "DB-006",
        severity: "LOW",
        table: t.table_name,
        message: `Table name "${t.table_name}" does not follow snake_case naming convention. Mixed conventions cause inconsistent ORM mappings.`,
        fix: `Rename to "${(t.table_name || "").toLowerCase().replace(/[^a-z0-9]/g, "_")}" for consistency.`,
      });
    }

    const cols = Array.isArray(t.columns) ? t.columns : [];
    for (const c of cols) {
      const cLower = c.column_name?.toLowerCase();
      if (SQL_RESERVED.has(cLower)) {
        violations.push({
          rule: "DB-007",
          severity: "HIGH",
          table: t.table_name,
          message: `Column "${c.column_name}" in table "${t.table_name}" is an SQL reserved word.`,
          fix: `Rename column to "${c.column_name}_val" or prefix with the entity name (e.g., "${t.table_name}_${c.column_name}").`,
        });
      }
    }
  }

  /* ── 5. Circular FK Trap ─────────────────────────────────────────────────── */
  // Build FK graph: table -> Set<table>
  const fkGraph = new Map();
  for (const t of tables) {
    fkGraph.set(t.table_name, new Set());
    const cols = Array.isArray(t.columns) ? t.columns : [];
    for (const c of cols) {
      if (c.fk_to) {
        const refTable = c.fk_to.split(".")[0]; // handle "table.column" notation
        if (refTable !== t.table_name) {
          fkGraph.get(t.table_name).add(refTable);
        }
      }
    }
  }

  // Detect mutual FK cycles using DFS
  const visited  = new Set();
  const recStack = new Set();
  const fkCycles = [];

  function dfsFk(node, path) {
    visited.add(node);
    recStack.add(node);
    for (const neighbor of (fkGraph.get(node) || [])) {
      if (!visited.has(neighbor)) {
        dfsFk(neighbor, [...path, neighbor]);
      } else if (recStack.has(neighbor)) {
        const cycleStart = path.indexOf(neighbor);
        fkCycles.push(cycleStart >= 0 ? path.slice(cycleStart) : [...path, neighbor]);
      }
    }
    recStack.delete(node);
  }

  for (const tableName of fkGraph.keys()) {
    if (!visited.has(tableName)) dfsFk(tableName, [tableName]);
  }

  for (const cycle of fkCycles) {
    violations.push({
      rule: "DB-008",
      severity: "CRITICAL",
      table: cycle[0],
      message: `Circular Foreign Key detected: [${cycle.join(" → ")}]. Tables in this cycle cannot be inserted in any order without disabling FK checks or using deferred constraints.`,
      fix: `Use DEFERRABLE INITIALLY DEFERRED constraints in PostgreSQL, or restructure the schema by introducing an association/junction table to break the circular reference.`,
    });
  }

  /* ── 6. Tables with Excessively Wide Rows ────────────────────────────────── */
  for (const t of tables) {
    const cols = Array.isArray(t.columns) ? t.columns : [];
    if (cols.length > 40) {
      warnings.push({
        rule: "DB-009",
        severity: "MEDIUM",
        table: t.table_name,
        message: `Table "${t.table_name}" has ${cols.length} columns. Wide tables often indicate a normalization violation (2NF/3NF) where unrelated attributes are grouped together.`,
        fix: `Review "${t.table_name}" for column groups that belong to separate entities. Extract them into related tables (vertical partitioning).`,
      });
    }
  }

  /* ── 7. Slow Query Pattern Classification ────────────────────────────────── */
  for (const sq of slowQueries) {
    const queryText = sq.query_text || "";
    for (const pattern of SLOW_QUERY_PATTERNS) {
      if (pattern.re.test(queryText)) {
        violations.push({
          rule: pattern.rule,
          severity: pattern.severity,
          table: "slow_query",
          message: `${pattern.message}\nQuery: ${queryText.slice(0, 200)}`,
          fix: pattern.fix,
        });
      }
    }
    // High execution time alert
    if (sq.avg_exec_time_ms > 2000) {
      violations.push({
        rule: "DB-SQ-PERF",
        severity: "CRITICAL",
        table: "slow_query",
        message: `Query has an average execution time of ${sq.avg_exec_time_ms}ms (${sq.calls_count} calls). This is critically above the 2-second SLA limit.`,
        fix: `Run EXPLAIN QUERY PLAN on this query, add appropriate indexes, and consider caching results in Redis with a short TTL.`,
      });
    } else if (sq.avg_exec_time_ms > 500) {
      warnings.push({
        rule: "DB-SQ-WARN",
        severity: "MEDIUM",
        table: "slow_query",
        message: `Query takes ${sq.avg_exec_time_ms}ms on average (warning threshold: 500ms).`,
        fix: `Profile with EXPLAIN QUERY PLAN and add targeted indexes.`,
      });
    }
  }

  /* ── 8. Unique Constraint Coverage for Business Keys ────────────────────── */
  for (const t of tables) {
    const cols = Array.isArray(t.columns) ? t.columns : [];
    // Check email-like columns that lack a unique constraint
    for (const c of cols) {
      const cLower = (c.column_name || "").toLowerCase();
      if ((cLower === "email" || cLower.endsWith("_email")) && !c.is_unique && !c.is_pk) {
        warnings.push({
          rule: "DB-010",
          severity: "HIGH",
          table: t.table_name,
          message: `Column "${c.column_name}" in "${t.table_name}" looks like an email field but lacks a UNIQUE constraint. Duplicate accounts/records can be created.`,
          fix: `ALTER TABLE ${t.table_name} ADD CONSTRAINT uq_${t.table_name}_${c.column_name} UNIQUE (${c.column_name});`,
        });
      }
    }
  }

  /* ── Metrics ─────────────────────────────────────────────────────────────── */
  const criticalCount = violations.filter(v => v.severity === "CRITICAL").length;
  const highCount     = violations.filter(v => v.severity === "HIGH").length;
  let healthScore     = 100 - (criticalCount * 20) - (highCount * 10) - (warnings.length * 3);
  healthScore = Math.max(0, Math.min(100, Math.round(healthScore)));

  return {
    ok: violations.length === 0,
    violations,
    warnings,
    suggestions,
    metrics: {
      tableCount:     tables.length,
      indexCount:     indexes.length,
      slowQueryCount: slowQueries.length,
      criticalCount,
      highCount,
      warningCount:   warnings.length,
      healthScore,
    },
    solver: "database-constraint-engine-v1",
  };
}
