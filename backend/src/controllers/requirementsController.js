import { nextRecordCode } from '../services/record-codes.js';
/**
 * controllers/requirementsController.js
 * CRUD + workspace loader for the Requirements module.
 * All SQLite access goes through config/db.js helpers (all, get, run).
 */
import { randomUUID } from "node:crypto";
import { all, get, run, transaction } from "../config/db.js";
import { asyncHandler } from "../middleware/errorHandler.js";

// ── Helpers ──────────────────────────────────────────────────────────────────

function serializeJson(val) {
  if (val === null || val === undefined) return null;
  if (typeof val === "object") return JSON.stringify(val);
  return val;
}

function deserializeRow(row) {
  if (!row) return null;
  const out = { ...row };
  for (const [k, v] of Object.entries(out)) {
    if (typeof v === "string" &&
        ((v.startsWith("{") && v.endsWith("}")) ||
         (v.startsWith("[") && v.endsWith("]")))) {
      try { out[k] = JSON.parse(v); } catch { /* keep as string */ }
    }
  }
  return out;
}

const nextReqCode = projectId => nextRecordCode(projectId,'REQ');

// ── GET /api/v1/projects/:pid/requirements/workspace ─────────────────────────
export const getWorkspace = asyncHandler(async (req, res) => {
  const { pid } = req.params;

  const [
    overview, stakeholders, requirements, stories, ac, nfrs,
    analysis, versions, approvals, comments,
  ] = await Promise.all([
    get("SELECT * FROM project_overview WHERE project_id = ?", [pid]),
    all("SELECT * FROM stakeholders WHERE project_id = ? ORDER BY created_at", [pid]),
    all("SELECT * FROM requirements WHERE project_id = ? ORDER BY code", [pid]),
    all("SELECT * FROM user_stories WHERE project_id = ? ORDER BY code", [pid]),
    all("SELECT * FROM acceptance_criteria WHERE project_id = ? ORDER BY created_at", [pid]),
    all("SELECT * FROM non_functional_requirements WHERE project_id = ? ORDER BY category", [pid]),
    get("SELECT * FROM ai_analyses WHERE project_id = ? AND analysis_type NOT LIKE '%_consultation' ORDER BY created_at DESC LIMIT 1", [pid]),
    all("SELECT * FROM requirement_versions WHERE project_id = ? ORDER BY created_at DESC LIMIT 50", [pid]),
    all("SELECT * FROM approvals WHERE project_id = ? ORDER BY created_at DESC", [pid]),
    all("SELECT * FROM requirement_comments WHERE project_id = ? ORDER BY created_at DESC LIMIT 100", [pid]),
  ]);

  res.json({
    overview:            deserializeRow(overview),
    stakeholders:        stakeholders.map(deserializeRow),
    requirements:        requirements.map(deserializeRow),
    stories:             stories.map(deserializeRow),
    acceptance_criteria: ac.map(deserializeRow),
    nfrs:                nfrs.map(deserializeRow),
    analysis:            deserializeRow(analysis),
    versions:            versions.map(deserializeRow),
    approvals:           approvals.map(deserializeRow),
    comments:            comments.map(deserializeRow),
  });
});

// ── GET /api/v1/projects/:pid/requirements ───────────────────────────────────
export const listRequirements = asyncHandler(async (req, res) => {
  const { pid }                                  = req.params;
  const { status, category, priority, search,
          page = 1, limit = 50 }                 = req.query;
  const offset = (Number(page) - 1) * Number(limit);

  let sql    = "SELECT * FROM requirements WHERE project_id = ?";
  let countSql = "SELECT COUNT(*) as total FROM requirements WHERE project_id = ?";
  const params = [pid];

  if (status)   { sql += " AND status = ?";   countSql += " AND status = ?";   params.push(status); }
  if (category) { sql += " AND category = ?"; countSql += " AND category = ?"; params.push(category); }
  if (priority) { sql += " AND priority = ?"; countSql += " AND priority = ?"; params.push(priority); }
  if (search)   {
    sql      += " AND (title LIKE ? OR description LIKE ?)";
    countSql += " AND (title LIKE ? OR description LIKE ?)";
    params.push(`%${search}%`, `%${search}%`);
  }

  sql += ` ORDER BY code LIMIT ? OFFSET ?`;

  const [rows, countRow] = await Promise.all([
    all(sql, [...params, Number(limit), offset]),
    get(countSql, params),
  ]);

  res.json({
    data:  rows.map(deserializeRow),
    total: countRow?.total ?? 0,
    page:  Number(page),
    limit: Number(limit),
  });
});

// ── GET /api/v1/projects/:pid/requirements/:id ───────────────────────────────
export const getRequirement = asyncHandler(async (req, res) => {
  const { pid, id } = req.params;
  const row = await get(
    "SELECT * FROM requirements WHERE id = ? AND project_id = ?",
    [id, pid]
  );
  if (!row) return res.status(404).json({ error: "Requirement not found" });
  res.json({ data: deserializeRow(row) });
});

// ── POST /api/v1/projects/:pid/requirements ──────────────────────────────────
export const createRequirement = asyncHandler(async (req, res) => {
  const { pid }    = req.params;
  const userId     = req.user?.sub ?? "anonymous";
  const code       = req.body.code || await nextReqCode(pid);
  const id         = randomUUID();
  const now        = new Date().toISOString();

  const {
    title, description = null, priority = "medium", status = "draft",
    category = "functional", complexity = null, business_value = null,
    module = null, inputs = null, outputs = null, validation = null,
    ai_estimated_effort = null, business_rule = null,
    ai_tags = "[]",
  } = req.body;

  await run(
    `INSERT INTO requirements
       (id, project_id, created_by, code, title, description, priority, status,
        category, complexity, business_value, module, inputs, outputs, validation,
        ai_estimated_effort, business_rule, ai_tags, version, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)`,
    [id, pid, userId, code, title, description, priority, status, category,
     complexity, business_value, module, inputs, outputs, validation,
     ai_estimated_effort, business_rule, serializeJson(ai_tags), now, now]
  );

  const row = await get("SELECT * FROM requirements WHERE id = ?", [id]);
  res.status(201).json({ data: deserializeRow(row) });
});

// ── PATCH /api/v1/projects/:pid/requirements/:id ─────────────────────────────
export const updateRequirement = asyncHandler(async (req, res) => {
  const { pid, id } = req.params;
  const userId      = req.user?.sub ?? "anonymous";

  const row = await transaction(async () => {
  const existing = await get(
    "SELECT * FROM requirements WHERE id = ? AND project_id = ?",
    [id, pid]
  );
  if (!existing) throw Object.assign(new Error("Requirement not found"),{status:404});

  // Snapshot before update
  await run(
    `INSERT INTO requirement_versions
       (id, project_id, requirement_id, version, snapshot, changed_by, change_summary, created_at)
     VALUES (?,?,?,?,?,?,?,?)`,
    [randomUUID(), pid, id, existing.version ?? 1,
     JSON.stringify(deserializeRow(existing)), userId,
     "Auto snapshot before edit", new Date().toISOString()]
  );

  const allowedFields = [
    "title","description","priority","status","category","complexity",
    "business_value","module","inputs","outputs","validation",
    "ai_estimated_effort","business_rule","ai_tags",
  ];
  const updates = {};
  for (const field of allowedFields) {
    if (field in req.body) {
      updates[field] = field === "ai_tags"
        ? serializeJson(req.body[field])
        : req.body[field];
    }
  }
  updates.version    = (existing.version ?? 1) + 1;
  updates.updated_at = new Date().toISOString();

  const setClauses = Object.keys(updates).map(k => `${k} = ?`).join(", ");
  const values     = Object.values(updates);
  await run(
    `UPDATE requirements SET ${setClauses} WHERE id = ? AND project_id = ?`,
    [...values, id, pid]
  );

  return get("SELECT * FROM requirements WHERE id = ?", [id]);
  });
  res.json({ data: deserializeRow(row) });
});

// ── DELETE /api/v1/projects/:pid/requirements/:id ────────────────────────────
export const deleteRequirement = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const existing = await get(
    "SELECT id FROM requirements WHERE id = ?",
    [id]
  );
  if (!existing) return res.status(404).json({ error: "Requirement not found" });
  await run("DELETE FROM requirements WHERE id = ?", [id]);
  res.json({ ok: true });
});

// ── POST /api/v1/projects/:pid/requirements/:id/comments ─────────────────────
export const addComment = asyncHandler(async (req, res) => {
  const { pid, id } = req.params;
  const userId      = req.user?.sub ?? "anonymous";
  const { body: commentText, author_name = null, parent_id = null } = req.body;

  if (!commentText?.trim()) {
    return res.status(422).json({ error: "comment body is required" });
  }

  const commentId = randomUUID();
  const now       = new Date().toISOString();
  await run(
    `INSERT INTO requirement_comments
       (id, project_id, requirement_id, user_id, comment_text, author_name, parent_id, is_resolved, created_at)
     VALUES (?,?,?,?,?,?,?,0,?)`,
    [commentId, pid, id, userId, commentText, author_name, parent_id, now]
  );
  const row = await get("SELECT * FROM requirement_comments WHERE id = ?", [commentId]);
  res.status(201).json({ data: deserializeRow(row) });
});

// ── GET /api/v1/projects/:pid/requirements/:id/versions ──────────────────────
export const getVersions = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const rows = await all(
    "SELECT * FROM requirement_versions WHERE requirement_id = ? ORDER BY version DESC",
    [id]
  );
  res.json({ data: rows.map(deserializeRow) });
});
