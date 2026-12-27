import { Router } from "express";
import { randomUUID, randomBytes } from "node:crypto";
import { z } from "zod";
import { all, get, run, transaction } from "../config/db.js";
import { requireAuth, requireAdmin } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import {
  roles,
  fail,
  digest,
  passwordHash,
  audit,
  assertAdmin,
  revokeSessions,
} from "../services/identity.js";
const router = Router();
router.use(requireAuth, requireAdmin);
router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
router.get(
  "/",
  asyncHandler(async (req, res) =>
    res.json({
      accounts: await all(
        "SELECT id,email,full_name,role,disabled,created_at FROM accounts ORDER BY email",
      ),
      memberships: await all("SELECT id,project_id,user_id,role FROM project_members"),
      events: await all("SELECT * FROM security_events ORDER BY created_at DESC LIMIT 100"),
    }),
  ),
);
router.post(
  "/",
  asyncHandler(async (req, res) => {
    const data = z
      .object({
        email: z.string().email().max(254),
        full_name: z.string().trim().min(1).max(200),
        role: roles,
      })
      .strict()
      .parse(req.body);
    const id = randomUUID(),
      secret = randomBytes(32).toString("hex");
    const password = await passwordHash(randomBytes(32).toString("hex"));
    await transaction(async () => {
      await assertAdmin(req.user.id);
      if (await get("SELECT id FROM accounts WHERE email=?", [data.email.trim()]))
        fail(409, "Email already registered");
      await run(
        "INSERT INTO accounts(id,email,full_name,role,password_hash,password_salt,created_at) VALUES(?,?,?,?,?,?,?)",
        [
          id,
          data.email.trim().toLowerCase(),
          data.full_name,
          data.role,
          password.hash,
          password.salt,
          new Date().toISOString(),
        ],
      );
      await run("INSERT INTO account_recovery VALUES(?,?,?,?)", [
        digest(secret),
        id,
        new Date(Date.now() + 30 * 60000).toISOString(),
        new Date().toISOString(),
      ]);
      await audit(req.user.id, "account.invited", id, { role: data.role });
    });
    res.status(201).json({ id, recovery_token: secret, expires_in_minutes: 30 });
  }),
);
router.patch(
  "/:id",
  asyncHandler(async (req, res) => {
    const data = z
      .object({
        role: roles.optional(),
        disabled: z.boolean().optional(),
        full_name: z.string().trim().min(1).max(200).optional(),
      })
      .strict()
      .refine((d) => Object.keys(d).length > 0)
      .parse(req.body);
    await transaction(async () => {
      await assertAdmin(req.user.id);
      const current = await get("SELECT * FROM accounts WHERE id=?", [req.params.id]);
      if (!current) fail(404, "Account not found");
      const role = data.role ?? current.role,
        disabled = data.disabled === undefined ? current.disabled : Number(data.disabled);
      if (req.params.id === req.user.id && (disabled || role !== "project_manager"))
        fail(409, "Use another administrator to disable or demote your own account");
      if (
        current.role === "project_manager" &&
        !current.disabled &&
        (disabled || role !== "project_manager") &&
        (
          await get(
            "SELECT count(*) AS n FROM accounts WHERE role='project_manager' AND disabled=0",
          )
        ).n <= 1
      )
        fail(409, "Cannot remove the last active administrator");
      await run("UPDATE accounts SET role=?,disabled=?,full_name=? WHERE id=?", [
        role,
        disabled,
        data.full_name ?? current.full_name,
        current.id,
      ]);
      await run("DELETE FROM account_recovery WHERE user_id=?", [current.id]);
      await revokeSessions(req.user.id, current.id, "account changed");
      await audit(req.user.id, "account.updated", current.id, {
        role,
        disabled: Boolean(disabled),
      });
    });
    res.json({ ok: true });
  }),
);
router.post(
  "/:id/revoke",
  asyncHandler(async (req, res) => {
    await transaction(async () => {
      await assertAdmin(req.user.id);
      await revokeSessions(req.user.id, req.params.id, "administrator action");
    });
    res.json({ ok: true });
  }),
);
router.post(
  "/:id/recovery",
  asyncHandler(async (req, res) => {
    const secret = randomBytes(32).toString("hex");
    await transaction(async () => {
      await assertAdmin(req.user.id);
      const account = await get("SELECT disabled FROM accounts WHERE id=?", [req.params.id]);
      if (!account || account.disabled) fail(404, "Active account not found");
      await run("DELETE FROM account_recovery WHERE user_id=?", [req.params.id]);
      await run("INSERT INTO account_recovery VALUES(?,?,?,?)", [
        digest(secret),
        req.params.id,
        new Date(Date.now() + 30 * 60000).toISOString(),
        new Date().toISOString(),
      ]);
      await revokeSessions(req.user.id, req.params.id, "recovery issued");
      await audit(req.user.id, "recovery.issued", req.params.id);
    });
    res.json({ recovery_token: secret, expires_in_minutes: 30 });
  }),
);
router.post(
  "/:id/membership",
  asyncHandler(async (req, res) => {
    const data = z
      .object({ project_id: z.guid(), grant: z.boolean() })
      .strict()
      .parse(req.body);
    await transaction(async () => {
      await assertAdmin(req.user.id);
      const user = await get("SELECT role,disabled FROM accounts WHERE id=?", [req.params.id]);
      if (!user || user.disabled) fail(404, "Active account not found");
      if (!(await get("SELECT id FROM projects WHERE id=?", [data.project_id])))
        fail(404, "Project not found");
      await run("DELETE FROM project_members WHERE project_id=? AND user_id=?", [
        data.project_id,
        req.params.id,
      ]);
      if (data.grant)
        await run("INSERT INTO project_members(id,project_id,user_id,role) VALUES(?,?,?,?)", [
          randomUUID(),
          data.project_id,
          req.params.id,
          user.role,
        ]);
      if (!data.grant)
        await run("UPDATE projects SET owner_id=? WHERE id=? AND owner_id=?", [
          req.user.id,
          data.project_id,
          req.params.id,
        ]);
      await revokeSessions(req.user.id, req.params.id, "membership changed");
      await audit(
        req.user.id,
        data.grant ? "membership.granted" : "membership.revoked",
        req.params.id,
        { project_id: data.project_id },
      );
    });
    res.json({ ok: true });
  }),
);
export default router;
