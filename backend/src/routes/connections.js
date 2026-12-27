import { Router } from "express";
import { randomUUID } from "node:crypto";
import rateLimit from "express-rate-limit";
import { readFileSync } from "node:fs";
import { all, get, run, transaction } from "../config/db.js";
import { requireAdmin } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import {
  connectionSchema,
  providerSchema,
  encryptCredential,
  decryptCredential,
  collectSnapshot,
} from "../services/connections.js";

const router = Router({ mergeParams: true });
const limit = rateLimit({ windowMs: 60000, max: 12 });
const scope = (pid, provider) => `${pid}:${provider}`;
const publicRow = (row) => ({
  provider: row.provider,
  config: JSON.parse(row.config_json),
  status: row.lease_until > Date.now() ? "syncing" : row.status,
  last_synced_at: row.last_synced_at,
  last_error: row.last_error,
  updated_at: row.updated_at,
  count: JSON.parse(row.snapshot_json).length,
});
// Explicit opt-in demo, isolated from real provider snapshots and credentials.
router.get('/jira/demo', asyncHandler(async (req,res)=>{
  res.set('Cache-Control','no-store').json({demo:true,records:await all('SELECT * FROM jira_demo_issues WHERE project_id=? ORDER BY issue_key',[req.params.pid])});
}));
router.post('/jira/demo', requireAdmin, asyncHandler(async(req,res)=>{
  const examples=JSON.parse(readFileSync(new URL('../config/jira-demo.json',import.meta.url),'utf8'));
  await transaction(async()=>{
    for(const item of examples)await run('INSERT INTO jira_demo_issues(id,project_id,issue_key,title,status,issue_type,priority,created_at) VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(project_id,issue_key) DO NOTHING',[randomUUID(),req.params.pid,item.key,item.title,item.status,item.type,item.priority,new Date().toISOString()]);
  });
  res.json({ok:true});
}));
router.delete('/jira/demo', requireAdmin, asyncHandler(async(req,res)=>{
  await run('DELETE FROM jira_demo_issues WHERE project_id=?',[req.params.pid]);
  res.json({ok:true});
}));
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const rows = await all("SELECT * FROM app_connections WHERE project_id = ?", [req.params.pid]);
    res
      .set("Cache-Control", "no-store")
      .json({ canManage: req.user.role === "project_manager", connections: rows.map(publicRow) });
  }),
);
router.get(
  "/:provider/records",
  asyncHandler(async (req, res) => {
    const provider = providerSchema.parse(req.params.provider);
    const row = await get(
      "SELECT snapshot_json, last_synced_at FROM app_connections WHERE project_id = ? AND provider = ?",
      [req.params.pid, provider],
    );
    res
      .set("Cache-Control", "no-store")
      .json({
        records: row ? JSON.parse(row.snapshot_json) : [],
        last_synced_at: row?.last_synced_at || null,
      });
  }),
);
router.post(
  "/:provider",
  requireAdmin,
  limit,
  asyncHandler(async (req, res) => {
    const { token, ...config } = connectionSchema.parse({
      ...req.body,
      provider: req.params.provider,
    });
    const ciphertext = encryptCredential(token, scope(req.params.pid, config.provider));
    // Verify both resource access and the permissions needed for the first sync.
    await collectSnapshot(config, token, fetch, true);
    const result = await run(
      `INSERT INTO app_connections(project_id,provider,config_json,credential_ciphertext,updated_by,updated_at) VALUES(?,?,?,?,?,?)
    ON CONFLICT(project_id,provider) DO UPDATE SET config_json=excluded.config_json, credential_ciphertext=excluded.credential_ciphertext, updated_by=excluded.updated_by, updated_at=excluded.updated_at, snapshot_json='[]', last_synced_at=NULL, last_error=NULL, status='connected', lease_token=NULL, lease_until=0 WHERE app_connections.lease_until <= ?`,
      [
        req.params.pid,
        config.provider,
        JSON.stringify(config),
        ciphertext,
        req.user.id,
        new Date().toISOString(),
        Date.now(),
      ],
    );
    if (!result.changes)
      return res.status(409).json({ error: "Sync in progress. Retry after it finishes." });
    res.json({ ok: true });
  }),
);
router.post(
  "/:provider/sync",
  requireAdmin,
  limit,
  asyncHandler(async (req, res) => {
    const provider = providerSchema.parse(req.params.provider),
      pid = req.params.pid;
    const lease = randomUUID();
    const acquired = await run(
      "UPDATE app_connections SET lease_token=?, lease_until=? WHERE project_id=? AND provider=? AND lease_until <= ?",
      [lease, Date.now() + 90000, pid, provider, Date.now()],
    );
    if (!acquired.changes)
      return res.status(409).json({ error: "Connection missing or sync already running" });
    try {
      const row = await get("SELECT * FROM app_connections WHERE project_id=? AND provider=?", [
        pid,
        provider,
      ]);
      const records = await collectSnapshot(
        JSON.parse(row.config_json),
        decryptCredential(row.credential_ciphertext, scope(pid, provider)),
      );
      const unique = [
        ...new Map(records.map((record) => [`${record.kind}:${record.id}`, record])).values(),
      ];
      const result = await run(
        `UPDATE app_connections SET snapshot_json=?, status='connected', last_synced_at=?, last_error=NULL, lease_until=0, lease_token=NULL WHERE project_id=? AND provider=? AND lease_token=?`,
        [JSON.stringify(unique), new Date().toISOString(), pid, provider, lease],
      );
      if (!result.changes) return res.status(409).json({ error: "Sync lease expired. Retry." });
      res.json({ ok: true, count: unique.length });
    } catch (error) {
      // Never save upstream bodies, URLs, request headers, or cryptographic errors.
      const message =
        error.status === 502
          ? error.message
          : "Sync failed. Check connectivity and server credential configuration.";
      await run(
        `UPDATE app_connections SET status='error',last_error=?,lease_until=0,lease_token=NULL WHERE project_id=? AND provider=? AND lease_token=?`,
        [message, pid, provider, lease],
      );
      res.status(502).json({ error: message });
    }
  }),
);
router.delete(
  "/:provider",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const provider = providerSchema.parse(req.params.provider);
    const row = await get(
      "SELECT lease_until FROM app_connections WHERE project_id=? AND provider=?",
      [req.params.pid, provider],
    );
    if (row?.lease_until > Date.now())
      return res.status(409).json({ error: "Sync in progress. Retry after it finishes." });
    await run(
      "DELETE FROM app_connections WHERE project_id=? AND provider=? AND lease_until <= ?",
      [req.params.pid, provider, Date.now()],
    );
    res.json({ ok: true });
  }),
);
export default router;
