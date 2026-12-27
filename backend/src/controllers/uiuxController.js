/**
 * controllers/uiuxController.js
 */
import { randomUUID } from "node:crypto";
import { all, get, run } from "../config/db.js";
import { asyncHandler } from "../middleware/errorHandler.js";

export const getUiuxWorkspace = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const screens = await all("SELECT * FROM ui_screens WHERE project_id = ? ORDER BY name ASC", [pid]);
  const audits = await all("SELECT * FROM ui_audits WHERE project_id = ? ORDER BY severity ASC", [pid]);

  const totalScreens = screens.length;
  const avgWcag = totalScreens > 0 ? Math.round(screens.reduce((acc, s) => acc + (s.contrast_score || 0), 0) / totalScreens) : 100;
  const avgUsability = totalScreens > 0 ? Math.round(screens.reduce((acc, s) => acc + (s.usability_score || 0), 0) / totalScreens) : 100;
  const avgContrast = avgWcag;
  const criticalIssues = audits.filter(a => a.severity === "critical").length;
  const highIssues = audits.filter(a => a.severity === "high").length;
  const overallScore = Math.max(0, Math.min(100, Math.round((avgWcag + avgUsability) / 2) - (criticalIssues * 15 + highIssues * 5)));

  res.json({
    screens,
    audits,
    metrics: {
      totalScreens,
      overallScore,
      wcagScore: avgWcag,
      usabilityScore: avgUsability,
      contrastScore: avgContrast,
      issuesCount: audits.length,
      criticalIssues,
    },
  });
});

export const upsertScreen = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const {
    id, name, route, status = "pending", wcag_level = null,
    contrast_score = null, usability_score = null, components_count = null,
    issues_count = 0, thumbnail,
  } = req.body;

  const targetId = id || randomUUID();
  const now = new Date().toISOString();

  const existing = await get("SELECT id FROM ui_screens WHERE id = ?", [targetId]);
  if (existing) {
    await run(
      `UPDATE ui_screens
       SET name = ?, route = ?, status = ?, wcag_level = ?, contrast_score = ?,
           usability_score = ?, components_count = ?, issues_count = ?, thumbnail = ?, updated_at = ?
       WHERE id = ?`,
      [name, route, status, wcag_level, contrast_score, usability_score, components_count, issues_count, thumbnail, now, targetId]
    );
  } else {
    await run(
      `INSERT INTO ui_screens
       (id, project_id, name, route, status, wcag_level, contrast_score, usability_score, components_count, issues_count, thumbnail, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [targetId, pid, name, route, status, wcag_level, contrast_score, usability_score, components_count, issues_count, thumbnail, now, now]
    );
  }

  const row = await get("SELECT * FROM ui_screens WHERE id = ?", [targetId]);
  res.json(row);
});

export const addAuditFinding = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { screen_id, category = "accessibility", severity = "medium", rule_name, description, element_selector, recommendation } = req.body;
  const id = randomUUID();
  const now = new Date().toISOString();

  await run(
    `INSERT INTO ui_audits
     (id, project_id, screen_id, category, severity, rule_name, description, element_selector, recommendation, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, pid, screen_id, category, severity, rule_name, description, element_selector, recommendation, now]
  );

  const row = await get("SELECT * FROM ui_audits WHERE id = ?", [id]);
  res.json(row);
});
