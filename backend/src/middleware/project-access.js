import { get } from "../config/db.js";
import { moduleTables, writableModules } from "../config/module-tables.js";
export async function projectAccess(req, res, next) {
  try {
    const project = await get("SELECT id, owner_id FROM projects WHERE id = ?", [req.params.pid]);
    if (!project) return res.status(404).json({ error: "Project not found" });
    if (
      req.user.role !== "project_manager" &&
      project.owner_id !== req.user.id &&
      !(await get("SELECT id FROM project_members WHERE project_id = ? AND user_id = ?", [
        project.id,
        req.user.id,
      ]))
    )
      return res.status(403).json({ error: "Project membership required" });
    if (req.user.role === "client" && !["GET", "HEAD"].includes(req.method))
      return res.status(403).json({ error: "Read-only account" });
    const parts = req.path.split("/").filter(Boolean);
    const module = parts[0] === "records" ? parts[1] : parts[0];
    const requirementModules = [
      "requirements",
      "overview",
      "stakeholders",
      "stories",
      "acceptance",
      "nfr",
      "approvals",
    ];
    if (!["GET", "HEAD"].includes(req.method) && req.user.role !== "project_manager") {
      const allowed = requirementModules.includes(module)
        ? req.user.role === "business_analyst"
        : writableModules[req.user.role]?.includes(module);
      if (!allowed) return res.status(403).json({ error: "Role cannot modify this module" });
    }
    const requirementTables = {
      requirements: ["requirements"],
      overview: ["project_overview"],
      stakeholders: ["stakeholders"],
      stories: ["user_stories"],
      acceptance: ["acceptance_criteria"],
      nfr: ["non_functional_requirements"],
      approvals: ["approvals"],
    };
    const tables = moduleTables[module] || requirementTables[module] || [];
    const identifiers = [req.body?.id, ...parts.slice(1)].filter(
      Boolean,
    );
    for (const id of identifiers)
      for (const table of tables) {
        const row = await get(`SELECT project_id FROM "${table}" WHERE id = ?`, [id]);
        if (row && row.project_id !== project.id)
          return res.status(404).json({ error: "Record not found in this project" });
      }
    for (const [field, table] of Object.entries({
      requirement_id: "requirements",
      story_id: "user_stories",
      parent_id: "requirement_comments",
      table_id: "database_tables",
      screen_id: "ui_screens",
      test_case_id: "test_cases",
    })) {
      const id = req.body?.[field];
      if (
        id &&
        !(await get(`SELECT id FROM "${table}" WHERE id = ? AND project_id = ?`, [id, project.id]))
      )
        return res.status(400).json({ error: `${field} is not in this project` });
    }
    next();
  } catch (error) {
    next(error);
  }
}

export async function aiProjectAccess(req, res, next) {
  try {
    if (req.path === "/health") return next();
    let pid = req.body?.project_id || req.query?.project_id;
    if (req.body?.requirement_id) {
      const row = await get("SELECT project_id FROM requirements WHERE id = ?", [
        req.body.requirement_id,
      ]);
      if (!row) return res.status(404).json({ error: "Requirement not found" });
      if (pid && pid !== row.project_id)
        return res.status(400).json({ error: "Requirement does not belong to this project" });
      pid = row.project_id;
    }
    if (!pid && req.path.startsWith("/pipeline/history/")) pid = req.path.split("/").pop();
    if (!pid) return res.status(400).json({ error: "Project is required" });
    const project = await get("SELECT id, owner_id FROM projects WHERE id = ?", [pid]);
    if (!project) return res.status(404).json({ error: "Project not found" });
    if (
      req.user.role !== "project_manager" &&
      project.owner_id !== req.user.id &&
      !(await get("SELECT id FROM project_members WHERE project_id = ? AND user_id = ?", [
        pid,
        req.user.id,
      ]))
    )
      return res.status(403).json({ error: "Project membership required" });
    if (req.user.role === "client" && req.path !== "/consult" && req.method !== "GET")
      return res.status(403).json({ error: "Read-only account" });
    next();
  } catch (error) {
    next(error);
  }
}
