import { randomBytes, randomUUID, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { get, run } from "../config/db.js";
const derive = promisify(scrypt);
export const roles = z.enum([
  "project_manager",
  "business_analyst",
  "developer",
  "qa_engineer",
  "designer",
  "client",
]);
export const passwordSchema = z.string().min(15).max(256);
export const digest = (value) => createHash("sha256").update(value).digest("hex");
export const fail = (status, message) => {
  throw Object.assign(new Error(message), { status });
};
export async function passwordHash(password) {
  passwordSchema.parse(password);
  const salt = randomBytes(32).toString("hex");
  return { salt, hash: (await derive(password, salt, 64)).toString("hex") };
}
export async function verifyPassword(password, account) {
  if (typeof password !== "string" || password.length > 256) return false;
  const hash = await derive(password, account?.password_salt || "invalid-account-salt", 64);
  const expected = Buffer.from(account?.password_hash || "", "hex");
  return expected.length === hash.length && timingSafeEqual(hash, expected);
}
export async function audit(actor, action, target, metadata = {}) {
  await run("INSERT INTO security_events VALUES(?,?,?,?,?,?)", [
    randomUUID(),
    actor,
    action,
    target,
    JSON.stringify(metadata),
    new Date().toISOString(),
  ]);
}
export async function assertAdmin(actor) {
  const user = await get("SELECT role,disabled FROM accounts WHERE id=?", [actor]);
  if (!user || user.disabled || user.role !== "project_manager")
    fail(403, "Administrator access required");
}
export async function revokeSessions(actor, userId, reason) {
  await run("DELETE FROM sessions WHERE user_id=?", [userId]);
  await audit(actor, "sessions.revoked", userId, { reason });
}
