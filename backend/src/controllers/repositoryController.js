/**
 * controllers/repositoryController.js
 */
import { randomUUID } from "node:crypto";
import { all, get, run } from "../config/db.js";
import { asyncHandler } from "../middleware/errorHandler.js";

function parseJson(str, fallback = []) {
  if (!str) return fallback;
  try { return JSON.parse(str); } catch { return fallback; }
}

export const getRepoWorkspace = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const metadata = await get("SELECT * FROM repo_metadata WHERE project_id = ?", [pid]);
  const folders = await all("SELECT * FROM repo_folders WHERE project_id = ? ORDER BY path ASC", [pid]);
  const pullRequests = await all("SELECT * FROM repo_pull_requests WHERE project_id = ? ORDER BY pr_number DESC", [pid]);

  res.json({
    metadata: metadata ? { ...metadata, languages: parseJson(metadata.languages, []) } : null,
    folders,
    pullRequests,
  });
});

export const updateMetadata = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const {
    repo_url, default_branch = "main", commit_count = 0, pr_count = 0,
    open_issues = 0, code_health_score = null, tech_debt_hours = null,
    lines_of_code = null, languages = [],
  } = req.body;

  const now = new Date().toISOString();
  const langJson = JSON.stringify(languages);

  const existing = await get("SELECT id FROM repo_metadata WHERE project_id = ?", [pid]);
  if (existing) {
    await run(
      `UPDATE repo_metadata
       SET repo_url = ?, default_branch = ?, commit_count = ?, pr_count = ?,
           open_issues = ?, code_health_score = ?, tech_debt_hours = ?,
           lines_of_code = ?, languages = ?, updated_at = ?
       WHERE project_id = ?`,
      [repo_url, default_branch, commit_count, pr_count, open_issues, code_health_score, tech_debt_hours, lines_of_code, langJson, now, pid]
    );
  } else {
    const id = randomUUID();
    await run(
      `INSERT INTO repo_metadata
       (id, project_id, repo_url, default_branch, commit_count, pr_count, open_issues, code_health_score, tech_debt_hours, lines_of_code, languages, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, pid, repo_url, default_branch, commit_count, pr_count, open_issues, code_health_score, tech_debt_hours, lines_of_code, langJson, now]
    );
  }

  const row = await get("SELECT * FROM repo_metadata WHERE project_id = ?", [pid]);
  res.json({ ...row, languages: parseJson(row.languages, []) });
});

export const upsertPullRequest = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { id, pr_number, title, author, branch, status = "open", additions = 0, deletions = 0, ai_review_score = null, ai_summary } = req.body;
  const targetId = id || randomUUID();
  const now = new Date().toISOString();

  const existing = await get("SELECT id FROM repo_pull_requests WHERE id = ?", [targetId]);
  if (existing) {
    await run(
      `UPDATE repo_pull_requests
       SET pr_number = ?, title = ?, author = ?, branch = ?, status = ?,
           additions = ?, deletions = ?, ai_review_score = ?, ai_summary = ?
       WHERE id = ?`,
      [pr_number, title, author, branch, status, additions, deletions, ai_review_score, ai_summary, targetId]
    );
  } else {
    await run(
      `INSERT INTO repo_pull_requests
       (id, project_id, pr_number, title, author, branch, status, additions, deletions, ai_review_score, ai_summary, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [targetId, pid, pr_number, title, author, branch, status, additions, deletions, ai_review_score, ai_summary, now]
    );
  }

  const row = await get("SELECT * FROM repo_pull_requests WHERE id = ?", [targetId]);
  res.json(row);
});
