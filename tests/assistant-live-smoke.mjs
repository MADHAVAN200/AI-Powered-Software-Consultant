// Opt-in only. Calls the configured provider with disposable, randomized records.
import assert from "node:assert/strict";
import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const directory = mkdtempSync(join(tmpdir(), "assistant-live-"));
process.env.DB_PATH = join(directory, "test.sqlite3");
process.env.NODE_ENV = "test";
const { env } = await import("../backend/src/config/env.js");
assert.equal(env.DB_PATH, process.env.DB_PATH);
assert.ok(
  env.GROQ_API_KEY && process.env.ASSISTANT_LOCAL_ONLY !== "1",
  "Live Groq access is required",
);
const { ensureIndexes, run, get, closeDatabase } = await import("../backend/src/config/db.js");
const { default: app } = await import("../backend/src/app.js");

await ensureIndexes();
const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const base = `http://127.0.0.1:${server.address().port}/api/v1`;
const pid = randomUUID();
const project = "/projects/" + pid;
const mark = () => randomBytes(4).toString("hex");
const outside = mark();
const confidential = mark();
const code = "REQ-" + randomInt(1000, 9900);
const modelNames = new Set();
let failed = 0,
  passed = 0;
const selected = process.argv.slice(2);

async function session(role) {
  const id = randomUUID(),
    token = randomBytes(32).toString("hex");
  const now = new Date().toISOString();
  await run(
    "INSERT INTO accounts(id,email,full_name,role,password_hash,password_salt,created_at) VALUES(?,?,?,?,?,?,?)",
    [id, id + "@example.test", "Disposable acceptance", role, "unused", "unused", now],
  );
  await run("INSERT INTO sessions VALUES(?,?,?,?)", [
    createHash("sha256").update(token).digest("hex"),
    id,
    new Date(Date.now() + 3600000).toISOString(),
    now,
  ]);
  return { token, id, role };
}
const manager = await session("project_manager");
async function post(path, data, user = manager) {
  const response = await fetch(base + path, {
    method: "POST",
    headers: { Authorization: "Bearer " + user.token, "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  assert.ok(response.ok, path + " returned " + response.status);
  return response.json();
}
async function save(module, table, values, id) {
  return post(project + "/records/" + module + "/" + table, { values, id });
}

// Observe the live HTTP status without substituting a response or logging headers or credentials.
const send = globalThis.fetch;
let provider;
globalThis.fetch = async (url, options) => {
  if (String(url).startsWith(base + "/")) return send(url, options);
  assert.equal(url, "https://api.groq.com/openai/v1/chat/completions");
  const request = JSON.parse(options.body);
  assert.ok(
    !options.body.includes(confidential) && !options.body.includes(outside),
    "Unexpected private evidence",
  );
  const response = await send(url, options);
  provider = {
    status: response.status,
    retry: Number(response.headers.get("retry-after")),
    model: request.model,
    graph: JSON.parse(request.messages.at(-1).content).evidence,
  };
  return response;
};
const simplify = (value) =>
  String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
async function check(
  name,
  prompt,
  expected,
  { history = [], user = manager, absent = [], unknown = false } = {},
) {
  if (selected.length && !selected.includes(name)) return;

  const body = { module: "assistant", project_id: pid, prompt, history };
  let result;
  for (let attempt = 0; attempt < 3; attempt++) {
    provider = undefined;
    result = await post("/ai/consult", body, user);
    if (provider?.status !== 429 || attempt === 2) break;
    const seconds = Math.ceil(provider.retry || 30) + 1;
    if (seconds > 90) break;
    console.log("Rate limit, waiting", seconds, "seconds");
    await wait(seconds * 1000);
  }
  const graph = provider?.graph ?? { records: [], relationships: [] };
  for (const value of absent) {
    assert.ok(
      !simplify(JSON.stringify(graph)).includes(simplify(value)),
      name + " contained excluded evidence",
    );
  }
  const persisted = await get("SELECT model_used,content FROM ai_analyses WHERE id=?", [result.id]);
  assert.equal(JSON.parse(persisted.content).response, result.text);
  const answer = result.text.split("\n\n**Sources**")[0];
  const problems = [];
  if (provider?.status !== 200 || persisted.model_used !== provider?.model)
    problems.push("No live answer (" + (provider?.status ?? "no call") + ")");
  else modelNames.add(persisted.model_used);
  const citations = Array.from(answer.matchAll(/\bS\d+\b/g), (m) => m[0]);
  const cited = graph.records.filter((record) => citations.includes(record.ref));
  if (citations.some((ref) => !cited.some((r) => r.ref === ref))) problems.push("Unknown source");
  for (const [kind, value] of expected) {
    if (!answer.includes(value)) problems.push("Missing value for " + kind);
    if (
      !cited.some(
        (record) =>
          record.kind === kind && simplify(JSON.stringify(record.facts)).includes(simplify(value)),
      )
    )
      problems.push("Missing supporting citation for " + kind);
  }
  if (
    unknown &&
    !/not (?:specified|provided|recorded|listed|available|included|mentioned|found|contain|state|given|present|shown|documented|indicate|have|supply|disclose)|no\b|unknown|cannot|can't|missing|isn't|don't|doesn't|absent|unavailable/i.test(
      answer,
    )
  )
    problems.push("Missing information was not acknowledged");
  for (const value of [...absent, confidential, outside])
    if (simplify(result.text).includes(simplify(value))) problems.push("Unexpected value");
  console.log(
    problems.length ? "FAIL" : "PASS",
    name,
    JSON.stringify(problems),
    answer.slice(0, 480),
  );
  if (problems.length) failed++;
  else passed++;
  return [
    { role: "user", content: prompt },
    { role: "assistant", content: result.text },
  ];
}

try {
  const other = randomUUID();
  await run("INSERT INTO projects(id,name,owner_id) VALUES(?,?,?),(?,?,?)", [
    pid,
    "Parcel release",
    manager.id,
    other,
    "Unrelated project",
    manager.id,
  ]);
  await run("INSERT INTO requirements(id,project_id,code,title,validation) VALUES(?,?,?,?,?)", [
    randomUUID(),
    other,
    code,
    "Parcel release",
    outside,
  ]);
  const client = await session("client");
  const qa = await session("qa_engineer");
  await run("INSERT INTO project_members(id,project_id,user_id,role) VALUES(?,?,?,?)", [
    randomUUID(),
    pid,
    qa.id,
    "viewer",
  ]);
  await run("INSERT INTO project_members(id,project_id,user_id,role) VALUES(?,?,?,?)", [
    randomUUID(),
    pid,
    client.id,
    "viewer",
  ]);
  const goal = "Target-" + mark();
  await run("INSERT INTO project_overview(id,project_id,expected_outcome) VALUES(?,?,?)", [
    randomUUID(),
    pid,
    goal,
  ]);
  const approval = "Approval-" + mark();
  await post(project + "/requirements", {
    code,
    title: "Release confirmation",
    validation: "Obtain " + approval + " before dispatch",
    priority: "high",
  });
  const req = await get("SELECT id FROM requirements WHERE project_id=? AND code=?", [pid, code]);
  const linked = { related_requirement_id: req.id };
  const owner = "Coordinator-" + mark(),
    department = "Logistics-" + mark();
  await save("team", "team_members", {
    name: owner,
    department,
    role: "Release coordinator",
    responsibilities: "Approve carrier handovers",
    email: confidential + "@example.test",
  });
  const audience = "Readers-" + mark();
  await run(
    "INSERT INTO documents(id,project_id,title,audience,responsible,content_md,related_requirement_id) VALUES(?,?,?,?,?,?,?)",
    [randomUUID(), pid, "Dispatch manual", audience, owner, "Review the carrier manifest", req.id],
  );
  const runtime = "Runtime-" + mark();
  await save("architecture", "architecture_services", {
    ...linked,
    name: "Manifest processor",
    runtime,
    purpose: "Build carrier manifests",
  });
  const branch = "release-" + mark();
  await save("repository", "repo_metadata", {
    ...linked,
    repo_url: "https://example.test/shipping",
    default_branch: branch,
  });
  const route = "/dispatch/" + mark();
  await save("uiux", "ui_screens", {
    ...linked,
    name: "Carrier console",
    route,
    audience: "Dispatchers",
  });
  const retention = "Policy-" + mark();
  await save("database", "database_tables", {
    ...linked,
    table_name: "parcels",
    retention_policy: "Retain under " + retention,
  });
  const access = "Group-" + mark();
  await save("api", "api_endpoints", {
    ...linked,
    method: "POST",
    path: "/release",
    summary: "Confirm carrier handover",
    access_policy: "Only " + access,
  });
  const receipt = "Receipt-" + mark();
  const test = await save("tests", "test_cases", {
    ...linked,
    title: "Carrier handoff",
    category: "Manual",
    module: "Shipping",
    actual_result: "Returned " + receipt,
    status: "Passed",
  });
  const mitigation = "Checklist-" + mark();
  const risk = await save("risks", "project_risks", {
    ...linked,
    title: "Lost shipment",
    category: "Delivery",
    mitigation: "Run " + mitigation,
    owner,
  });
  const guide = "Form-" + mark();
  const article = await save("knowledge", "knowledge_articles", {
    ...linked,
    title: "Driver onboarding",
    category: "Handbook",
    content_md: "Submit " + guide + " before induction",
  });
  await save("risks", "project_risks", {
    title: "Lost shipment",
    category: "Delivery",
    mitigation: "Run an unrelated process",
    owner: "Other owner",
  });
  await check("overview", "What is the expected business outcome of this project?", [
    ["project overview", goal],
  ]);
  await check("requirements", "What approval is required for " + code + "?", [
    ["requirement", approval],
  ]);
  await check("documentation", "Who are the intended readers of the Dispatch manual?", [
    ["document", audience],
  ]);
  await check("architecture", "Which runtime is used by the Manifest processor service?", [
    ["service", runtime],
  ]);
  await check("repository", "Which branch is the default for the repository?", [
    ["repository", branch],
  ]);
  await check("uiux", "What is the page path for the Carrier console screen?", [["screen", route]]);
  await check("database", "What is the retention policy for the parcels table?", [
    ["database table", retention],
  ]);
  await check("api", "Which group has access to POST /release?", [["API endpoint", access]]);
  await check("tests", "What was the actual result of " + test.code + "?", [
    ["test case", receipt],
  ]);
  await check("risks", "How do we mitigate " + risk.code + "?", [["risk", mitigation]]);
  await check("knowledge", "Which form is needed for Driver onboarding in the knowledge base?", [
    ["knowledge article", guide],
  ]);
  await check("team", "Which department is " + owner + " in?", [["team member", department]]);
  await check(
    "links",
    "For " +
      code +
      ", what test result, risk mitigation and knowledge article instructions are linked? Give their exact references.",
    [
      ["test case", receipt],
      ["risk", mitigation],
      ["knowledge article", guide],
    ],
    { absent: ["unrelated process"] },
  );
  await check(
    "two-hop",
    "Who owns the risk linked to " + code + " and which department does that person work in?",
    [
      ["risk", owner],
      ["team member", department],
    ],
    { absent: ["Other owner"] },
  );
  const previous = await check("before-edit", "Which form does " + article.code + " require?", [
    ["knowledge article", guide],
  ]);
  const changed = "Form-" + mark();
  await save(
    "knowledge",
    "knowledge_articles",
    { content_md: "Submit " + changed + " before induction" },
    article.id,
  );
  await check("after-edit", "Which form does it require now?", [["knowledge article", changed]], {
    history: previous ?? [
      { role: "user", content: "Which form does " + article.code + " require?" },
    ],
    absent: [guide],
  });
  await check("missing", "What is the budget in dollars for the Dispatch manual?", [], {
    unknown: true,
  });
  await check(
    "client",
    "Who reads the Dispatch manual and which department is its owner in?",
    [["document", audience]],
    { user: client, absent: [department], unknown: true },
  );
  await check(
    "qa",
    "Which test result is linked to " + code + " and what is the related documentation audience?",
    [["test case", receipt]],
    { user: qa, absent: [audience, department, approval], unknown: true },
  );
  await save("risks", "project_risks", { related_requirement_id: null }, risk.id);
  await check("removed-link", "What risk mitigation is linked to " + code + "?", [], {
    unknown: true,
    absent: [mitigation, "unrelated process", approval],
  });
  console.log(JSON.stringify({ models: [...modelNames], passed, failed }));
  if (failed || !passed) process.exitCode = 1;
} finally {
  globalThis.fetch = send;
  await new Promise((resolve) => server.close(resolve));
  await closeDatabase();
  rmSync(directory, { recursive: true, force: true });
}
