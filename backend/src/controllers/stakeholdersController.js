/**
 * controllers/stakeholdersController.js
 */
import { randomUUID } from "node:crypto";
import { all, get, run } from "../config/db.js";
import { asyncHandler } from "../middleware/errorHandler.js";

// ── GET /api/v1/projects/:pid/stakeholders ────────────────────────────────────
export const listStakeholders = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const rows = await all(
    "SELECT * FROM stakeholders WHERE project_id = ? ORDER BY created_at",
    [pid]
  );
  res.json({ data: rows });
});

// ── POST /api/v1/projects/:pid/stakeholders ───────────────────────────────────
export const upsertStakeholder = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const now = new Date().toISOString();
  const { id, role, person_name, email = null, notes = null } = req.body;

  if (id) {
    const existing = await get("SELECT id FROM stakeholders WHERE id = ? AND project_id = ?", [id, pid]);
    if (!existing) return res.status(404).json({ error: "Stakeholder not found" });
    await run(
      "UPDATE stakeholders SET role=?, person_name=?, email=?, notes=?, updated_at=? WHERE id=?",
      [role, person_name, email, notes, now, id]
    );
    const row = await get("SELECT * FROM stakeholders WHERE id = ?", [id]);
    return res.json({ data: row });
  }

  const newId = randomUUID();
  await run(
    "INSERT INTO stakeholders (id, project_id, role, person_name, email, notes, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)",
    [newId, pid, role, person_name, email, notes, now, now]
  );
  const row = await get("SELECT * FROM stakeholders WHERE id = ?", [newId]);
  res.status(201).json({ data: row });
});

// ── DELETE /api/v1/projects/:pid/stakeholders/:id ─────────────────────────────
export const deleteStakeholder = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const existing = await get("SELECT id FROM stakeholders WHERE id = ?", [id]);
  if (!existing) return res.status(404).json({ error: "Stakeholder not found" });
  await run("DELETE FROM stakeholders WHERE id = ?", [id]);
  res.json({ ok: true });
});
