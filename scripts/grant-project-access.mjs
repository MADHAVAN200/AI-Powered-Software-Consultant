import {audit,revokeSessions} from '../backend/src/services/identity.js';
import { randomUUID } from "node:crypto";
import { ensureIndexes, get, run, transaction } from "../backend/src/config/db.js";
const [email, projectId] = process.argv.slice(2);
await ensureIndexes();
const user = await get("SELECT id, role FROM accounts WHERE email=? AND disabled=0", [email]);
const project = await get("SELECT id FROM projects WHERE id=?", [projectId]);
if (!user || !project) {
  console.error(
    "Account or project not found. Usage: node scripts/grant-project-access.mjs email project-id",
  );
  process.exit(1);
}
await transaction(async()=>{
await run(
  "INSERT INTO project_members(id,project_id,user_id,role) VALUES(?,?,?,?) ON CONFLICT(project_id,user_id) DO UPDATE SET role=excluded.role",
  [randomUUID(), project.id, user.id, user.role],
);
await revokeSessions('host-administrator',user.id,'membership changed');
await audit('host-administrator','membership.granted',user.id,{project_id:project.id});
});
console.log("Project access granted.");
process.exit(0);
