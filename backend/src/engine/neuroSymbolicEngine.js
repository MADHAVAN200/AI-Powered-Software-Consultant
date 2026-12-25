import { randomUUID } from "node:crypto";
import { all, run } from "../config/db.js";
import { solveArchitecture } from "../constraints/architecture.solver.js";
import { solveDatabase } from "../constraints/database.solver.js";
import { solveApi } from "../constraints/api.solver.js";
import { solveQA } from "../constraints/qa.solver.js";
import { solveRaci } from "../constraints/raci.solver.js";
import { solveRisks } from "../constraints/risk.solver.js";

const domains = {
  architecture: {
    solve: solveArchitecture,
    tables: {
      services: "architecture_services",
      events: "architecture_events",
      adrs: "architecture_adrs",
    },
  },
  database: {
    solve: solveDatabase,
    tables: {
      tables: "database_tables",
      columns: "database_columns",
      indexes: "database_indexes",
      slowQueries: "database_slow_queries",
    },
  },
  api: { solve: solveApi, tables: { endpoints: "api_endpoints", specs: "api_specs" } },
  tests: {
    solve: solveQA,
    tables: { testCases: "test_cases", testRuns: "test_runs", defects: "test_defects" },
  },
  team: { solve: solveRaci, tables: { members: "team_members", raci: "team_raci" } },
  risks: { solve: solveRisks, tables: { risks: "project_risks" } },
};
const jsonFields = new Set([
  "dependencies",
  "consumers",
  "columns",
  "request_schema",
  "response_schema",
  "steps",
  "tags",
  "participants",
]);
function parseRow(row) {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => {
      if (jsonFields.has(key) && typeof value === "string") {
        try {
          return [key, JSON.parse(value)];
        } catch {
          throw new Error(`Invalid stored JSON in ${key}`);
        }
      }
      return [key, value];
    }),
  );
}
export async function executeNeuroSymbolicPipeline({ domain, projectId }) {
  const normalized = domain === "qa" ? "tests" : domain === "raci" ? "team" : domain;
  const config = domains[normalized];
  if (!config) throw Object.assign(new Error("Unsupported review domain"), { status: 400 });
  const start = performance.now();
  const workspace = {};
  for (const [key, table] of Object.entries(config.tables))
    workspace[key] = (await all(`SELECT * FROM ${table} WHERE project_id = ?`, [projectId])).map(
      parseRow,
    );
  const recordCount = Object.values(workspace).reduce((sum, rows) => sum + rows.length, 0);
  const result = {
    id: randomUUID(),
    domain: normalized,
    projectId,
    createdAt: new Date().toISOString(),
    status: recordCount ? "reviewed" : "no_data",
    recordCount,
    notice:
      "Heuristic checks of saved records only. No live tests, formal proof, or compliance certification is performed.",
    findings: recordCount ? config.solve(workspace) : null,
    durationMs: Math.round(performance.now() - start),
  };
  await run(
    "INSERT INTO ai_analyses(id,project_id,analysis_type,content,created_at) VALUES(?,?,?,?,?)",
    [result.id, projectId, "constraint_review", JSON.stringify(result), result.createdAt],
  );
  return result;
}
