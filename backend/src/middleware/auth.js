import { createHash } from "node:crypto";
import { get } from "../config/db.js";
import { mfaRequired } from '../services/mfa.js';
export async function requireAuth(req, res, next) {
  try {
    const token = req.headers.authorization?.startsWith("Bearer ")
      ? req.headers.authorization.slice(7).trim()
      : "";
    if (!/^[a-f0-9]{64}$/.test(token))
      return res.status(401).json({ error: "Invalid or missing session" });
    const user = await get(
      `SELECT a.id, a.id AS sub, a.email, a.full_name, a.role, s.expires_at FROM sessions s JOIN accounts a ON a.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ? AND a.disabled = 0`,
      [createHash("sha256").update(token).digest("hex"), new Date().toISOString()],
    );
    if (!user) return res.status(401).json({ error: "Invalid or expired session" });
    user.mfa_required = mfaRequired(user.role) && !(await get('SELECT user_id FROM account_mfa WHERE user_id=? AND enabled=1',[user.id]));
    if(user.mfa_required && !['/api/v1/auth/me','/api/v1/auth/logout','/api/v1/auth/change-password'].includes(req.originalUrl.split('?')[0]) && !req.originalUrl.startsWith('/api/v1/auth/mfa'))
      return res.status(403).json({error:'MFA enrollment required before accessing project data'});
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}
export function requireAdmin(req, res, next) {
  if (req.user?.role !== "project_manager")
    return res.status(403).json({ error: "Project Manager role required" });
  next();
}
