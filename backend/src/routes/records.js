import { Router } from "express";
import { randomUUID } from "node:crypto";
import { all, get, run } from "../config/db.js";
import { nextRecordCode } from "../services/record-codes.js";
import { moduleTables, writableModules } from "../config/module-tables.js";
import { asyncHandler } from "../middleware/errorHandler.js";

const router = Router({ mergeParams: true });
const protectedFields = new Set(["id", "project_id", "created_at", "updated_at"]);
router.get(
  "/form/options",
  asyncHandler(async (req, res) => {
    const pid = req.params.pid;
    const requirements =
      req.user.role === "client"
        ? []
        : await all(
            "SELECT id,code,title FROM requirements WHERE project_id=? ORDER BY code,title",
            [pid],
          );
    const people =
      req.user.role === "client"
        ? []
        : await all("SELECT DISTINCT name FROM team_members WHERE project_id=? ORDER BY name", [
            pid,
          ]);
    res.set("Cache-Control", "no-store").json({ requirements, people: people.map((p) => p.name) });
  }),
);
router.get(
  "/:module",
  asyncHandler(async (req, res) => {
    const tables = moduleTables[req.params.module];
    if (!tables) return res.status(404).json({ error: "Unknown module" });
    const sections = await Promise.all(
      tables.map(async (table) => {
        const fields = await all(`PRAGMA table_info("${table}")`);
        const count = await get(`SELECT COUNT(*) AS total FROM "${table}" WHERE project_id = ?`, [
          req.params.pid,
        ]);
        const rows = await all(
          `SELECT * FROM "${table}" WHERE project_id = ? ORDER BY rowid DESC LIMIT 500`,
          [req.params.pid],
        );
        return {
          table,
          fields: fields.filter((f) => !protectedFields.has(f.name)),
          rows,
          total: count.total,
        };
      }),
    );
    res.json({
      sections,
      canWrite: writableModules[req.user.role]?.includes(req.params.module) || false,
    });
  }),
);

router.post(
  "/:module/:table",
  asyncHandler(async (req, res) => {
    const { module, table, pid } = req.params;
    if (!moduleTables[module]?.includes(table))
      return res.status(404).json({ error: "Unknown record type" });
    if (!writableModules[req.user.role]?.includes(module))
      return res.status(403).json({ error: "Read-only access" });
    const { id, values } = req.body;
    if (!values || typeof values !== "object" || Array.isArray(values))
      return res.status(400).json({ error: "Record values are required" });
    for (const key of ["repo_url", "design_url"]) {
      if (values[key] == null) continue;
      if (typeof values[key] !== "string" || !URL.canParse(values[key]))
        return res.status(400).json({ error: "Enter a valid web address" });
      const url = new URL(values[key]);
      if (
        !["http:", "https:"].includes(url.protocol) ||
        url.username ||
        url.password ||
        (key === "repo_url" && (url.search || url.hash))
      )
        return res
          .status(400)
          .json({
            error: "Use a web address without credentials and omit repository query parameters",
          });
    }
    if (
      values.review_date != null &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(values.review_date) ||
        !Number.isFinite(Date.parse(values.review_date)) ||
        new Date(values.review_date).toISOString().slice(0, 10) !== values.review_date)
    )
      return res.status(400).json({ error: "Enter a valid review date" });
    for (const key of ["likelihood", "impact"])
      if (
        values[key] != null &&
        (!Number.isInteger(values[key]) || values[key] < 1 || values[key] > 5)
      )
        return res.status(400).json({ error: "Likelihood and impact must be between 1 and 5" });
    if (table === "project_risks" && "impact" in values && "likelihood" in values)
      values.rpn = values.impact && values.likelihood ? values.impact * values.likelihood : null;
    const schema = await all(`PRAGMA table_info("${table}")`);
    const fields = schema.filter((f) => !protectedFields.has(f.name));
    if (Object.keys(values).some((key) => !fields.some((f) => f.name === key)))
      return res.status(400).json({ error: "Unknown or protected field" });
    for (const [key, value] of Object.entries(values)) {
      const field = fields.find((f) => f.name === key);
      if (value === null && field.notnull)
        return res.status(400).json({ error: `${key} is required` });
      if (value !== null && typeof value !== "string" && typeof value !== "number")
        return res.status(400).json({ error: `${key} must be text or a number` });
      if (
        value !== null &&
        /INT|REAL/.test(field.type) &&
        (typeof value !== "number" ||
          !Number.isFinite(value) ||
          (field.type.includes("INT") && !Number.isInteger(value)))
      )
        return res
          .status(400)
          .json({ error: `${key} must be a valid ${field.type.toLowerCase()}` });
      if (
        value !== null &&
        key === "capacity_pct" &&
        (typeof value !== "number" || value < 0 || value > 100)
      )
        return res.status(400).json({ error: "capacity_pct must be between 0 and 100" });
      if (
        value !== null &&
        ["active_tasks", "reviews_done"].includes(key) &&
        (typeof value !== "number" || !Number.isInteger(value) || value < 0)
      )
        return res.status(400).json({ error: `${key} must be a nonnegative integer` });
      if (typeof value === "string" && value.length > 100000)
        return res.status(400).json({ error: `${key} is too long` });
      if (
        [
          "dependencies",
          "consumers",
          "columns",
          "languages",
          "steps",
          "tags",
          "participants",
          "request_schema",
          "response_schema",
        ].includes(key) &&
        value !== null
      ) {
        try {
          JSON.parse(value);
        } catch {
          return res.status(400).json({ error: `${key} must contain valid JSON` });
        }
      }
    }
    // Enforce parent association before accepting foreign identifiers.
    for (const [key, parent] of Object.entries({
      related_requirement_id: "requirements",
      table_id: "database_tables",
      screen_id: "ui_screens",
      test_case_id: "test_cases",
    })) {
      if (
        values[key] &&
        !(await get(`SELECT id FROM "${parent}" WHERE id = ? AND project_id = ?`, [
          values[key],
          pid,
        ]))
      )
        return res.status(400).json({ error: `${key} must belong to this project` });
    }
    if (!id && Object.keys(values).length) {
      const prefix = { test_cases: "TC", project_risks: "RSK", knowledge_articles: "KB" }[table];
      if (prefix && values.code === undefined) values.code = await nextRecordCode(pid, prefix);
      // Legacy schemas supplied measurements and completed reviews for omitted fields.
      const unknown = {
        architecture_services: ["status", "instances"],
        database_tables: ["schema_name", "rows_count", "size_bytes"],
        api_endpoints: ["version", "category", "status", "auth_required"],
        repo_metadata: ["commit_count", "pr_count", "open_issues"],
        ui_screens: ["status", "wcag_level", "components_count", "issues_count"],
        test_cases: ["env", "steps_count", "last_run"],
        project_risks: ["likelihood", "impact", "rpn"],
        knowledge_articles: ["read_time", "views_count"],
      };
      for (const key of unknown[table] || []) {
        if (values[key] === undefined && fields.some((f) => f.name === key && !f.notnull))
          values[key] = null;
      }
      if (table === "test_cases") {
        if (values.status === undefined) values.status = "Pending";
        if (values.automated === undefined) values.automated = 0;
      }
    }
    const keys = Object.keys(values);
    if (!keys.length) return res.status(400).json({ error: "Enter at least one field" });
    const target = id || randomUUID();
    const now = new Date().toISOString();
    if (id) {
      if (!(await get(`SELECT id FROM "${table}" WHERE id = ? AND project_id = ?`, [id, pid])))
        return res.status(404).json({ error: "Record not found" });
      if (schema.some((f) => f.name === "updated_at")) {
        keys.push("updated_at");
        values.updated_at = now;
      }
      await run(
        `UPDATE "${table}" SET ${keys.map((k) => `"${k}" = ?`).join(",")} WHERE id = ? AND project_id = ?`,
        [...keys.map((k) => values[k]), id, pid],
      );
    } else {
      for (const f of fields)
        if (
          f.notnull &&
          f.dflt_value === null &&
          (values[f.name] === undefined || values[f.name] === "")
        )
          return res.status(400).json({ error: `${f.name} is required` });
      // Missing measurements stay NULL even in databases created with old demo defaults.
      for (const f of fields)
        if (
          !(f.name in values) &&
          !f.notnull &&
          /score|latency|cpu_pct|error_rate|coverage|lines_of_code|tech_debt_hours|rating|capacity_pct|active_tasks|reviews_done/.test(
            f.name,
          )
        ) {
          keys.push(f.name);
          values[f.name] = null;
        }
      const insertKeys = ["id", "project_id", ...keys];
      await run(
        `INSERT INTO "${table}" (${insertKeys.map((k) => `"${k}"`).join(",")}) VALUES (${insertKeys.map(() => "?").join(",")})`,
        [target, pid, ...keys.map((k) => values[k])],
      );
    }
    res.json(await get(`SELECT * FROM "${table}" WHERE id = ? AND project_id = ?`, [target, pid]));
  }),
);
export default router;
