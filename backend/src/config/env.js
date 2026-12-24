/**
 * config/env.js
 * Validates and exports all environment variables using Zod.
 * Fail fast at startup if any required variable is missing.
 */
import { z } from "zod";
import { basename, dirname, resolve } from "node:path";
import { readFileSync, existsSync } from "node:fs";

// ── Load .env manually (no dotenv dep needed in ESM) ────────────────────────
const projectRoot = process.env.APP_ROOT || (basename(process.cwd()) === 'backend' ? dirname(process.cwd()) : process.cwd());
// Look for .env in backend/ directory first, then project root
const envPath =
  existsSync(resolve(projectRoot, 'backend/.env'))
    ? resolve(projectRoot, 'backend/.env')
    : resolve(projectRoot, '.env');
if (existsSync(envPath)) {
  const raw = readFileSync(envPath, "utf8");
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
    if (!process.env[key]) process.env[key] = key === 'DB_PATH' ? resolve(dirname(envPath), val) : val;
  }
}

// ── Schema ───────────────────────────────────────────────────────────────────
const EnvSchema = z.object({
  PORT:           z.string().default("3001"),
  NODE_ENV:       z.enum(["development", "production", "test"]).default("development"),
  FRONTEND_URL:   z.string().url().default("http://localhost:8080"),
  DB_PATH:        z.string().default("db.sqlite3"),
  AI_SERVICE_URL: z.string().url().default("http://localhost:8000"),
  GROQ_API_KEY:   z.string().default(""),
  MFA_REQUIRED_ROLES: z.string().default(""),
  INTEGRATION_ENCRYPTION_KEY: z.string().default(""),
}).superRefine((settings, ctx) => {
  const roles=settings.MFA_REQUIRED_ROLES.split(',').map(r=>r.trim()).filter(Boolean);
  if(roles.some(role=>!['project_manager','business_analyst','developer','qa_engineer','designer','client'].includes(role)))ctx.addIssue({code:'custom',path:['MFA_REQUIRED_ROLES'],message:'Unknown role in MFA policy'});
  if(roles.length&&!/^[a-fA-F0-9]{64}$/.test(settings.INTEGRATION_ENCRYPTION_KEY))ctx.addIssue({code:'custom',path:['INTEGRATION_ENCRYPTION_KEY'],message:'A 64-character hexadecimal encryption key is required for mandatory MFA'});
});

const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("❌  Invalid environment variables:\n", parsed.error.format());
  process.exit(1);
}

export const env = { ...parsed.data, DB_PATH: resolve(projectRoot, parsed.data.DB_PATH) };
