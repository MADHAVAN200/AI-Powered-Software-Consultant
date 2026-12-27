/**
 * controllers/nfrController.js
 * Non-Functional Requirements CRUD
 */
import { randomUUID } from "node:crypto";
import { all, get, run } from "../config/db.js";
import { asyncHandler } from "../middleware/errorHandler.js";

const VALID_CATEGORIES = [
  "performance","security","scalability","availability","accessibility",
  "localization","maintainability","compliance","monitoring","logging",
  "backup","recovery","encryption",
];

export const listNfrs = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { category } = req.query;
  let sql = "SELECT * FROM non_functional_requirements WHERE project_id = ?";
  const params = [pid];
  if (category) { sql += " AND category = ?"; params.push(category); }
  sql += " ORDER BY category, created_at";
  const rows = await all(sql, params);
  res.json({ data: rows });
});

export const upsertNfr = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const now = new Date().toISOString();
  const {
    id, category, metric, target_value = null, description = null,
    current_baseline = null, estimated_effort = null, priority = "medium", notes = null,
  } = req.body;

  if (!VALID_CATEGORIES.includes(category)) {
    return res.status(422).json({ error: `Invalid category. Must be one of: ${VALID_CATEGORIES.join(", ")}` });
  }

  if (id) {
    const existing = await get(
      "SELECT id FROM non_functional_requirements WHERE id = ? AND project_id = ?",
      [id, pid]
    );
    if (!existing) return res.status(404).json({ error: "NFR not found" });
    await run(
      `UPDATE non_functional_requirements
       SET category=?,metric=?,target_value=?,description=?,current_baseline=?,
           estimated_effort=?,priority=?,notes=?,updated_at=?
       WHERE id=?`,
      [category, metric, target_value, description, current_baseline,
       estimated_effort, priority, notes, now, id]
    );
    const row = await get("SELECT * FROM non_functional_requirements WHERE id = ?", [id]);
    return res.json({ data: row });
  }

  const newId = randomUUID();
  await run(
    `INSERT INTO non_functional_requirements
       (id, project_id, category, metric, target_value, description, current_baseline,
        estimated_effort, priority, notes, created_at, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [newId, pid, category, metric, target_value, description, current_baseline,
     estimated_effort, priority, notes, now, now]
  );
  const row = await get("SELECT * FROM non_functional_requirements WHERE id = ?", [newId]);
  res.status(201).json({ data: row });
});

export const deleteNfr = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const existing = await get(
    "SELECT id FROM non_functional_requirements WHERE id = ?",
    [id]
  );
  if (!existing) return res.status(404).json({ error: "NFR not found" });
  await run("DELETE FROM non_functional_requirements WHERE id = ?", [id]);
  res.json({ ok: true });
});
