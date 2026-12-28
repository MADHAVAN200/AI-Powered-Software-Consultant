import {audit} from '../backend/src/services/identity.js';
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { ensureIndexes, run, transaction } from "../backend/src/config/db.js";
const [email, fullName, role = "project_manager"] = process.argv.slice(2);
const password = process.env.ACCOUNT_PASSWORD;
const roles = [
  "project_manager",
  "business_analyst",
  "developer",
  "qa_engineer",
  "designer",
  "client",
];
if (
  !email?.includes("@") ||
  !fullName ||
  !roles.includes(role) ||
  !password ||
  password.length < 15 || password.length > 256
) {
  console.error(
    'Set ACCOUNT_PASSWORD (15 to 256 characters), then run: node scripts/create-account.mjs email "Full Name" role',
  );
  process.exit(1);
}
await ensureIndexes();
const salt = randomBytes(32).toString("hex");
const accountId=randomUUID();
await transaction(async()=>{
await run(
  "INSERT INTO accounts(id,email,full_name,role,password_hash,password_salt,created_at) VALUES(?,?,?,?,?,?,?)",
  [
    accountId,
    email,
    fullName,
    role,
    scryptSync(password, salt, 64).toString("hex"),
    salt,
    new Date().toISOString(),
  ],
);
await audit('host-administrator','account.created',accountId,{role});
});
console.log("Account created. No project data was seeded.");
process.exit(0);
