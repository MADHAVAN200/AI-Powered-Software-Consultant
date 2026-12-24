/**
 * config/db.js
 * SQLite3 singleton — connects to the shared db.sqlite3 file.
 * Exposes a promise-based helper API that mirrors the existing db.ts pattern
 * so logic stays consistent.
 */
import sqlite3 from "sqlite3";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { env } from "./env.js";
import { baseSchema } from './base-schema.js';
import { authSchema } from './auth-schema.js';
import { integrationSchema } from './integration-schema.js';
import { mkdirSync } from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';
import { lifecycleSchema } from './lifecycle-schema.js';
const transactionContext = new AsyncLocalStorage();
let transactionTail = Promise.resolve();
export const inTransaction = () => Boolean(transactionContext.getStore());
export async function transaction(work) {
  if (inTransaction()) return work();
  const previous = transactionTail;
  let release;
  transactionTail = new Promise(resolve => { release = resolve; });
  await previous;
  try { return await isolatedTransaction(work); } finally { release(); }
}
async function isolatedTransaction(work) {
  const connection = await new Promise((resolve, reject) => {
    const db = new sqlite3.Database(DB_PATH, error => error ? reject(error) : resolve(db));
  });
  connection.configure('busyTimeout', 10000);
  try {
    return await transactionContext.run(connection, async () => {
      await exec('PRAGMA foreign_keys=ON; BEGIN IMMEDIATE;');
      try { const result = await work(); await exec('COMMIT'); return result; }
      catch (error) { await exec('ROLLBACK'); throw error; }
    });
  } finally {
    await new Promise((resolve, reject) => connection.close(error => error ? reject(error) : resolve()));
  }
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const DB_PATH = resolve(__dirname, "..", "..", "..", env.DB_PATH);
mkdirSync(dirname(DB_PATH), { recursive: true });

const verbose = sqlite3.verbose();
let _db = null;

/** Returns the singleton sqlite3.Database instance */
function getDb() {
  if (transactionContext.getStore()) return transactionContext.getStore();
  if (_db) return _db;
  _db = new verbose.Database(DB_PATH, (err) => {
    if (err) {
      console.error("❌  Failed to open SQLite database:", err.message);
      process.exit(1);
    }
    console.log(`✅  SQLite connected → ${DB_PATH}`);
  });
  // Enable WAL mode for better concurrency
  _db.run("PRAGMA journal_mode=WAL;");
  _db.run("PRAGMA foreign_keys=ON;");
  _db.configure('busyTimeout', 5000);
  return _db;
}

// ── Promise helpers ──────────────────────────────────────────────────────────

/** SELECT — returns array of rows */
export function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    getDb().all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows ?? []);
    });
  });
}

/** SELECT — returns first row or null */
export function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    getDb().get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row ?? null);
    });
  });
}

/** INSERT / UPDATE / DELETE — returns { changes, lastID } */
export function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    getDb().run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ changes: this.changes, lastID: this.lastID });
    });
  });
}

/** Execute raw multi-statement SQL (no params) */
export function exec(sql) {
  return new Promise((resolve, reject) => {
    getDb().exec(sql, (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

// ── Schema migration ─────────────────────────────────────────────────────────
// Ensures all required tables and indexes exist.
export async function ensureIndexes() {
  await exec(baseSchema);
  await exec(authSchema);
  await exec(integrationSchema);
  await transaction(async () => { await exec(lifecycleSchema); });
  const tableStatements = [
    // Architecture
    `CREATE TABLE IF NOT EXISTS architecture_services (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      type TEXT DEFAULT 'service',
      status TEXT DEFAULT 'healthy',
      runtime TEXT,
      instances INTEGER DEFAULT 1,
      latency_p95 INTEGER DEFAULT NULL,
      cpu_pct INTEGER DEFAULT NULL,
      error_rate REAL DEFAULT NULL,
      dependencies TEXT DEFAULT '[]',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );`,
    `CREATE TABLE IF NOT EXISTS architecture_events (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      producer TEXT,
      consumers TEXT DEFAULT '[]',
      retention TEXT,
      partitions INTEGER DEFAULT 3,
      avg_throughput TEXT,
      schema_url TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );`,
    `CREATE TABLE IF NOT EXISTS architecture_adrs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      number INTEGER,
      title TEXT NOT NULL,
      status TEXT DEFAULT 'accepted',
      context TEXT,
      decision TEXT,
      consequences TEXT,
      author TEXT,
      decided_at TEXT DEFAULT (datetime('now'))
    );`,

    // Database
    `CREATE TABLE IF NOT EXISTS database_tables (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      schema_name TEXT DEFAULT 'public',
      table_name TEXT NOT NULL,
      rows_count INTEGER DEFAULT 0,
      size_bytes TEXT DEFAULT '0 KB',
      description TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );`,
    `CREATE TABLE IF NOT EXISTS database_columns (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      table_id TEXT NOT NULL,
      column_name TEXT NOT NULL,
      data_type TEXT NOT NULL,
      is_pk INTEGER DEFAULT 0,
      is_nullable INTEGER DEFAULT 1,
      is_unique INTEGER DEFAULT 0,
      default_value TEXT,
      fk_to TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );`,
    `CREATE TABLE IF NOT EXISTS database_indexes (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      table_id TEXT,
      table_name TEXT,
      index_name TEXT NOT NULL,
      columns TEXT DEFAULT '[]',
      is_unique INTEGER DEFAULT 0,
      is_used INTEGER DEFAULT 1,
      size TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );`,
    `CREATE TABLE IF NOT EXISTS database_slow_queries (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      query_text TEXT NOT NULL,
      avg_exec_time_ms INTEGER NOT NULL,
      calls_count INTEGER DEFAULT 1,
      last_seen TEXT DEFAULT (datetime('now')),
      recommendation TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );`,

    // API
    `CREATE TABLE IF NOT EXISTS api_endpoints (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      method TEXT NOT NULL,
      path TEXT NOT NULL,
      summary TEXT NOT NULL,
      version TEXT DEFAULT 'v1',
      category TEXT DEFAULT 'REST',
      status TEXT DEFAULT 'active',
      auth_required INTEGER DEFAULT 1,
      latency_ms INTEGER DEFAULT NULL,
      error_rate REAL DEFAULT NULL,
      security_score INTEGER DEFAULT NULL,
      request_schema TEXT DEFAULT '{}',
      response_schema TEXT DEFAULT '{}',
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );`,
    `CREATE TABLE IF NOT EXISTS api_specs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      format TEXT NOT NULL,
      file_path TEXT,
      size TEXT,
      coverage_pct INTEGER DEFAULT NULL,
      content_yaml TEXT,
      updated_at TEXT DEFAULT (datetime('now'))
    );`,

    // Repository
    `CREATE TABLE IF NOT EXISTS repo_metadata (
      id TEXT PRIMARY KEY,
      project_id TEXT UNIQUE NOT NULL,
      repo_url TEXT,
      default_branch TEXT DEFAULT 'main',
      commit_count INTEGER DEFAULT 0,
      pr_count INTEGER DEFAULT 0,
      open_issues INTEGER DEFAULT 0,
      code_health_score INTEGER DEFAULT NULL,
      tech_debt_hours INTEGER DEFAULT NULL,
      lines_of_code INTEGER DEFAULT NULL,
      languages TEXT DEFAULT '[]',
      updated_at TEXT DEFAULT (datetime('now'))
    );`,
    `CREATE TABLE IF NOT EXISTS repo_folders (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      path TEXT NOT NULL,
      files_count INTEGER DEFAULT 1,
      lines_count INTEGER DEFAULT NULL,
      complexity_score INTEGER DEFAULT NULL,
      tech_debt TEXT DEFAULT 'Low',
      coverage INTEGER DEFAULT NULL,
      owner TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );`,
    `CREATE TABLE IF NOT EXISTS repo_pull_requests (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      pr_number INTEGER NOT NULL,
      title TEXT NOT NULL,
      author TEXT NOT NULL,
      branch TEXT NOT NULL,
      status TEXT DEFAULT 'open',
      additions INTEGER DEFAULT 0,
      deletions INTEGER DEFAULT 0,
      ai_review_score INTEGER DEFAULT NULL,
      ai_summary TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );`,

    // UI / UX
    `CREATE TABLE IF NOT EXISTS ui_screens (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      route TEXT NOT NULL,
      status TEXT DEFAULT 'pending',
      wcag_level TEXT DEFAULT NULL,
      contrast_score INTEGER DEFAULT NULL,
      usability_score INTEGER DEFAULT NULL,
      components_count INTEGER DEFAULT NULL,
      issues_count INTEGER DEFAULT 0,
      thumbnail TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );`,
    `CREATE TABLE IF NOT EXISTS ui_audits (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      screen_id TEXT,
      category TEXT,
      severity TEXT,
      rule_name TEXT NOT NULL,
      description TEXT NOT NULL,
      element_selector TEXT,
      recommendation TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );`,

    // Test Cases
    `CREATE TABLE IF NOT EXISTS test_cases (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      code TEXT NOT NULL,
      title TEXT NOT NULL,
      module TEXT NOT NULL,
      category TEXT NOT NULL,
      req_code TEXT,
      story_code TEXT,
      priority TEXT DEFAULT 'P1',
      risk TEXT DEFAULT 'Medium',
      status TEXT DEFAULT 'Pending',
      automated INTEGER DEFAULT 0,
      tester TEXT,
      env TEXT DEFAULT 'staging',
      steps_count INTEGER DEFAULT NULL,
      preconditions TEXT,
      steps TEXT DEFAULT '[]',
      expected_result TEXT,
      last_run TEXT DEFAULT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );`,
    `CREATE TABLE IF NOT EXISTS test_runs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      environment TEXT DEFAULT 'staging',
      status TEXT DEFAULT 'pending',
      passed_count INTEGER DEFAULT 0,
      failed_count INTEGER DEFAULT 0,
      blocked_count INTEGER DEFAULT 0,
      total_count INTEGER DEFAULT 0,
      duration_seconds INTEGER DEFAULT NULL,
      executed_at TEXT DEFAULT (datetime('now'))
    );`,
    `CREATE TABLE IF NOT EXISTS test_defects (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      code TEXT NOT NULL,
      title TEXT NOT NULL,
      severity TEXT DEFAULT 'medium',
      status TEXT DEFAULT 'open',
      test_case_id TEXT,
      assigned_to TEXT,
      steps_to_reproduce TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );`,

    // Risk Analysis
    `CREATE TABLE IF NOT EXISTS project_risks (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      code TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT,
      likelihood INTEGER DEFAULT 2,
      impact INTEGER DEFAULT 3,
      rpn INTEGER DEFAULT 6,
      status TEXT DEFAULT 'Active',
      owner TEXT,
      mitigation TEXT,
      contingency TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );`,

    // Knowledge Hub
    `CREATE TABLE IF NOT EXISTS knowledge_articles (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      code TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      owner TEXT,
      read_time TEXT DEFAULT '5 min',
      tags TEXT DEFAULT '[]',
      content_md TEXT,
      views_count INTEGER DEFAULT 0,
      rating REAL DEFAULT NULL,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );`,
    `CREATE TABLE IF NOT EXISTS knowledge_decisions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      title TEXT NOT NULL,
      outcome TEXT NOT NULL,
      rationale TEXT,
      participants TEXT DEFAULT '[]',
      decided_at TEXT DEFAULT (datetime('now'))
    );`,

    // Team
    `CREATE TABLE IF NOT EXISTS team_members (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      role TEXT NOT NULL,
      capacity_pct INTEGER DEFAULT 100,
      active_tasks INTEGER DEFAULT 0,
      reviews_done INTEGER DEFAULT 0,
      avatar_color TEXT DEFAULT '#3b82f6',
      joined_at TEXT DEFAULT (datetime('now'))
    );`,
    `CREATE TABLE IF NOT EXISTS team_raci (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      activity TEXT NOT NULL,
      responsible TEXT NOT NULL,
      accountable TEXT NOT NULL,
      consulted TEXT NOT NULL,
      informed TEXT NOT NULL
    );`
  ];

  for (const sql of tableStatements) {
    await run(sql);
  }

  const indexes = [
    // requirements
    "CREATE INDEX IF NOT EXISTS idx_req_project      ON requirements(project_id);",
    "CREATE INDEX IF NOT EXISTS idx_req_status       ON requirements(project_id, status);",
    "CREATE INDEX IF NOT EXISTS idx_req_category     ON requirements(project_id, category);",
    "CREATE INDEX IF NOT EXISTS idx_req_priority     ON requirements(project_id, priority);",
    // user_stories
    "CREATE INDEX IF NOT EXISTS idx_story_project    ON user_stories(project_id);",
    "CREATE INDEX IF NOT EXISTS idx_story_req        ON user_stories(requirement_id);",
    // acceptance_criteria
    "CREATE INDEX IF NOT EXISTS idx_ac_req           ON acceptance_criteria(requirement_id);",
    "CREATE INDEX IF NOT EXISTS idx_ac_story         ON acceptance_criteria(story_id);",
    // nfr
    "CREATE INDEX IF NOT EXISTS idx_nfr_project      ON non_functional_requirements(project_id);",
    "CREATE INDEX IF NOT EXISTS idx_nfr_category     ON non_functional_requirements(project_id, category);",
    // approvals
    "CREATE INDEX IF NOT EXISTS idx_approvals_req    ON approvals(requirement_id);",
    "CREATE INDEX IF NOT EXISTS idx_approvals_proj   ON approvals(project_id, status);",
    // comments
    "CREATE INDEX IF NOT EXISTS idx_comments_req     ON requirement_comments(requirement_id);",
    // versions
    "CREATE INDEX IF NOT EXISTS idx_versions_req     ON requirement_versions(requirement_id);",
    // stakeholders
    "CREATE INDEX IF NOT EXISTS idx_stakeholders_proj ON stakeholders(project_id);",
    // ai_analyses
    "CREATE INDEX IF NOT EXISTS idx_ai_analyses_proj ON ai_analyses(project_id, created_at);",
    // activity_log
    "CREATE INDEX IF NOT EXISTS idx_activity_proj   ON activity_log(project_id, created_at);",
    // new indexes
    "CREATE INDEX IF NOT EXISTS idx_arch_svc_proj   ON architecture_services(project_id);",
    "CREATE INDEX IF NOT EXISTS idx_db_tbl_proj     ON database_tables(project_id);",
    "CREATE INDEX IF NOT EXISTS idx_db_col_tbl      ON database_columns(table_id);",
    "CREATE INDEX IF NOT EXISTS idx_api_ep_proj     ON api_endpoints(project_id);",
    "CREATE INDEX IF NOT EXISTS idx_test_proj       ON test_cases(project_id);",
    "CREATE INDEX IF NOT EXISTS idx_risk_proj       ON project_risks(project_id);",
    "CREATE INDEX IF NOT EXISTS idx_kb_proj         ON knowledge_articles(project_id);",
    "CREATE INDEX IF NOT EXISTS idx_team_proj       ON team_members(project_id);",
  ];

  // Add missing columns to existing tables (SQLite ALTER TABLE is limited)
  const alterStatements = [
    // Add ai_tags column to requirements if missing
    `ALTER TABLE requirements ADD COLUMN ai_tags TEXT DEFAULT '[]';`,
    // Add ai_risk_score column to requirements if missing
    `ALTER TABLE requirements ADD COLUMN ai_risk_score INTEGER;`,
    // Add business_rule column to requirements if missing
    `ALTER TABLE requirements ADD COLUMN business_rule TEXT;`,
    // Add priority to non_functional_requirements if missing
    `ALTER TABLE non_functional_requirements ADD COLUMN priority TEXT DEFAULT 'medium';`,
    // Add description to non_functional_requirements if missing
    `ALTER TABLE non_functional_requirements ADD COLUMN description TEXT;`,
    // Add is_resolved to requirement_comments if missing
    `ALTER TABLE requirement_comments ADD COLUMN is_resolved INTEGER DEFAULT 0;`,
    // Add parent_id to requirement_comments if missing (threaded)
    `ALTER TABLE requirement_comments ADD COLUMN parent_id TEXT;`,
    // Add author_name to requirement_comments if missing
    `ALTER TABLE requirement_comments ADD COLUMN author_name TEXT;`,
    // Add change_summary + changed_by to requirement_versions if missing
    `ALTER TABLE requirement_versions ADD COLUMN change_summary TEXT;`,
    `ALTER TABLE requirement_versions ADD COLUMN changed_by TEXT;`,
    // Add snapshot column (JSON blob) to requirement_versions if missing
    `ALTER TABLE requirement_versions ADD COLUMN snapshot TEXT DEFAULT '{}';`,
    // Add tokens_used + model_used to ai_analyses
    `ALTER TABLE ai_analyses ADD COLUMN model_used TEXT;`,
    `ALTER TABLE ai_analyses ADD COLUMN tokens_used INTEGER;`,
    // Add reviewer_name to approvals
    `ALTER TABLE approvals ADD COLUMN reviewer_name TEXT;`,
    `ALTER TABLE approvals ADD COLUMN decided_at TEXT;`,
    // Add current_baseline, notes to nfr
    `ALTER TABLE non_functional_requirements ADD COLUMN current_baseline TEXT;`,
    `ALTER TABLE non_functional_requirements ADD COLUMN notes TEXT;`,
  ];

  for (const sql of alterStatements) {
    try {
      await run(sql);
    } catch (error) {
      if (!error.message.includes('duplicate column name')) throw error;
    }
  }

  for (const sql of indexes) {
    await run(sql);
  }

  const { migrateWorkflows } = await import('./migrations.js');
  await migrateWorkflows();
  console.log("✅  Database tables, indexes and schema migrations applied.");
}


// Called only after the HTTP server has drained all requests.
export async function closeDatabase() {
  await transactionTail;
  if (!_db) return;
  const connection = _db;
  await new Promise((resolve, reject) => connection.close(error => error ? reject(error) : resolve()));
  _db = null;
}
