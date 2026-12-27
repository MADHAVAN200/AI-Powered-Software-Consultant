import { verifySecondFactor } from "../services/mfa.js";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { get, run, transaction } from "../config/db.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { promisify } from "node:util";
import { z } from "zod";
import {
  passwordSchema,
  passwordHash,
  verifyPassword,
  audit,
  revokeSessions,
  fail,
} from "../services/identity.js";
const derivePassword = promisify(scrypt);
const router = Router();
const digest = (token) => createHash("sha256").update(token).digest("hex");
router.post(
  "/login",
  rateLimit({
    windowMs: 900000,
    max: 10,
    // The BFF shares one backend IP across users; limit by account as well as
    // the global API limit, rather than locking the whole organisation out.
    keyGenerator: (req) =>
      digest(typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "invalid"),
    standardHeaders: true,
    legacyHeaders: false,
  }),
  asyncHandler(async (req, res) => {
    const { email, password, role } = req.body || {};
    if (
      typeof email !== "string" ||
      email.length > 254 ||
      typeof password !== "string" ||
      password.length > 256
    )
      return res.status(400).json({ error: "Email and password are required" });
    const user = await get("SELECT * FROM accounts WHERE email = ? AND disabled = 0", [
      email.trim(),
    ]);
    const candidate = await derivePassword(
      password,
      user?.password_salt || "invalid-account-salt",
      64,
    );
    const valid =
      user &&
      timingSafeEqual(candidate, Buffer.from(user.password_hash, "hex")) &&
      user.role === role;
    if (!valid) return res.status(401).json({ error: "Invalid login ID or password" });
    const token = randomBytes(32).toString("hex");
    const expires = new Date(Date.now() + 8 * 60 * 60 * 1000).toISOString();
    await transaction(async () => {
      const current = await get("SELECT * FROM accounts WHERE id=? AND disabled=0", [user.id]);
      if (
        !current ||
        current.password_hash !== user.password_hash ||
        current.role !== user.role ||
        (await get("SELECT token_hash FROM account_recovery WHERE user_id=?", [user.id]))
      )
        fail(401, "Invalid login ID or password");
      if (!(await verifySecondFactor(user.id, req.body.mfa_code)))
        fail(401, "Invalid or previously used MFA code");
      await run("DELETE FROM sessions WHERE expires_at <= ?", [new Date().toISOString()]);
      await run("INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)", [
        digest(token),
        user.id,
        expires,
        new Date().toISOString(),
      ]);
      await audit(user.id, "session.created", user.id);
    });
    res.set("Cache-Control", "no-store").json({
      userId: user.id,
      username: user.email,
      full_name: user.full_name,
      roleId: user.role,
      access_token: token,
      expires_at: expires,
    });
  }),
);
router.get("/me", requireAuth, (req, res) => res.set("Cache-Control", "no-store").json(req.user));
router.post(
  "/logout",
  requireAuth,
  asyncHandler(async (req, res) => {
    await transaction(async()=>{
    await run("DELETE FROM sessions WHERE token_hash = ?", [
      digest(req.headers.authorization.slice(7).trim()),
    ]);
      await audit(req.user.id,'session.signed_out',req.user.id);
    });
    res.json({ ok: true });
  }),
);
router.post(
  "/change-password",
  requireAuth,
  rateLimit({ windowMs: 900000, max: 10 }),
  asyncHandler(async (req, res) => {
    const data = z
      .object({ current_password: z.string().max(256), new_password: passwordSchema })
      .strict()
      .parse(req.body);
    const user = await get("SELECT * FROM accounts WHERE id=?", [req.user.id]);
    if (!(await verifyPassword(data.current_password, user)))
      fail(401, "Current password is incorrect");
    const next = await passwordHash(data.new_password);
    await transaction(async () => {
      const changed = await run(
        "UPDATE accounts SET password_hash=?,password_salt=? WHERE id=? AND password_hash=? AND disabled=0",
        [next.hash, next.salt, user.id, user.password_hash],
      );
      if (!changed.changes) fail(409, "Account changed. Sign in again.");
      await run("DELETE FROM account_recovery WHERE user_id=?", [user.id]);
      await revokeSessions(user.id, user.id, "password changed");
      await audit(user.id, "password.changed", user.id);
    });
    res.json({ ok: true });
  }),
);
router.post(
  "/recover",
  rateLimit({ windowMs: 900000, max: 20 }),
  asyncHandler(async (req, res) => {
    const data = z
      .object({
        token: z.string().regex(/^[a-f0-9]{64}$/),
        password: passwordSchema,
        mfa_code: z.string().max(32).optional(),
      })
      .strict()
      .parse(req.body);
    const next = await passwordHash(data.password);
    await transaction(async () => {
      const token = await get(
        "SELECT r.user_id FROM account_recovery r JOIN accounts a ON a.id=r.user_id WHERE r.token_hash=? AND r.expires_at>? AND a.disabled=0",
        [digest(data.token), new Date().toISOString()],
      );
      if (!token) fail(400, "Invalid or expired recovery token");
      if (!(await verifySecondFactor(token.user_id, data.mfa_code)))
        fail(401, "Invalid or previously used MFA code");
      await run("UPDATE accounts SET password_hash=?,password_salt=? WHERE id=?", [
        next.hash,
        next.salt,
        token.user_id,
      ]);
      await run("DELETE FROM account_recovery WHERE user_id=?", [token.user_id]);
      await revokeSessions(token.user_id, token.user_id, "password recovered");
      await audit(token.user_id, "password.recovered", token.user_id);
    });
    res.set("Cache-Control", "no-store").json({ ok: true });
  }),
);
export default router;
