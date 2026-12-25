/**
 * controllers/architectureController.js
 */
import { randomUUID } from "node:crypto";
import { all, get, run } from "../config/db.js";
import { asyncHandler } from "../middleware/errorHandler.js";

import { solveArchitecture } from "../constraints/architecture.solver.js";

function parseJson(str, fallback = []) {
  if (!str) return fallback;
  try { return JSON.parse(str); } catch { return fallback; }
}

export const getArchitecture = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const services = await all(
    "SELECT * FROM architecture_services WHERE project_id = ? ORDER BY name ASC",
    [pid]
  );
  const events = await all(
    "SELECT * FROM architecture_events WHERE project_id = ? ORDER BY name ASC",
    [pid]
  );
  const adrs = await all(
    "SELECT * FROM architecture_adrs WHERE project_id = ? ORDER BY number ASC",
    [pid]
  );

  const formattedServices = services.map(s => ({ ...s, dependencies: parseJson(s.dependencies, []) }));
  const formattedEvents = events.map(e => ({ ...e, consumers: parseJson(e.consumers, []) }));
  const solver = solveArchitecture({ services: formattedServices, events: formattedEvents, adrs });

  res.json({
    services: formattedServices,
    events: formattedEvents,
    adrs,
    solver,
  });
});

export const validateArchitecture = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const services = await all(
    "SELECT * FROM architecture_services WHERE project_id = ? ORDER BY name ASC",
    [pid]
  );
  const events = await all(
    "SELECT * FROM architecture_events WHERE project_id = ? ORDER BY name ASC",
    [pid]
  );
  const adrs = await all(
    "SELECT * FROM architecture_adrs WHERE project_id = ? ORDER BY number ASC",
    [pid]
  );

  const formattedServices = services.map(s => ({ ...s, dependencies: parseJson(s.dependencies, []) }));
  const formattedEvents = events.map(e => ({ ...e, consumers: parseJson(e.consumers, []) }));
  const analysis = solveArchitecture({ services: formattedServices, events: formattedEvents, adrs });

  res.json(analysis);
});

export const upsertService = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const {
    id, name, type = "service", status = "healthy", runtime,
    instances = 1, latency_p95 = null, cpu_pct = null, error_rate = null,
    dependencies = [],
  } = req.body;

  const now = new Date().toISOString();
  const targetId = id || randomUUID();
  const depsJson = JSON.stringify(dependencies);

  const existing = await get("SELECT id FROM architecture_services WHERE id = ?", [targetId]);
  if (existing) {
    await run(
      `UPDATE architecture_services
       SET name = ?, type = ?, status = ?, runtime = ?, instances = ?,
           latency_p95 = ?, cpu_pct = ?, error_rate = ?, dependencies = ?, updated_at = ?
       WHERE id = ?`,
      [name, type, status, runtime, instances, latency_p95, cpu_pct, error_rate, depsJson, now, targetId]
    );
  } else {
    await run(
      `INSERT INTO architecture_services
       (id, project_id, name, type, status, runtime, instances, latency_p95, cpu_pct, error_rate, dependencies, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [targetId, pid, name, type, status, runtime, instances, latency_p95, cpu_pct, error_rate, depsJson, now, now]
    );
  }

  const row = await get("SELECT * FROM architecture_services WHERE id = ?", [targetId]);
  res.json({ ...row, dependencies: parseJson(row.dependencies, []) });
});

export const deleteService = asyncHandler(async (req, res) => {
  const { id } = req.params;
  await run("DELETE FROM architecture_services WHERE id = ?", [id]);
  res.json({ success: true, id });
});

export const upsertAdr = asyncHandler(async (req, res) => {
  const { pid } = req.params;
  const { id, number, title, status = "accepted", context, decision, consequences, author } = req.body;
  const targetId = id || randomUUID();
  const now = new Date().toISOString();

  const existing = await get("SELECT id FROM architecture_adrs WHERE id = ?", [targetId]);
  if (existing) {
    await run(
      `UPDATE architecture_adrs
       SET number = ?, title = ?, status = ?, context = ?, decision = ?, consequences = ?, author = ?
       WHERE id = ?`,
      [number, title, status, context, decision, consequences, author, targetId]
    );
  } else {
    await run(
      `INSERT INTO architecture_adrs
       (id, project_id, number, title, status, context, decision, consequences, author, decided_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [targetId, pid, number, title, status, context, decision, consequences, author, now]
    );
  }

  const row = await get("SELECT * FROM architecture_adrs WHERE id = ?", [targetId]);
  res.json(row);
});
