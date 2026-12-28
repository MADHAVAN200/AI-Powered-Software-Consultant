import { Router } from "express";
import rateLimit from "express-rate-limit";
import { Secret } from "otpauth";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { get, run, transaction } from "../config/db.js";
import { requireAuth } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/errorHandler.js";
import { encryptCredential, decryptCredential } from "../services/connections.js";
import { audit, digest, fail, verifyPassword, revokeSessions } from "../services/identity.js";
import { authenticator, verifySecondFactor, mfaRequired } from "../services/mfa.js";
const router = Router();
router.use(
  requireAuth,
  rateLimit({ windowMs: 900000, max: 20, keyGenerator: (req) => req.user.id }),
);
router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const row = await get("SELECT enabled FROM account_mfa WHERE user_id=?", [req.user.id]);
    res.json({
      enabled: Boolean(row?.enabled),
      required: mfaRequired(req.user.role),
      backup_codes_remaining: (
        await get("SELECT count(*) AS n FROM mfa_backup_codes WHERE user_id=?", [req.user.id])
      ).n,
    });
  }),
);
router.post(
  "/setup",
  asyncHandler(async (req, res) => {
    const { password } = z
      .object({ password: z.string().max(256) })
      .strict()
      .parse(req.body);
    const user = await get("SELECT * FROM accounts WHERE id=?", [req.user.id]);
    if (!(await verifyPassword(password, user))) fail(401, "Password is incorrect");
    const secret = new Secret({ size: 20 }).base32;
    await transaction(async () => {
      const current = await get("SELECT password_hash,disabled FROM accounts WHERE id=?", [
        user.id,
      ]);
      if (current.disabled || current.password_hash !== user.password_hash)
        fail(409, "Account changed. Sign in again.");
      if ((await get("SELECT enabled FROM account_mfa WHERE user_id=?", [user.id]))?.enabled)
        fail(409, "MFA already enabled");
      await run(
        "INSERT INTO account_mfa(user_id,secret_ciphertext,expires_at) VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET secret_ciphertext=excluded.secret_ciphertext,expires_at=excluded.expires_at,last_counter=NULL",
        [
          user.id,
          encryptCredential(secret, `mfa:${user.id}`),
          new Date(Date.now() + 10 * 60000).toISOString(),
        ],
      );
      await audit(user.id, "mfa.setup_started", user.id);
    });
    res.json({ secret, expires_in_minutes: 10 });
  }),
);
router.post(
  "/confirm",
  asyncHandler(async (req, res) => {
    const { code } = z
      .object({ code: z.string().regex(/^\d{6}$/) })
      .strict()
      .parse(req.body);
    const backupCodes = Array.from({ length: 10 }, () => randomBytes(16).toString("hex"));
    await transaction(async () => {
      const row = await get(
        "SELECT * FROM account_mfa WHERE user_id=? AND enabled=0 AND expires_at>?",
        [req.user.id, new Date().toISOString()],
      );
      if (!row) fail(400, "MFA setup missing or expired");
      const totp = authenticator(decryptCredential(row.secret_ciphertext, `mfa:${req.user.id}`));
      const timestamp = Date.now(),
        delta = totp.validate({ token: code, timestamp, window: 1 });
      if (delta === null) fail(400, "Invalid authenticator code");
      await run("UPDATE account_mfa SET enabled=1,last_counter=? WHERE user_id=?", [
        totp.counter({ timestamp }) + delta,
        req.user.id,
      ]);
      await run("DELETE FROM mfa_backup_codes WHERE user_id=?", [req.user.id]);
      for (const value of backupCodes)
        await run("INSERT INTO mfa_backup_codes VALUES(?,?)", [req.user.id, digest(value)]);
      await revokeSessions(req.user.id, req.user.id, "MFA enabled");
      await audit(req.user.id, "mfa.enabled", req.user.id);
    });
    res.json({ backup_codes: backupCodes });
  }),
);
router.post(
  "/disable",
  asyncHandler(async (req, res) => {
    const { password, code } = z
      .object({ password: z.string().max(256), code: z.string().max(32) })
      .strict()
      .parse(req.body);
    const user = await get("SELECT * FROM accounts WHERE id=?", [req.user.id]);
    if (!(await verifyPassword(password, user))) fail(401, "Password is incorrect");
    await transaction(async () => {
      if (mfaRequired(user.role)) fail(403, "MFA is required for this role");
      const current = await get("SELECT password_hash,disabled FROM accounts WHERE id=?", [
        user.id,
      ]);
      if (current.disabled || current.password_hash !== user.password_hash)
        fail(409, "Account changed");
      if (!(await verifySecondFactor(user.id, code)))
        fail(401, "Invalid or previously used MFA code");
      await run("DELETE FROM account_mfa WHERE user_id=?", [user.id]);
      await run("DELETE FROM mfa_backup_codes WHERE user_id=?", [user.id]);
      await revokeSessions(user.id, user.id, "MFA disabled");
      await audit(user.id, "mfa.disabled", user.id);
    });
    res.json({ ok: true });
  }),
);
export default router;
