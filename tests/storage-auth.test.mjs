import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID, randomBytes, scryptSync, createHash } from "node:crypto";

process.env.ASSISTANT_LOCAL_ONLY = "1";
process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "aristotle-test-")), "test.sqlite3");
process.env.NODE_ENV = "production";
const { ensureIndexes, run, get, all } = await import("../backend/src/config/db.js");
await ensureIndexes();
await ensureIndexes();
const { default: app } = await import("../backend/src/app.js");
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const base = `http://127.0.0.1:${server.address().port}/api/v1`;
after(() => new Promise((resolve) => server.close(resolve)));
async function request(path, token, method = "GET", body) {
  const res = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json(), headers: res.headers };
}
async function account(role) {
  const id = randomUUID(),
    email = `${id}@example.test`,
    password = randomBytes(24).toString("hex"),
    salt = randomBytes(32).toString("hex");
  await run(
    "INSERT INTO accounts(id,email,full_name,role,password_hash,password_salt,created_at) VALUES(?,?,?,?,?,?,?)",
    [
      id,
      email,
      "Test User",
      role,
      scryptSync(password, salt, 64).toString("hex"),
      salt,
      new Date().toISOString(),
    ],
  );
  const login = await request("/auth/login", null, "POST", { email, password, role });
  assert.equal(login.status, 200);
  return { id, email, password, token: login.body.access_token };
}
const manager = await account("project_manager");
const viewer = await account("client");
const developer = await account("developer");
const first = randomUUID(),
  second = randomUUID();
await run("INSERT INTO projects(id,owner_id,name) VALUES(?,?,?)", [first, manager.id, "Project A"]);
await run("INSERT INTO projects(id,owner_id,name) VALUES(?,?,?)", [
  second,
  manager.id,
  "Project B",
]);
for (const user of [viewer, developer])
  await run("INSERT INTO project_members(id,project_id,user_id,role) VALUES(?,?,?,?)", [
    randomUUID(),
    first,
    user.id,
    user === viewer ? "viewer" : "developer",
  ]);

test("fresh startup creates no sample business records", async () => {
  for (const table of ["artifacts", "repo_metadata", "api_endpoints", "test_cases", "ui_screens"])
    assert.equal((await get(`SELECT count(*) AS n FROM ${table}`)).n, 0);
});
test("mock tokens, wrong passwords and claimed roles are rejected", async () => {
  assert.equal((await request("/auth/login", null, "POST", { email: manager.email, password: manager.password })).status, 401);
  assert.equal((await request("/auth/me", "mock.jwt.project_manager")).status, 401);
  assert.equal(
    (
      await request("/auth/login", null, "POST", {
        email: manager.email,
        password: "wrong",
        role: "project_manager",
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await request("/auth/login", null, "POST", {
        email: viewer.email,
        password: viewer.password,
        role: "project_manager",
      })
    ).status,
    401,
  );
});
test("project access isolates membership and enforces read-only clients", async () => {
  assert.equal((await request(`/projects/${first}/records/api`, viewer.token)).status, 200);
  assert.equal((await request(`/projects/${second}/records/api`, viewer.token)).status, 403);
  assert.equal(
    (
      await request(`/projects/${first}/records/api/api_endpoints`, viewer.token, "POST", {
        values: {},
      })
    ).status,
    403,
  );
  assert.equal(
    (await request("/ai/consult", developer.token, "POST", { project_id: second, prompt: "test" }))
      .status,
    403,
  );
});
test("records round trip through SQLite without invented telemetry", async () => {
  const route = `/projects/${first}/records/api/api_endpoints`;
  const created = await request(route, developer.token, "POST", {
    values: { method: "GET", path: "/orders", summary: "List orders", latency_ms: 0 },
  });
  assert.equal(created.status, 200);
  assert.equal(created.body.latency_ms, 0);
  assert.equal(created.body.security_score, null);
  const fetched = await request(`/projects/${first}/records/api`, developer.token);
  assert.equal(fetched.body.sections[0].rows[0].path, "/orders");
  assert.equal(
    (
      await request(route, developer.token, "POST", {
        id: created.body.id,
        values: { summary: "Updated" },
      })
    ).status,
    200,
  );
  assert.equal(
    (await get("SELECT summary FROM api_endpoints WHERE id=?", [created.body.id])).summary,
    "Updated",
  );
  assert.equal(
    (await request(route, developer.token, "POST", { values: { project_id: second } })).status,
    400,
  );
  assert.equal(
    (await request(route, developer.token, "POST", { values: { latency_ms: "fast" } })).status,
    400,
  );
});
test("cross-project record IDs cannot be updated through either route family", async () => {
  const id = randomUUID();
  await run("INSERT INTO api_endpoints(id,project_id,method,path,summary) VALUES(?,?,?,?,?)", [
    id,
    second,
    "GET",
    "/private",
    "Original",
  ]);
  assert.equal(
    (
      await request(`/projects/${first}/records/api/api_endpoints`, developer.token, "POST", {
        id,
        values: { summary: "bad" },
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await request(`/projects/${first}/api/endpoints`, developer.token, "POST", {
        id,
        method: "GET",
        path: "/private",
        summary: "bad",
      })
    ).status,
    404,
  );
  assert.equal(
    (await get("SELECT summary FROM api_endpoints WHERE id=?", [id])).summary,
    "Original",
  );
});
test("all module screens read the same project-scoped database", async () => {
  for (const module of [
    "architecture",
    "database",
    "api",
    "repository",
    "uiux",
    "tests",
    "risks",
    "knowledge",
    "team",
  ]) {
    const response = await request(`/projects/${first}/records/${module}`, manager.token);
    assert.equal(response.status, 200, module);
    assert.ok(response.body.sections.length > 0, module);
    for (const section of response.body.sections)
      for (const row of section.rows) assert.equal(row.project_id, first);
  }
});
test("constraint reviews persist actual evidence and report absent data", async () => {
  for (const domain of ["architecture", "database", "api", "tests", "team", "risks"]) {
    const response = await request("/ai/pipeline", manager.token, "POST", {
      project_id: first,
      domain,
      input: {},
    });
    assert.equal(response.status, 200, `${domain}: ${JSON.stringify(response.body)}`);
    assert.ok(response.body.notice.includes("No live tests"));
    if (domain !== "api") {
      assert.equal(response.body.status, "no_data");
      assert.equal(response.body.findings, null);
    }
    const persisted = await get("SELECT content FROM ai_analyses WHERE id=?", [response.body.id]);
    assert.deepEqual(JSON.parse(persisted.content), response.body);
  }
  assert.equal((await request(`/ai/pipeline/history/${first}`, manager.token)).status, 200);
});
test("random test execution is disabled without writing results", async () => {
  const before = (await all("SELECT * FROM test_runs")).length;
  assert.equal(
    (await request(`/projects/${first}/tests/run`, manager.token, "POST", {})).status,
    501,
  );
  assert.equal((await all("SELECT * FROM test_runs")).length, before);
});
test("sessions are hashed, revocable and expiring", async () => {
  assert.equal(await get("SELECT * FROM sessions WHERE token_hash=?", [viewer.token]), null);
  assert.equal((await request("/auth/logout", viewer.token, "POST", {})).status, 200);
  assert.equal((await request("/auth/me", viewer.token)).status, 401);
  await run("UPDATE sessions SET expires_at=? WHERE token_hash=?", [
    "2000-01-01T00:00:00.000Z",
    createHash("sha256").update(developer.token).digest("hex"),
  ]);
  assert.equal((await request("/auth/me", developer.token)).status, 401);
});
test("production CORS does not reflect arbitrary origins", async () => {
  const res = await fetch(base + "/health", { headers: { Origin: "https://untrusted.example" } });
  assert.equal(res.headers.get("access-control-allow-origin"), null);
});

test("server-function SQLite adapter enforces scope and preserves zero values", async () => {
  const require = createRequire(import.meta.url);
  const ts = require("typescript");
  let source = ts.transpileModule(
    readFileSync(new URL("../src/lib/db.server.ts", import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  source = source.replaceAll(
    '"sqlite3"',
    JSON.stringify(pathToFileURL(require.resolve("sqlite3")).href),
  );
  for (const file of ["env.js", "base-schema.js", "db.js"])
    source = source.replaceAll(
      `../../backend/src/config/${file}`,
      new URL(`../backend/src/config/${file}`, import.meta.url).href,
    );
  const { db } = await import(
    "data:text/javascript;base64," + Buffer.from(source).toString("base64")
  );
  const scoped = db.forUser(developer.id, "developer");
  const projects = await scoped.from("projects").select("*");
  assert.equal(projects.error, null);
  assert.deepEqual(
    projects.data.map((p) => p.id),
    [first],
  );
  const created = await scoped
    .from("artifacts")
    .insert({ project_id: first, title: "Actual review", score: 0 })
    .select("*")
    .single();
  assert.equal(created.error, null);
  assert.equal(created.data.score, 0);
  const denied = await scoped.from("artifacts").insert({ project_id: second, title: "Forbidden" });
  assert.match(denied.error.message, /membership/);
  const readonly = await db
    .forUser(viewer.id, "client")
    .from("artifacts")
    .delete()
    .eq("id", created.data.id);
  assert.match(readonly.error.message, /Forbidden/);
  const badIdentifier = await scoped.from("artifacts").select("id; DROP TABLE projects");
  assert.match(badIdentifier.error.message, /identifier/);
});


test('scoped multi-statement writes roll back even when an intermediate error is not explicitly inspected', async () => {
 const require=createRequire(import.meta.url),ts=require('typescript');
 let source=ts.transpileModule(readFileSync(new URL('../src/lib/db.server.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 source=source.replaceAll('../../backend/src/config/db.js',new URL('../backend/src/config/db.js',import.meta.url).href);
 const {db}=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const scoped=db.forUser(developer.id,'developer'),doc=randomUUID();
 await assert.rejects(scoped.transaction(async s=>{
  await s.from('documents').insert({id:doc,project_id:first,title:'Must roll back'});
  await s.from('document_versions').insert({id:randomUUID(),document_id:doc,project_id:second,version:1});
 }),/same project/);
 assert.equal(await get('SELECT id FROM documents WHERE id=?',[doc]),null);
 const duplicate=randomUUID();
 const result=await scoped.from('artifacts').insert([{id:duplicate,project_id:first,title:'First'},{id:duplicate,project_id:first,title:'Duplicate'}]);
 assert.ok(result.error);assert.equal(await get('SELECT id FROM artifacts WHERE id=?',[duplicate]),null);
});

test('every stored module supports SQLite create/read/update and rejects client writes', async () => {
  const {moduleTables}=await import('../backend/src/config/module-tables.js');
  const moduleViewer=await account('client');
  await run('INSERT INTO project_members(id,project_id,user_id,role) VALUES(?,?,?,?)',[randomUUID(),first,moduleViewer.id,'client']);
  const parents={};
  for(const [module,tables] of Object.entries(moduleTables)){
    for(const table of tables){
      const schema=await all(`PRAGMA table_info("${table}")`);
      const fields=schema.filter(f=>!['id','project_id','created_at','updated_at'].includes(f.name));
      const values={};
      for(const field of fields){
        if(field.notnull&&field.dflt_value===null){
          values[field.name]=/INT|REAL/.test(field.type)?1:`Acceptance ${table} ${field.name}`;
        }
      }
      for(const [key,parent] of Object.entries({table_id:'database_tables',screen_id:'ui_screens',test_case_id:'test_cases'})){
        if(fields.some(f=>f.name===key)&&parents[parent])values[key]=parents[parent];
      }
      const editable=fields.find(f=>/TEXT/.test(f.type)&&!/(^id$|_id$|code|json|dependencies|consumers|steps|tags|metadata)/.test(f.name));
      assert(editable,table+' has an editable field');
      const originalValue=editable.name==='repo_url'?'https://example.test/acceptance':'Acceptance record';
      const updatedValue=editable.name==='repo_url'?'https://example.test/updated':'Updated acceptance record';
      values[editable.name]=originalValue;
      const path=`/projects/${first}/records/${module}/${table}`;
      const created=await request(path,manager.token,'POST',{values});
      assert.equal(created.status,200,table+': '+JSON.stringify(created.body));
      parents[table]=created.body.id;
      assert.equal((await get(`SELECT * FROM "${table}" WHERE id=?`,[created.body.id]))[editable.name],originalValue);
      const updated=await request(path,manager.token,'POST',{id:created.body.id,values:{[editable.name]:updatedValue}});
      assert.equal(updated.status,200,table+': '+JSON.stringify(updated.body));
      assert.equal(updated.body[editable.name],updatedValue);
      assert.equal((await request(path,moduleViewer.token,'POST',{values})).status,403,table);
      assert.equal((await request(`/projects/${second}/records/${module}/${table}`,manager.token,'POST',{id:created.body.id,values:{[editable.name]:'Forbidden move'}})).status,404,table);
    }
    const listing=await request(`/projects/${first}/records/${module}`,moduleViewer.token);
    assert.equal(listing.status,200,module);
    for(const table of tables)assert(listing.body.sections.find(s=>s.table===table).rows.some(r=>r.id===parents[table]),table);
  }
});

test('team metrics distinguish missing values from measured zeros and validate ranges',async()=>{
 const pid=randomUUID();await run('INSERT INTO projects(id,owner_id,name) VALUES(?,?,?)',[pid,manager.id,'Team measurement acceptance']);
 const path=`/projects/${pid}/team`;
 let workspace=await request(path+'/workspace',manager.token);
 assert.equal(workspace.body.metrics.avgCapacity,null);assert.equal(workspace.body.metrics.raciHealthScore,null);
 const created=await request(path+'/members',manager.token,'POST',{name:'Member',email:'member@example.test',role:'Developer'});
 assert.equal(created.status,200);assert.equal(created.body.capacity_pct,null);
 assert.equal((await request(path+'/members',manager.token,'POST',{name:'Invalid',email:'invalid@example.test',role:'Developer',capacity_pct:150})).status,400);
 const changed=await request(path+'/members',manager.token,'POST',{id:created.body.id,name:'Member',email:'member@example.test',role:'Developer',capacity_pct:0,active_tasks:0,reviews_done:0});
 assert.equal(changed.status,200);
 workspace=await request(path+'/workspace',manager.token);
 assert.equal(workspace.body.metrics.avgCapacity,0);assert.equal(workspace.body.metrics.activeTasks,0);
});

test("short module forms preserve advanced data and allocate missing record codes", async () => {
  const pid = randomUUID();
  await run("INSERT INTO projects(id,owner_id,name) VALUES(?,?,?)", [pid, manager.id, "Basic forms"]);
  for (const [module, table, values, prefix] of [
    ["tests", "test_cases", {title:"Smoke",module:"Accounts",category:"Functional"}, "TC"],
    ["risks", "project_risks", {title:"Delay",category:"Schedule"}, "RSK"],
    ["knowledge", "knowledge_articles", {title:"Guide",category:"Setup"}, "KB"],
  ]) {
    const result=await request(`/projects/${pid}/records/${module}/${table}`,manager.token,"POST",{values});
    assert.equal(result.status,200);
    assert.equal(result.body.code,prefix+"-001");
    if(module==="tests"){
      assert.equal(result.body.status,"Pending");
      assert.equal(result.body.last_run,null);
      assert.equal(result.body.automated,0);
    }
  }
  const path=`/projects/${pid}/records/architecture/architecture_services`;
  const created=await request(path,manager.token,"POST",{values:{name:"Worker",instances:4}});
  const changed=await request(path,manager.token,"POST",{id:created.body.id,values:{name:"Queue worker"}});
  assert.equal(changed.body.instances,4);
  assert.equal(changed.body.status,null);
  await run("INSERT INTO requirements(id,project_id,title,code,inputs) VALUES(?,?,?,?,?)",["req-imported-123",pid,"Original","REQ-001","Retain this"]);
  const edited=await request(`/projects/${pid}/requirements/req-imported-123`,manager.token,"PATCH",{title:"Edited"});
  assert.equal(edited.status,200);
  assert.equal(edited.body.data.inputs,"Retain this");
});

test("business forms link scoped records, and Assistant follows the links privately without a provider",async()=>{
  const viewer = await account("client");
  const pid=randomUUID(),reqId=randomUUID(),otherId=randomUUID(),docId=randomUUID();
  await run("INSERT INTO projects(id,owner_id,name) VALUES(?,?,?)",[pid,manager.id,"Operations"]);
  await run("INSERT INTO project_members(id,project_id,user_id,role) VALUES(?,?,?,?)",[randomUUID(),pid,viewer.id,"viewer"]);
  for(const [id,project,title] of [[reqId,pid,"Launch approval"],[otherId,second,"Outside project"]]){
    await run("INSERT INTO requirements(id,project_id,code,title,validation) VALUES(?,?,?,?,?)",[id,project,"REQ-721",title,"Two reviewers must sign off"]);
  }
  await run("INSERT INTO documents(id,project_id,title,audience,responsible,related_requirement_id) VALUES(?,?,?,?,?,?)",[docId,pid,"Go live checklist","Release staff","Jordan Lee",reqId]);
  await run("INSERT INTO team_members(id,project_id,name,role,email,department) VALUES(?,?,?,?,?,?)",[randomUUID(),pid,"Jordan Lee","Lead","private@example.test","Operations"]);
  const url="/projects/"+pid+"/records/";
  const options=await request(url+"form/options",manager.token);
  assert.deepEqual(options.body,{requirements:[{id:reqId,code:"REQ-721",title:"Launch approval"}],people:["Jordan Lee"]});
  const risk=values=>request(url+"risks/project_risks",manager.token,"POST",{values:{category:"Delivery",title:"Late signoff",owner:"Jordan Lee",mitigation:"Reserve reviewer time",related_requirement_id:reqId,...values}});
  assert.equal((await risk({related_requirement_id:otherId})).status,400);
  assert.equal((await risk({review_date:"2026-02-31"})).status,400);
  assert.equal((await risk({impact:9})).status,400);
  const saved=await risk({review_date:"2027-03-20",impact:4,likelihood:3});
  assert.ok([200,201].includes(saved.status),JSON.stringify(saved.body));
  assert.equal((await get("SELECT rpn FROM project_risks WHERE project_id=?",[pid])).rpn,12);
  const ask=(token,prompt)=>request("/ai/consult",token,"POST",{project_id:pid,module:"assistant",prompt});
  const reply=await ask(manager.token,"What risks and documents are linked to REQ-721?");
  assert.equal(reply.status,200,JSON.stringify(reply.body));
  for(const detail of ["Local record lookup","Launch approval","Two reviewers","Go live checklist","Release staff","Reserve reviewer time","2027-03-20","relates to"])assert.ok(reply.body.text.includes(detail),reply.body.text);
  assert.doesNotMatch(reply.body.text,/private@example|Outside project/);
  const {projectGraph}=await import("../backend/src/services/project-graph.js");
  const linked=await projectGraph(pid,"project_manager","Which department owns the risk linked to REQ-721?");
  const required=linked.records.find(record=>record.kind==="requirement");
  const linkedRisk=linked.records.find(record=>record.kind==="risk");
  const assigned=linked.records.find(record=>record.kind==="team member");
  assert.equal(assigned.facts.department,"Operations");
  assert.ok(linked.relationships.some(edge=>edge.from===linkedRisk.ref && edge.to===required.ref && edge.relation==="relates to"));
  assert.ok(linked.relationships.some(edge=>edge.from===linkedRisk.ref && edge.to===assigned.ref && edge.relation==="assigned to"));
  const switchTopic=await projectGraph(pid,"project_manager","How does it compare to REQ-99999?","REQ-721");
  assert.equal(switchTopic.records.length,0);
  assert.match((await ask(manager.token,"Which documents are linked to REQ-99999?")).body.text,/couldn't find/);
  const history="/ai/consultations?project_id="+pid+"&module=assistant";
  assert.equal((await request(history,manager.token)).body.length,2);
  assert.deepEqual((await request(history,viewer.token)).body,[]);
  const client=await ask(viewer.token,"Go live checklist");
  assert.match(client.body.text,/Go live checklist/);
  assert.doesNotMatch(client.body.text,/reviewers|Late signoff|Reserve reviewer time/);
  assert.match((await ask(manager.token,"NonexistentUnicorn")).body.text,/couldn't find/);
  await run("UPDATE project_risks SET related_requirement_id=NULL WHERE project_id=?",[pid]);
  const missing=await projectGraph(pid,"project_manager","What risk mitigation is linked to REQ-721?");
  assert.deepEqual(missing.linkedRecords,[{kind:"risk",availableCount:0,sources:[]}]);
  assert.doesNotMatch(JSON.stringify(missing),/Two reviewers|Reserve reviewer time/);
  await run("UPDATE project_risks SET related_requirement_id=? WHERE project_id=?",[reqId,pid]);
  await run("DELETE FROM requirements WHERE id=?",[reqId]);
  assert.equal((await get("SELECT related_requirement_id FROM documents WHERE id=?",[docId])).related_requirement_id,null);
  assert.equal((await get("SELECT related_requirement_id FROM project_risks WHERE project_id=?",[pid])).related_requirement_id,null);
});

test("module forms round-trip business fields and find linked records beyond the first batch",async()=>{
  const pid=randomUUID(), requirement=randomUUID();
  await run("INSERT INTO projects(id,owner_id,name) VALUES(?,?,?)",[pid,manager.id,"Shipping"]);
  await run("INSERT INTO requirements(id,project_id,code,title) VALUES(?,?,?,?)",[requirement,pid,"REQ-099","Dispatch confirmation"]);
  const cases=[
    ["architecture","architecture_services",{name:"Dispatch",purpose:"Notify drivers",responsible:"Logistics",status:"Planned"}],
    ["repository","repo_metadata",{repo_url:"https://example.test/dispatch",default_branch:"trunk",purpose:"Dispatch service",responsible:"Engineering",visibility:"Internal"}],
    ["uiux","ui_screens",{name:"Dispatch queue",route:"/queue",purpose:"Assign a driver",audience:"Dispatchers",design_url:"https://design.example.test/queue"}],
    ["database","database_tables",{table_name:"parcels",responsible:"Operations",data_classification:"Internal",retention_policy:"One year"}],
    ["api","api_endpoints",{method:"POST",path:"/dispatch",summary:"Confirm release",access_policy:"Dispatchers only",responsible:"Operations"}],
    ["tests","test_cases",{title:"Dispatch check",module:"Shipping",category:"Manual",env:"Test",procedure_text:"Confirm release",actual_result:"Driver notified",tester:"Test lead"}],
    ["knowledge","knowledge_articles",{title:"Driver onboarding",category:"Guides",owner:"Operations",audience:"New drivers",content_md:"Collect a badge"}],
    ["team","team_members",{name:"Test lead",role:"Tester",email:"tester@example.test",responsibilities:"Run shipping checks",department:"QA",capacity_pct:0}],
  ];
  for(const [module,table,fields] of cases) {
    const values=module==="team"?fields:{...fields,related_requirement_id:requirement};
    const path="/projects/"+pid+"/records/"+module+"/"+table;
    const saved=await request(path,manager.token,"POST",{values});
    assert.equal(saved.status,200,JSON.stringify(saved.body));
    const stored=await get(`SELECT * FROM ${table} WHERE id=?`,[saved.body.id]);
    for(const [key,value] of Object.entries(values))assert.equal(stored[key],value,table+"."+key);
    if(module==="repository")assert.equal((await request(path,manager.token,"POST",{id:stored.id,values:{repo_url:"https://name:secret@example.test/dispatch"}})).status,400);
  }
  await run("INSERT INTO documents(id,project_id,title,content_md,related_requirement_id) VALUES(?,?,?,?,?)",[randomUUID(),pid,"Dispatch handbook","x".repeat(5000)+"handoverpoint",requirement]);
  await run("WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<70) INSERT INTO documents(id,project_id,title) SELECT 'later-'||x,?,'Later '||x FROM n",[pid]);
  const {projectGraph}=await import("../backend/src/services/project-graph.js");
  const evidence=await projectGraph(pid,"project_manager","handoverpoint");
  assert.match(evidence.records[0].facts.content_md,/handoverpoint/);
  assert.ok(evidence.records.some(item=>item.title==="Dispatch confirmation"));
  const qa=await projectGraph(pid,"qa_engineer","Which tests cover REQ-099?");
  assert.ok(qa.records.some(item=>item.facts.actual_result==="Driver notified"));
  assert.ok(qa.records.every(item=>["requirement","test case"].includes(item.kind)));
});

test("Assistant sends scoped evidence to a simulated provider and falls back on failure", async (t) => {
  const { env } = await import("../backend/src/config/env.js");
  const previousKey = env.GROQ_API_KEY;
  const localOnly = process.env.ASSISTANT_LOCAL_ONLY;
  const nativeFetch = globalThis.fetch;
  let captured;
  let fail = false;
  let invalidRef = false;
  t.after(() => {
    env.GROQ_API_KEY = previousKey;
    process.env.ASSISTANT_LOCAL_ONLY = localOnly;
    globalThis.fetch = nativeFetch;
  });
  globalThis.fetch = async (url, options) => {
    if (String(url).startsWith(base + "/")) return nativeFetch(url, options);
    if (url !== "https://api.groq.com/openai/v1/chat/completions") throw Error("Unexpected request");
    captured = JSON.parse(options.body);
    if (fail) return new Response("private provider error", { status: 503 });
    return Response.json({choices:[{message:{content:invalidRef?"Unsupported claim [S55].":"Release requires approval [S1]."}}]});
  };
  env.GROQ_API_KEY = "test-only";
  process.env.ASSISTANT_LOCAL_ONLY = "0";
  const pid=randomUUID(),reqId=randomUUID();
  await run("INSERT INTO projects(id,owner_id,name) VALUES(?,?,?)",[pid,manager.id,"Model test"]);
  await run("INSERT INTO requirements(id,project_id,code,title) VALUES(?,?,?,?)",[reqId,pid,"REQ-123","Release approval"]);
  await run("INSERT INTO documents(id,project_id,title,related_requirement_id,responsible) VALUES(?,?,?,?,?)",[randomUUID(),pid,"Review policy",reqId,"Review lead"]);
  await run("INSERT INTO team_members(id,project_id,name,role,email) VALUES(?,?,?,?,?)",[randomUUID(),pid,"Review lead","Manager","hidden@example.test"]);
  const ask = () => request("/ai/consult",manager.token,"POST",{project_id:pid,module:"assistant",prompt:"Who owns the Review policy?"});
  const generated=await ask();
  assert.match(generated.body.text,/Release requires approval/);
  assert.match(generated.body.text,/Sources/);
  const {evidence}=JSON.parse(captured.messages.at(-1).content);
  assert.ok(evidence.relationships.some(edge=>edge.relation==="assigned to"));
  assert.ok(evidence.relationships.some(edge=>edge.relation==="relates to"));
  assert.doesNotMatch(JSON.stringify(captured),/hidden@example|related_requirement_id/);
  invalidRef=true;
  const unsupported=await ask();
  assert.match(unsupported.body.text,/Local record lookup/);
  assert.doesNotMatch(unsupported.body.text,/Unsupported claim/);
  fail=true;
  const local=await ask();
  assert.match(local.body.text,/Local record lookup/);
  assert.match(local.body.text,/Review lead/);
  assert.doesNotMatch(local.body.text,/private provider error/);
});

test("all six roles sign in only with the assigned role", async () => {
  for (const role of ["project_manager", "business_analyst", "developer", "qa_engineer", "designer", "client"]) {
    const { email, password } = await account(role);
    const mismatch = role === "client" ? "developer" : "client";
    const result = await request("/auth/login", null, "POST", { email, password, role: mismatch });
    assert.equal(result.status, 401);
  }
});
