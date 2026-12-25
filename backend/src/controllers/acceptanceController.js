/**
 * controllers/acceptanceController.js
 * Acceptance Criteria (Given/When/Then) CRUD
 */
import { randomUUID } from "node:crypto";
import { all, get, run } from "../config/db.js";
import { asyncHandler } from "../middleware/errorHandler.js";

export const listAcceptance = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { requirement_id, story_id } = req.query;
  let sql = "SELECT * FROM acceptance_criteria WHERE project_id = ?";
  const params = [pid];
  if (requirement_id) { sql += " AND requirement_id = ?"; params.push(requirement_id); }
  if (story_id)       { sql += " AND story_id = ?";       params.push(story_id); }
  sql += " ORDER BY created_at";
  const rows = await all(sql, params);
  res.json({ data: rows });
});

export const createAcceptance = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { requirement_id = null, story_id = null, given_text, when_text, then_text } = req.body;

  if (!requirement_id && !story_id) {
    return res.status(422).json({ error: "Either requirement_id or story_id is required" });
  }

  const id  = randomUUID();
  const now = new Date().toISOString();
  await run(
    `INSERT INTO acceptance_criteria
       (id, project_id, requirement_id, story_id, given_text, when_text, then_text, created_at)
     VALUES (?,?,?,?,?,?,?,?)`,
    [id, pid, requirement_id, story_id, given_text, when_text, then_text, now]
  );
  const row = await get("SELECT * FROM acceptance_criteria WHERE id = ?", [id]);
  res.status(201).json({ data: row });
});

export const deleteAcceptance = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const existing = await get(
    "SELECT id FROM acceptance_criteria WHERE id = ?",
    [id]
  );
  if (!existing) return res.status(404).json({ error: "Criterion not found" });
  await run("DELETE FROM acceptance_criteria WHERE id = ?", [id]);
  res.json({ ok: true });
});
