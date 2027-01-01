// Run after npm run build, with Node 24. Uses a disposable SQLite database.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { spawn } from "node:child_process";
import { randomUUID, randomBytes, scryptSync } from "node:crypto";
import { toJSONAsync } from "seroval";

const live = process.argv.includes("--live-assistant");
if (!live) process.env.ASSISTANT_LOCAL_ONLY = "1";
process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "production-smoke-")), "db.sqlite3");
process.env.NODE_ENV = "production";
const { ensureIndexes, run, get } = await import("../backend/src/config/db.js");
if (live) {
  const { env } = await import("../backend/src/config/env.js");
  assert.ok(env.GROQ_API_KEY && process.env.ASSISTANT_LOCAL_ONLY !== "1", "Live Groq access is required");
}
await ensureIndexes();
const id = randomUUID(),
  salt = randomBytes(32).toString("hex"),
  password = randomBytes(24).toString("hex");
await run(
  "INSERT INTO accounts(id,email,full_name,role,password_hash,password_salt,created_at) VALUES(?,?,?,?,?,?,?)",
  [
    id,
    "production@example.test",
    "Production fixture",
    "project_manager",
    scryptSync(password, salt, 64).toString("hex"),
    salt,
    new Date().toISOString(),
  ],
);
const { default: app } = await import("../backend/src/app.js");
const backend = app.listen(0, "127.0.0.1");
await new Promise((r) => backend.once("listening", r));
const reserved = createServer().listen(0, "127.0.0.1");
await new Promise((r) => reserved.once("listening", r));
const port = reserved.address().port;
await new Promise((r) => reserved.close(r));
const base = `http://127.0.0.1:${port}`;
let logs = "";
const child = spawn(process.execPath, [".output/server/index.mjs"], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    PORT: String(port),
    HOST: "127.0.0.1",
    BACKEND_URL: `http://127.0.0.1:${backend.address().port}`,
    APP_ROOT: process.cwd(),
  },
  stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.on("data", (b) => {
  logs += b;
});
child.stderr.on("data", (b) => {
  logs += b;
});
const compiled = readdirSync(".output/server/_ssr")
  .filter((f) => f.endsWith(".mjs"))
  .map((f) => readFileSync(join(".output/server/_ssr", f), "utf8"))
  .join("\n");
const fnId = (name) => {
  const match = compiled.match(new RegExp(`id: "([a-f0-9]+)",\\s*name: "${name}"`));
  assert.ok(match, `Missing built function ${name}`);
  return match[1];
};
let cookie = "";
async function call(name, method = "GET", data, origin = base, sendCookie = true) {
  let url = `${base}/_serverFn/${fnId(name)}`;
  const payload = data === undefined ? undefined : JSON.stringify(await toJSONAsync({ data }));
  if (method === "GET" && payload) url += `?payload=${encodeURIComponent(payload)}`;
  return fetch(url, {
    method,
    headers: {
      Origin: origin,
      ...(method === "POST" && payload ? { "Content-Type": "application/json" } : {}),
      "x-tsr-serverFn": "true",
      Accept: "application/json",
      ...(sendCookie && cookie ? { Cookie: cookie } : {}),
    },
    body: method === "POST" ? payload : undefined,
  });
}
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw new Error(`Production server exited: ${logs}`);
    try {
      const response = await fetch(base + "/login");
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.ok(ready, logs);
  const loginPage = await fetch(base + "/login");
  assert.match(await loginPage.text(), /html/i);
  assert.equal(loginPage.headers.get("x-frame-options"), "DENY");
  const data = { role: "project_manager", email: "production@example.test", password };
  assert.equal((await call("loginAccount", "POST", data, "https://evil.example")).status, 403);
  const login = await call("loginAccount", "POST", data);
  assert.equal(login.status, 200, await login.clone().text());
  const setCookie = login.headers.get("set-cookie");
  assert.match(setCookie, /__Host-consultant-session=/);
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /Secure/i);
  assert.match(setCookie, /SameSite=Strict/i);
  cookie = setCookie.split(";")[0];
  const token = cookie.split("=")[1];
  const body = await login.text();
  assert.ok(!body.includes(token));
  assert.ok(!body.includes("access_token"));
  assert.equal(login.headers.get("cache-control"), "no-store");
  assert.match(await (await call("currentAccount")).text(), /production@example.test/);
  assert.ok(
    !(await (await call("currentAccount", "GET", undefined, base, false)).text()).includes(
      "production@example.test",
    ),
  );
  const project = await call("createProject", "POST", { name: "Production smoke project",client_name:"Support",expected_outcome:"Shorter response time",timeline:"2027-07-01" });
  assert.equal(project.status, 200, await project.clone().text());
  const saved = await get("SELECT id FROM projects WHERE name=?", ["Production smoke project"]);
  assert.ok(saved);
  assert.equal((await get("SELECT expected_outcome FROM project_overview WHERE project_id=?",[saved.id])).expected_outcome,"Shorter response time");
  // Imported projects use GUID-shaped keys without RFC UUID variant bits.
  const legacyId = randomUUID().replace(/^(.{14}).(.{4})./, "$1d$2d");
  await run("INSERT INTO projects(id,owner_id,name) VALUES(?,?,?)",[legacyId,id,"Legacy workspace"]);
  const legacy = await call("getProject","GET",{id:legacyId});
  assert.match(await legacy.text(),/Legacy workspace/);
  await call("upsertRequirement","POST",{project_id:legacyId,title:"Legacy site inspection"});
  const legacyReq = await get("SELECT id FROM requirements WHERE project_id=?",[legacyId]);
  assert.ok(legacyReq);
  const options = await call("getFormOptions","GET",{project_id:legacyId});
  assert.match(await options.text(),/Legacy site inspection/);
  await call("upsertDocument","POST",{project_id:legacyId,related_requirement_id:legacyReq.id,category:"business",doc_type:"brief",title:"Legacy inspection guide"});
  const docs=await call("getDocumentationWorkspace","GET",{project_id:legacyId});
  assert.match(await docs.text(),/Legacy inspection guide/);
  if(!live) {
    const reply=await call("projectChat","POST",{project_id:legacyId,messages:[{role:"user",content:"Legacy site inspection"}]});
    assert.match(await reply.text(),/Legacy inspection guide/);
  }
  const quality=await call('recomputeQualityScores','POST',{project_id:saved.id});
  assert.equal(quality.status,200,await quality.clone().text());
  let scores=await get('SELECT * FROM quality_scores WHERE project_id=?',[saved.id]);
  assert.equal(scores.testing,null);assert.equal(scores.security,null);
  await run('INSERT INTO artifacts(id,project_id,kind,title,score) VALUES(?,?,?,?,?)',[randomUUID(),saved.id,'test_cases','Measured zero',0]);
  assert.equal((await call('recomputeQualityScores','POST',{project_id:saved.id})).status,200);
  scores=await get('SELECT * FROM quality_scores WHERE project_id=?',[saved.id]);
  assert.equal(scores.testing,0);assert.equal(scores.security,null);
  const listing = await call("listConnections", "GET", { project_id: saved.id });
  assert.equal(listing.status, 200);
  assert.match(await listing.text(), /canManage/);
  const demoScope={project_id:saved.id};
  assert.equal((await call('changeJiraDemo','POST',{...demoScope,action:'load'})).status,200);
  const demo=await call('getJiraDemo','GET',demoScope);assert.equal(demo.status,200);assert.match(await demo.text(),/DEMO-1/);
  assert.equal((await call('changeJiraDemo','POST',{...demoScope,action:'remove'})).status,200);
  const directory=await call('listAccounts');assert.equal(directory.status,200);assert.ok(!(await directory.text()).includes('password_hash'));
  await call('upsertRequirement','POST',{project_id:saved.id,title:'Operational handover',business_rule:'Duty team approval',validation:'Confirm handover',category:'business',module:'Support'});
  const req=await get("SELECT id,business_rule FROM requirements WHERE project_id=? AND title=?",[saved.id,'Operational handover']);
  assert.equal(req?.business_rule,'Duty team approval');
  const docInput={project_id:saved.id,related_requirement_id:req.id,category:'technical',doc_type:'design',title:'Atomic document',responsible:'Delivery lead',audience:'Operations',content_md:'Version one'};
  const createdDoc=await call('upsertDocument','POST',docInput);assert.equal(createdDoc.status,200,await createdDoc.clone().text());
  const doc=await get('SELECT id FROM documents WHERE title=?',['Atomic document']);assert.ok(doc);
  const edits=await Promise.all(['Version two','Version three'].map(content_md=>call('upsertDocument','POST',{...docInput,id:doc.id,content_md})));
  for(const edit of edits)assert.equal(edit.status,200,await edit.clone().text());
  assert.equal((await get('SELECT current_version FROM documents WHERE id=?',[doc.id])).current_version,3);
  const original=await get('SELECT id FROM document_versions WHERE document_id=? AND version=1',[doc.id]);
  assert.equal((await call('restoreDocVersion','POST',{version_id:original.id})).status,200);
  const restored=await get('SELECT current_version,content_md FROM documents WHERE id=?',[doc.id]);assert.equal(restored.current_version,4);assert.equal(restored.content_md,'Version one');
  const workspace=await call('getDocumentationWorkspace','GET',{project_id:saved.id});assert.equal(workspace.status,200,await workspace.clone().text());
  const loaded = await workspace.text(); assert.match(loaded,/Atomic document/); assert.match(loaded,/Delivery lead/);
  const messages = [{ role:"user", content:"Who owns the Atomic document and what is the linked requirement's business rule?" }];
  const chat = await call("projectChat","POST",{project_id:saved.id,messages});
  const answer=await chat.text();
  assert.match(answer,/Delivery lead/);
  assert.match(answer,/Duty team approval/i);
  if(live) {
    async function latestAnswer() {
      const row = await get("SELECT content,model_used FROM ai_analyses WHERE project_id=? AND analysis_type='assistant_consultation' ORDER BY rowid DESC LIMIT 1",[saved.id]);
      assert.ok(row?.model_used && row.model_used !== "local-record-lookup", "Expected a live model response");
      const text=JSON.parse(row.content).response;
      assert.match(text,/\bS\d+\b/);
      return text;
    }
    const first=await latestAnswer();
    const responsible="Owner-"+randomBytes(5).toString("hex");
    await call("upsertDocument","POST",{...docInput,id:doc.id,responsible});
    assert.equal((await get("SELECT responsible FROM documents WHERE id=?",[doc.id])).responsible,responsible);
    messages.push({role:"assistant",content:first},{role:"user",content:"Who owns it now?"});
    const updated=await call("projectChat","POST",{project_id:saved.id,messages});
    assert.ok((await updated.text()).includes(responsible),"Updated owner missing from the server function response");
    const second=await latestAnswer();
    assert.ok(second.split("**Sources**")[0].includes(responsible));
    assert.doesNotMatch(second,/Delivery lead/i);
    const history=await call("getConsultationHistory","GET",{project_id:saved.id,module:"assistant"});
    const stored=await history.text();
    assert.ok(stored.includes(responsible)&&stored.includes("Delivery lead"),"Expected both turns in saved history");
    console.log("Live Assistant passed through built server functions, linked business rule, changed document owner, follow-up and saved chat history.");
  }
  assert.equal((await call('deleteDocument','POST',{id:doc.id})).status,200);
  assert.equal((await get('SELECT count(*) AS n FROM document_versions WHERE document_id=?',[doc.id])).n,0);
  assert.equal(
    (await call("logoutAccount", "POST", undefined, "https://evil.example")).status,
    403,
  );
  const logout = await call("logoutAccount", "POST");
  assert.equal(logout.status, 200, (await logout.clone().text()) + logs);
  assert.match(logout.headers.get("set-cookie"), /Max-Age=0/i);
  assert.ok(!(await (await call("currentAccount")).text()).includes("production@example.test"));
  assert.equal((await get("SELECT count(*) AS n FROM sessions")).n, 0);
  console.log(
    "Production smoke passed: built server, HTTPS cookie attributes, no token in response, CSRF rejection, authenticated SQLite writes, connection list and logout revocation.",
  );
} finally {
  child.kill();
  await new Promise((r) => backend.close(r));
}
