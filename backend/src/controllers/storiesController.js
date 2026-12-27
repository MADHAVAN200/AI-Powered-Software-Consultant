import { nextRecordCode } from '../services/record-codes.js';
/**
 * controllers/storiesController.js
 * User Stories CRUD
 */
import { randomUUID } from "node:crypto";
import { all, get, run } from "../config/db.js";
import { asyncHandler } from "../middleware/errorHandler.js";

const nextStoryCode = projectId => nextRecordCode(projectId,'US');

// ── GET ───────────────────────────────────────────────────────────────────────
export const listStories = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { requirement_id, status, priority } = req.query;
  let sql = "SELECT * FROM user_stories WHERE project_id = ?";
  const params = [pid];
  if (requirement_id) { sql += " AND requirement_id = ?"; params.push(requirement_id); }
  if (status)         { sql += " AND status = ?";         params.push(status); }
  if (priority)       { sql += " AND priority = ?";       params.push(priority); }
  sql += " ORDER BY code";
  const rows = await all(sql, params);
  res.json({ data: rows });
});

export const getStory = asyncHandler(async (req, res) => {
  const { pid, id } = req.params;
  const row = await get("SELECT * FROM user_stories WHERE id = ? AND project_id = ?", [id, pid]);
  if (!row) return res.status(404).json({ error: "Story not found" });
  res.json({ data: row });
});

// ── POST ──────────────────────────────────────────────────────────────────────
export const upsertStory = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const now = new Date().toISOString();
  const {
    id, requirement_id = null, code, as_role, i_want, so_that = null,
    priority = "medium", sprint = null, epic = null, status = "draft",
    story_points = null, risk = null,
  } = req.body;

  if (id) {
    const existing = await get("SELECT id FROM user_stories WHERE id = ? AND project_id = ?", [id, pid]);
    if (!existing) return res.status(404).json({ error: "Story not found" });
    await run(
      `UPDATE user_stories SET requirement_id=?,as_role=?,i_want=?,so_that=?,priority=?,
       sprint=?,epic=?,status=?,story_points=?,risk=?,updated_at=? WHERE id=?`,
      [requirement_id, as_role, i_want, so_that, priority, sprint, epic,
       status, story_points, risk, now, id]
    );
    const row = await get("SELECT * FROM user_stories WHERE id = ?", [id]);
    return res.json({ data: row });
  }

  const newId = randomUUID();
  const finalCode = code || await nextStoryCode(pid);
  await run(
    `INSERT INTO user_stories
       (id, project_id, requirement_id, code, as_role, i_want, so_that, priority,
        sprint, epic, status, story_points, risk, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [newId, pid, requirement_id, finalCode, as_role, i_want, so_that, priority,
     sprint, epic, status, story_points, risk, now, now]
  );
  const row = await get("SELECT * FROM user_stories WHERE id = ?", [newId]);
  res.status(201).json({ data: row });
});

// ── DELETE ────────────────────────────────────────────────────────────────────
export const deleteStory = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const existing = await get("SELECT id FROM user_stories WHERE id = ?", [id]);
  if (!existing) return res.status(404).json({ error: "Story not found" });
  await run("DELETE FROM user_stories WHERE id = ?", [id]);
  res.json({ ok: true });
});
