// Starts an isolated disposable workspace for manual/browser smoke checks.
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
process.env.ASSISTANT_LOCAL_ONLY = "1";
process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "aristotle-ui-")), "smoke.sqlite3");
process.env.NODE_ENV = "development";
process.env.PORT = "18080";
process.env.GROQ_API_KEY = "disabled-for-smoke-test";
const { ensureIndexes, run } = await import("../backend/src/config/db.js");
await ensureIndexes();
const salt = randomBytes(32).toString("hex");
await run(
  "INSERT INTO accounts(id,email,full_name,role,password_hash,password_salt,created_at) VALUES(?,?,?,?,?,?,?)",
  [
    randomUUID(),
    "smoke@example.test",
    "Smoke Tester",
    "project_manager",
    scryptSync("temporary-smoke-test-only", salt, 64).toString("hex"),
    salt,
    new Date().toISOString(),
  ],
);
const projectId = randomUUID();
await run("INSERT INTO projects(id,name,owner_id) SELECT ?,?,id FROM accounts WHERE email=?", [
  projectId,
  "Acceptance workspace",
  "smoke@example.test",
]);
await run(
  "INSERT INTO documents(id,project_id,title,category,doc_type,status,content_md) VALUES(?,?,?,?,?,?,?)",
  [randomUUID(), projectId, "Launch brief", "business", "brief", "draft", "Initial scope"],
);
await run("INSERT INTO requirements(id,project_id,code,title,validation) VALUES(?,?,?,?,?)", [
  randomUUID(),
  projectId,
  "REQ-721",
  "Release approval",
  "Two reviewers must sign off",
]);
const secondId = randomUUID();
await run("INSERT INTO projects(id,name,owner_id) SELECT ?,?,id FROM accounts WHERE email=?", [
  secondId,
  "Site operations",
  "smoke@example.test",
]);
await run(
  "INSERT INTO documents(id,project_id,title,category,doc_type,status,content_md) VALUES(?,?,?,?,?,?,?)",
  [
    randomUUID(),
    secondId,
    "Inspection notes",
    "business",
    "brief",
    "draft",
    "## Field review\n\nCheck **signed photos** before accepting.",
  ],
);
await run("INSERT INTO artifacts(id,project_id,title,kind,content_md) VALUES(?,?,?,?,?)", [
  randomUUID(),
  secondId,
  "Site handover",
  "srs",
  "## Ready for review\n\n1. Inspect the building.",
]);
const { default: app } = await import("../backend/src/app.js");
const backend = app.listen(0, "127.0.0.1");
await new Promise((resolve) => backend.once("listening", resolve));
process.env.BACKEND_URL = `http://127.0.0.1:${backend.address().port}`;
const { createServer } = await import("vite");
const vite = await createServer({ server: { host: "127.0.0.1", port: 18080, strictPort: true } });
await vite.listen();
console.log("Isolated UI: http://127.0.0.1:18080/login");
async function stop() {
  await vite.close();
  backend.close(() => process.exit(0));
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
