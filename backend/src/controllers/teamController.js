import { z } from "zod";
/**
 * controllers/teamController.js
 */
import { randomUUID } from "node:crypto";
import { all, get, run } from "../config/db.js";
import { asyncHandler } from "../middleware/errorHandler.js";

import { solveRaci } from "../constraints/raci.solver.js";

export const getTeamWorkspace = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const members = await all("SELECT * FROM team_members WHERE project_id = ? ORDER BY name ASC", [pid]);
  const raci = await all("SELECT * FROM team_raci WHERE project_id = ? ORDER BY activity ASC", [pid]);

  const totalMembers = members.length;
  const capacities = members.map(m=>m.capacity_pct).filter(v=>typeof v==='number'&&Number.isFinite(v));
  const avgCapacity = capacities.length ? Math.round(capacities.reduce((a,b)=>a+b,0)/capacities.length) : null;
  const knownTotal = key => members.length && members.every(m=>typeof m[key]==='number') ? members.reduce((sum,m)=>sum+m[key],0) : null;
  const activeTasks = knownTotal('active_tasks');
  const reviewsDone = knownTotal('reviews_done');

  // Live DB query for open approvals (no mock constant)
  const approvalRow = await get(
    "SELECT count(*) as c FROM approvals WHERE project_id = ? AND status = 'Pending'",
    [pid]
  );
  const openApprovals = approvalRow?.c || 0;

  // Run deterministic RACI constraint solver
  const solver = solveRaci({ members, raci });

  res.json({
    members,
    raci,
    metrics: {
      totalMembers,
      avgCapacity,
      activeTasks,
      reviewsDone,
      openApprovals,
      raciHealthScore: raci.length ? (solver.metrics?.healthScore ?? null) : null,
    },
    solver,
  });
});

export const validateTeamRaci = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const members = await all("SELECT * FROM team_members WHERE project_id = ? ORDER BY name ASC", [pid]);
  const raci = await all("SELECT * FROM team_raci WHERE project_id = ? ORDER BY activity ASC", [pid]);
  const solver = solveRaci({ members, raci });
  res.json(solver);
});

export const upsertMember = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { id, name, email, role, capacity_pct, active_tasks, reviews_done, avatar_color } = z.object({
    id:z.string().min(1).max(200).optional(),name:z.string().trim().min(1).max(200),
    email:z.string().email().max(254),role:z.string().trim().min(1).max(100),
    capacity_pct:z.number().min(0).max(100).nullable().default(null),
    active_tasks:z.number().int().nonnegative().nullable().default(null),
    reviews_done:z.number().int().nonnegative().nullable().default(null),
    avatar_color:z.string().regex(/^#[a-fA-F0-9]{6}$/).default('#3b82f6')
  }).strict().parse(req.body);
  const targetId = id || randomUUID();
  const now = new Date().toISOString();

  const existing = await get("SELECT id FROM team_members WHERE id = ?", [targetId]);
  if (existing) {
    await run(
      `UPDATE team_members
       SET name = ?, email = ?, role = ?, capacity_pct = ?, active_tasks = ?, reviews_done = ?, avatar_color = ?
       WHERE id = ?`,
      [name, email, role, capacity_pct, active_tasks, reviews_done, avatar_color, targetId]
    );
  } else {
    await run(
      `INSERT INTO team_members
       (id, project_id, name, email, role, capacity_pct, active_tasks, reviews_done, avatar_color, joined_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [targetId, pid, name, email, role, capacity_pct, active_tasks, reviews_done, avatar_color, now]
    );
  }

  const row = await get("SELECT * FROM team_members WHERE id = ?", [targetId]);
  res.json(row);
});

export const deleteMember = asyncHandler(async (req, res) => {
  const { id } = req.params;
  await run("DELETE FROM team_members WHERE id = ?", [id]);
  res.json({ success: true, id });
});

export const upsertRaci = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { id, activity, responsible, accountable, consulted, informed } = req.body;
  const targetId = id || randomUUID();

  const existing = await get("SELECT id FROM team_raci WHERE id = ?", [targetId]);
  if (existing) {
    await run(
      `UPDATE team_raci
       SET activity = ?, responsible = ?, accountable = ?, consulted = ?, informed = ?
       WHERE id = ?`,
      [activity, responsible, accountable, consulted, informed, targetId]
    );
  } else {
    await run(
      `INSERT INTO team_raci
       (id, project_id, activity, responsible, accountable, consulted, informed)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [targetId, pid, activity, responsible, accountable, consulted, informed]
    );
  }

  const row = await get("SELECT * FROM team_raci WHERE id = ?", [targetId]);
  res.json(row);
});
