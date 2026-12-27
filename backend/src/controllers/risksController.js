import { nextRecordCode } from '../services/record-codes.js';
/**
 * controllers/risksController.js
 */
import { randomUUID } from "node:crypto";
import { all, get, run } from "../config/db.js";
import { asyncHandler } from "../middleware/errorHandler.js";

import { solveRisk } from "../constraints/risk.solver.js";

export const getRisksWorkspace = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const risks = await all(
    "SELECT * FROM project_risks WHERE project_id = ? ORDER BY rpn DESC",
    [pid]
  );

  const solver = solveRisk({ risks });

  const total = risks.length;
  const critical = risks.filter(r => r.rpn >= 15).length;
  const high = risks.filter(r => r.rpn >= 10 && r.rpn < 15).length;
  const medium = risks.filter(r => r.rpn >= 5 && r.rpn < 10).length;
  const low = risks.filter(r => r.rpn < 5).length;
  const active = risks.filter(r => r.status === "Active").length;
  const mitigated = risks.filter(r => r.status === "Mitigated").length;

  res.json({
    risks: solver.correctedRisks || risks,
    metrics: {
      total,
      critical,
      high,
      medium,
      low,
      active,
      mitigated,
      overallHealth: solver.metrics.healthScore,
    },
    solver,
  });
});

export const validateRisks = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const risks = await all(
    "SELECT * FROM project_risks WHERE project_id = ? ORDER BY rpn DESC",
    [pid]
  );
  const solver = solveRisk({ risks });
  res.json(solver);
});

export const upsertRisk = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const {
    id, code, title, category = "Technical", description,
    likelihood = 3, impact = 3, status = "Active",
    owner, mitigation, contingency,
  } = req.body;

  const targetId = id || randomUUID();
  const now = new Date().toISOString();
  const calculatedRpn = (Number(likelihood) || 1) * (Number(impact) || 1);

  let finalCode = code;
  if (!finalCode) {
    finalCode = await nextRecordCode(pid,'RSK');
  }

  const existing = await get("SELECT id FROM project_risks WHERE id = ?", [targetId]);
  if (existing) {
    await run(
      `UPDATE project_risks
       SET title = ?, category = ?, description = ?, likelihood = ?, impact = ?,
           rpn = ?, status = ?, owner = ?, mitigation = ?, contingency = ?, updated_at = ?
       WHERE id = ?`,
      [title, category, description, likelihood, impact, calculatedRpn, status, owner, mitigation, contingency, now, targetId]
    );
  } else {
    await run(
      `INSERT INTO project_risks
       (id, project_id, code, title, category, description, likelihood, impact, rpn, status, owner, mitigation, contingency, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [targetId, pid, finalCode, title, category, description, likelihood, impact, calculatedRpn, status, owner, mitigation, contingency, now, now]
    );
  }

  const row = await get("SELECT * FROM project_risks WHERE id = ?", [targetId]);
  res.json(row);
});

export const deleteRisk = asyncHandler(async (req, res) => {
  const { id } = req.params;
  await run("DELETE FROM project_risks WHERE id = ?", [id]);
  res.json({ success: true, id });
});
