/**
 * controllers/overviewController.js
 * Project overview — 1-to-1 with project. Supports upsert.
 */
import { randomUUID } from "node:crypto";
import { get, run } from "../config/db.js";
import { asyncHandler } from "../middleware/errorHandler.js";

function deserializeRow(row) {
  if (!row) return null;
  const out = { ...row };
  for (const [k, v] of Object.entries(out)) {
    if (typeof v === "string" &&
        ((v.startsWith("{") && v.endsWith("}")) ||
         (v.startsWith("[") && v.endsWith("]")))) {
      try { out[k] = JSON.parse(v); } catch { /* keep */ }
    }
  }
  return out;
}

// ── GET /api/v1/projects/:pid/overview ───────────────────────────────────────
export const getOverview = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const row = await get("SELECT * FROM project_overview WHERE project_id = ?", [pid]);
  res.json({ data: deserializeRow(row) });
});

// ── PUT /api/v1/projects/:pid/overview ───────────────────────────────────────
export const upsertOverview = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const now     = new Date().toISOString();
  const existing = await get("SELECT id FROM project_overview WHERE project_id = ?", [pid]);

  const fields = [
    "client_name","business_domain","industry","project_type",
    "expected_users","expected_traffic","tech_preference","methodology",
    "timeline","budget","risk_level","problem_statement","current_challenges",
    "business_opportunity","expected_outcome","ai_consultant_summary",
    "priority","status","version","progress",
  ];

  const data = {};
  for (const f of fields) {
    if (f in req.body) data[f] = req.body[f] ?? null;
  }
  data.updated_at = now;

  if (existing) {
    const setClauses = Object.keys(data).map(k => `${k} = ?`).join(", ");
    await run(
      `UPDATE project_overview SET ${setClauses} WHERE project_id = ?`,
      [...Object.values(data), pid]
    );
  } else {
    const id = randomUUID();
    const allFields = { id, project_id: pid, created_at: now, ...data };
    const cols = Object.keys(allFields).join(", ");
    const pls  = Object.keys(allFields).map(() => "?").join(", ");
    await run(
      `INSERT INTO project_overview (${cols}) VALUES (${pls})`,
      Object.values(allFields)
    );
  }

  const row = await get("SELECT * FROM project_overview WHERE project_id = ?", [pid]);
  res.json({ data: deserializeRow(row) });
});
