import { TOTP } from "otpauth";
import { get, run } from "../config/db.js";
import { decryptCredential } from "./connections.js";
import { digest } from "./identity.js";
export const mfaRequired = (role) =>
  (process.env.MFA_REQUIRED_ROLES || "")
    .split(",")
    .map((r) => r.trim())
    .includes(role);
export function authenticator(secret, email = "") {
  return new TOTP({
    issuer: "Aristotle",
    label: email,
    secret,
    algorithm: "SHA1",
    digits: 6,
    period: 30,
  });
}
// Caller holds a write transaction so two attempts cannot consume the same code.
export async function verifySecondFactor(userId, code) {
  const row = await get("SELECT * FROM account_mfa WHERE user_id=? AND enabled=1", [userId]);
  if (!row) return true;
  if (typeof code !== "string") return false;
  if (/^[a-f0-9]{32}$/.test(code))
    return (
      (
        await run("DELETE FROM mfa_backup_codes WHERE user_id=? AND code_hash=?", [
          userId,
          digest(code),
        ])
      ).changes === 1
    );
  if (!/^\d{6}$/.test(code)) return false;
  const totp = authenticator(decryptCredential(row.secret_ciphertext, `mfa:${userId}`));
  const timestamp = Date.now(),
    delta = totp.validate({ token: code, timestamp, window: 1, afterCounter: row.last_counter });
  if (delta === null) return false;
  await run("UPDATE account_mfa SET last_counter=? WHERE user_id=?", [
    totp.counter({ timestamp }) + delta,
    userId,
  ]);
  return true;
}
