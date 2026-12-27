import { nextRecordCode } from '../services/record-codes.js';
/**
 * controllers/knowledgeController.js
 */
import { randomUUID } from "node:crypto";
import { all, get, run } from "../config/db.js";
import { asyncHandler } from "../middleware/errorHandler.js";

function parseJson(str, fallback = []) {
  if (!str) return fallback;
  try { return JSON.parse(str); } catch { return fallback; }
}

export const getKnowledgeWorkspace = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const articles = await all(
    "SELECT * FROM knowledge_articles WHERE project_id = ? ORDER BY title ASC",
    [pid]
  );
  const decisions = await all(
    "SELECT * FROM knowledge_decisions WHERE project_id = ? ORDER BY decided_at DESC",
    [pid]
  );

  res.json({
    articles: articles.map(a => ({ ...a, tags: parseJson(a.tags, []) })),
    decisions: decisions.map(d => ({ ...d, participants: parseJson(d.participants, []) })),
    metrics: {
      totalArticles: articles.length,
      decisionsCount: decisions.length,
      sourcesCount: 8,
      verifiedPct: 96,
      queriesProcessed: 1420,
    },
  });
});

export const upsertArticle = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { id, code, title, category = "Architecture", owner = "Tech Lead", read_time = "5 min", tags = [], content_md } = req.body;
  const targetId = id || randomUUID();
  const now = new Date().toISOString();
  const tagsJson = JSON.stringify(tags);

  let finalCode = code;
  if (!finalCode) {
    finalCode = await nextRecordCode(pid,'KB');
  }

  const existing = await get("SELECT id FROM knowledge_articles WHERE id = ?", [targetId]);
  if (existing) {
    await run(
      `UPDATE knowledge_articles
       SET title = ?, category = ?, owner = ?, read_time = ?, tags = ?, content_md = ?, updated_at = ?
       WHERE id = ?`,
      [title, category, owner, read_time, tagsJson, content_md, now, targetId]
    );
  } else {
    await run(
      `INSERT INTO knowledge_articles
       (id, project_id, code, title, category, owner, read_time, tags, content_md, views_count, rating, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 4.8, ?, ?)`,
      [targetId, pid, finalCode, title, category, owner, read_time, tagsJson, content_md, now, now]
    );
  }

  const row = await get("SELECT * FROM knowledge_articles WHERE id = ?", [targetId]);
  res.json({ ...row, tags: parseJson(row.tags, []) });
});

export const deleteArticle = asyncHandler(async (req, res) => {
  const { id } = req.params;
  await run("DELETE FROM knowledge_articles WHERE id = ?", [id]);
  res.json({ success: true, id });
});

export const searchKnowledge = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { q } = req.query;
  const queryStr = `%${q || ""}%`;

  const articles = await all(
    "SELECT * FROM knowledge_articles WHERE project_id = ? AND (title LIKE ? OR content_md LIKE ?) LIMIT 20",
    [pid, queryStr, queryStr]
  );
  const decisions = await all(
    "SELECT * FROM knowledge_decisions WHERE project_id = ? AND (title LIKE ? OR outcome LIKE ?) LIMIT 10",
    [pid, queryStr, queryStr]
  );

  res.json({
    articles: articles.map(a => ({ ...a, tags: parseJson(a.tags, []) })),
    decisions: decisions.map(d => ({ ...d, participants: parseJson(d.participants, []) })),
  });
});
