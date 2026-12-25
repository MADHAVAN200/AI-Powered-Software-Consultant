/**
 * controllers/approvalsController.js
 * Requirement Approvals workflow (multi-stage)
 */
import { randomUUID } from "node:crypto";
import { all, get, run } from "../config/db.js";
import { asyncHandler } from "../middleware/errorHandler.js";

const VALID_STAGES = [
  "business_review","technical_review","architecture_review","qa_review","client_approval",
];
const VALID_STATUSES = ["pending","approved","rejected","changes_requested"];

export const listApprovals = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { requirement_id, status, stage } = req.query;
  let sql = "SELECT * FROM approvals WHERE project_id = ?";
  const params = [pid];
  if (requirement_id) { sql += " AND requirement_id = ?"; params.push(requirement_id); }
  if (status)         { sql += " AND status = ?";         params.push(status); }
  if (stage)          { sql += " AND stage = ?";          params.push(stage); }
  sql += " ORDER BY created_at DESC";
  const rows = await all(sql, params);
  res.json({ data: rows });
});

export const upsertApproval = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const userId  = req.user?.sub ?? "anonymous";
  const now     = new Date().toISOString();
  const {
    id, requirement_id = null, stage, status = "pending",
    comments = null, reviewer_name = null,
  } = req.body;

  if (!VALID_STAGES.includes(stage)) {
    return res.status(422).json({ error: `Invalid stage. Must be one of: ${VALID_STAGES.join(", ")}` });
  }
  if (!VALID_STATUSES.includes(status)) {
    return res.status(422).json({ error: `Invalid status. Must be one of: ${VALID_STATUSES.join(", ")}` });
  }

  const decidedAt = ["approved","rejected","changes_requested"].includes(status) ? now : null;

  if (id) {
    const existing = await get("SELECT id FROM approvals WHERE id = ? AND project_id = ?", [id, pid]);
    if (!existing) return res.status(404).json({ error: "Approval not found" });
    await run(
      `UPDATE approvals SET stage=?,status=?,comments=?,reviewer_name=?,reviewer_id=?,decided_at=?
       WHERE id=?`,
      [stage, status, comments, reviewer_name, userId, decidedAt, id]
    );
    const row = await get("SELECT * FROM approvals WHERE id = ?", [id]);
    return res.json({ data: row });
  }

  const newId = randomUUID();
  await run(
    `INSERT INTO approvals
       (id, project_id, requirement_id, stage, status, comments, reviewer_name,
        reviewer_id, decided_at, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    [newId, pid, requirement_id, stage, status, comments, reviewer_name,
     userId, decidedAt, now]
  );
  const row = await get("SELECT * FROM approvals WHERE id = ?", [newId]);
  res.status(201).json({ data: row });
});

export const deleteApproval = asyncHandler(async (req, res) => {
  const { id } = req.params;
  const existing = await get("SELECT id FROM approvals WHERE id = ?", [id]);
  if (!existing) return res.status(404).json({ error: "Approval not found" });
  await run("DELETE FROM approvals WHERE id = ?", [id]);
  res.json({ ok: true });
});
