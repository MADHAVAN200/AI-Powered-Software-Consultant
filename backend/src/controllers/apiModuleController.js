/**
 * controllers/apiModuleController.js
 */
import { randomUUID } from "node:crypto";
import { all, get, run } from "../config/db.js";
import { asyncHandler } from "../middleware/errorHandler.js";

import { solveApi, validateOpenApiStructure } from "../constraints/api.solver.js";

function parseJson(str, fallback = {}) {
  if (!str) return fallback;
  try { return JSON.parse(str); } catch { return fallback; }
}

async function loadFullApiState(pid) {
  const endpoints = await all(
    "SELECT * FROM api_endpoints WHERE project_id = ? ORDER BY path ASC",
    [pid]
  );
  const specs = await all(
    "SELECT * FROM api_specs WHERE project_id = ? ORDER BY format ASC",
    [pid]
  );

  const parsedEndpoints = endpoints.map(e => ({
    ...e,
    request_schema: parseJson(e.request_schema, {}),
    response_schema: parseJson(e.response_schema, {}),
  }));

  return { endpoints: parsedEndpoints, specs };
}

export const getApiWorkspace = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { endpoints, specs } = await loadFullApiState(pid);

  const total = endpoints.length;
  const active = endpoints.filter(e => e.status === "active").length;
  const deprecated = endpoints.filter(e => e.status === "deprecated").length;
  const avgLatency = total > 0 ? Math.round(endpoints.reduce((acc, e) => acc + (e.latency_ms || 0), 0) / total) : 0;
  const avgSecurity = total > 0 ? Math.round(endpoints.reduce((acc, e) => acc + (e.security_score || 0), 0) / total) : 100;
  const avgErrorRate = total > 0 ? parseFloat((endpoints.reduce((acc, e) => acc + (parseFloat(e.error_rate) || 0), 0) / total).toFixed(3)) : 0;
  
  // Real documentation coverage: % of endpoints with non-empty schemas & summary
  const documentedCount = endpoints.filter(e => 
    e.summary && 
    ((e.request_schema && Object.keys(e.request_schema).length > 0) || e.method === "GET") &&
    (e.response_schema && Object.keys(e.response_schema).length > 0)
  ).length;
  const docsCoverage = total > 0 ? Math.round((documentedCount / total) * 100) : 100;

  // Run deterministic constraint solver
  const solver = solveApi({ endpoints, specs });

  res.json({
    endpoints,
    specs,
    metrics: {
      total,
      active,
      deprecated,
      avgLatency,
      securityScore: avgSecurity,
      healthScore: solver.metrics?.healthScore ?? 100,
      availability: total > 0 ? parseFloat((100 - avgErrorRate).toFixed(2)) : 100,
      errorRate: avgErrorRate,
      docsCoverage,
    },
    solver,
  });
});

export const validateApi = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { endpoints, specs } = await loadFullApiState(pid);
  const solver = solveApi({ endpoints, specs });
  res.json(solver);
});

export const upsertEndpoint = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const {
    id, method = "GET", path, summary, version = "v1", category = "REST",
    status = "active", auth_required = 1, latency_ms = null, error_rate = null,
    security_score = null, request_schema = {}, response_schema = {},
  } = req.body;

  const targetId = id || randomUUID();
  const now = new Date().toISOString();
  const reqJson = JSON.stringify(request_schema);
  const resJson = JSON.stringify(response_schema);

  const existing = await get("SELECT id FROM api_endpoints WHERE id = ?", [targetId]);
  if (existing) {
    await run(
      `UPDATE api_endpoints
       SET method = ?, path = ?, summary = ?, version = ?, category = ?, status = ?,
           auth_required = ?, latency_ms = ?, error_rate = ?, security_score = ?,
           request_schema = ?, response_schema = ?, updated_at = ?
       WHERE id = ?`,
      [method, path, summary, version, category, status, auth_required ? 1 : 0, latency_ms, error_rate, security_score, reqJson, resJson, now, targetId]
    );
  } else {
    await run(
      `INSERT INTO api_endpoints
       (id, project_id, method, path, summary, version, category, status, auth_required, latency_ms, error_rate, security_score, request_schema, response_schema, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [targetId, pid, method, path, summary, version, category, status, auth_required ? 1 : 0, latency_ms, error_rate, security_score, reqJson, resJson, now, now]
    );
  }

  const row = await get("SELECT * FROM api_endpoints WHERE id = ?", [targetId]);
  res.json({
    ...row,
    request_schema: parseJson(row.request_schema, {}),
    response_schema: parseJson(row.response_schema, {}),
  });
});

export const deleteEndpoint = asyncHandler(async (req, res) => {
  const { id } = req.params;
  await run("DELETE FROM api_endpoints WHERE id = ?", [id]);
  res.json({ success: true, id });
});

export const upsertSpec = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { id, format, file_path, size, coverage_pct = null, content_yaml } = req.body;
  const targetId = id || randomUUID();
  const now = new Date().toISOString();

  const existing = await get("SELECT id FROM api_specs WHERE id = ?", [targetId]);
  if (existing) {
    await run(
      `UPDATE api_specs
       SET format = ?, file_path = ?, size = ?, coverage_pct = ?, content_yaml = ?, updated_at = ?
       WHERE id = ?`,
      [format, file_path, size, coverage_pct, content_yaml, now, targetId]
    );
  } else {
    await run(
      `INSERT INTO api_specs
       (id, project_id, format, file_path, size, coverage_pct, content_yaml, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [targetId, pid, format, file_path, size, coverage_pct, content_yaml, now]
    );
  }

  const row = await get("SELECT * FROM api_specs WHERE id = ?", [targetId]);
  res.json(row);
});
