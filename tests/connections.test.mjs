import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID, randomBytes, createHash } from "node:crypto";
process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "connections-test-")), "db.sqlite3");
process.env.NODE_ENV = "production";
process.env.INTEGRATION_ENCRYPTION_KEY = randomBytes(32).toString("hex");
const { ensureIndexes, run, get } = await import("../backend/src/config/db.js");
const { encryptCredential, decryptCredential, connectionSchema, collectSnapshot, providerRequest } =
  await import("../backend/src/services/connections.js");
await ensureIndexes();
const { default: app } = await import("../backend/src/app.js");
const server = app.listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
after(() => new Promise((r) => server.close(r)));
const base = `http://127.0.0.1:${server.address().port}/api/v1`;
const pid = randomUUID(),
  other = randomUUID();
const users = {};
for (const role of ["project_manager", "developer", "client"]) {
  const id = randomUUID(),
    token = randomBytes(32).toString("hex");
  await run(
    "INSERT INTO accounts(id,email,full_name,role,password_hash,password_salt,created_at) VALUES(?,?,?,?,?,?,?)",
    [id, `${id}@example.test`, "Fixture", role, "unused", "unused", new Date().toISOString()],
  );
  await run("INSERT INTO sessions VALUES(?,?,?,?)", [
    createHash("sha256").update(token).digest("hex"),
    id,
    new Date(Date.now() + 3600000).toISOString(),
    new Date().toISOString(),
  ]);
  users[role] = { id, token };
}
for (const id of [pid, other])
  await run("INSERT INTO projects(id,owner_id,name) VALUES(?,?,?)", [
    id,
    users.project_manager.id,
    "Fixture",
  ]);
for (const role of ["developer", "client"])
  await run("INSERT INTO project_members(id,project_id,user_id,role) VALUES(?,?,?,?)", [
    randomUUID(),
    pid,
    users[role].id,
    role,
  ]);
const realFetch = globalThis.fetch;
async function request(path, role = "project_manager", method = "GET", body) {
  const response = await realFetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(role ? { Authorization: `Bearer ${users[role].token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: response.status, body: await response.json() };
}
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const github = { provider: "github", owner: "example", repository: "work" };
const jira = {
  provider: "jira",
  site: "https://example.atlassian.net",
  email: "sync@example.test",
  projectKey: "WORK",
};

test("credentials require a key, authenticate ciphertext and bind it to project/provider", () => {
  const encrypted = encryptCredential("private-token", `${pid}:github`);
  assert.ok(!encrypted.includes("private-token"));
  assert.equal(decryptCredential(encrypted, `${pid}:github`), "private-token");
  assert.throws(() => decryptCredential(encrypted, `${other}:github`));
  const key = process.env.INTEGRATION_ENCRYPTION_KEY;
  delete process.env.INTEGRATION_ENCRYPTION_KEY;
  assert.throws(() => encryptCredential("secret", "scope"), /Configure/);
  process.env.INTEGRATION_ENCRYPTION_KEY = key;
});
test("provider config rejects private hosts, paths, ports and injected queries", () => {
  for (const site of [
    "http://localhost",
    "https://127.0.0.1",
    "https://example.atlassian.net.evil.test",
    "https://example.atlassian.net:443",
    "https://example.atlassian.net/path",
    "https://user@example.atlassian.net",
  ])
    assert.equal(connectionSchema.safeParse({ ...jira, site, token: "secret" }).success, false);
  assert.equal(
    connectionSchema.safeParse({ ...jira, projectKey: "WORK OR project=OTHER", token: "secret" })
      .success,
    false,
  );
  assert.equal(
    connectionSchema.safeParse({ ...github, repository: "..", token: "secret" }).success,
    false,
  );
});
test("GitHub pagination uses fixed endpoints, blocks redirects and sanitizes links", async () => {
  let calls = 0;
  const result = await collectSnapshot(github, "secret", async (url, options) => {
    calls++;
    assert.ok(url.startsWith("https://api.github.com/repos/example/work"));
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.Authorization, "Bearer secret");
    if (calls === 1) return json({ id: 1, full_name: "example/work" });
    if (calls === 2)
      return json(
        Array.from({ length: 100 }, (_, i) => ({
          id: i + 2,
          number: i + 1,
          title: "PR",
          state: "open",
          html_url: "javascript:alert(1)",
        })),
      );
    return json([]);
  });
  assert.equal(calls, 3);
  assert.equal(result.length, 101);
  assert.equal(result[1].url, "https://github.com/example/work/pull/1");
});
test("Jira cursor pagination and minimal persisted fields", async () => {
  let calls = 0;
  const result = await collectSnapshot(jira, "secret", async (url, options) => {
    calls++;
    if (calls === 1) return json({ id: "1", key: "WORK" });
    const body = JSON.parse(options.body);
    assert.equal(body.jql, 'project = "WORK" ORDER BY updated DESC, key ASC');
    if (calls === 2)
      return json({
        issues: [
          {
            id: "2",
            key: "WORK-2",
            fields: { summary: "Issue", status: { name: "Open" }, secret: "omit" },
          },
        ],
        nextPageToken: "next",
        isLast: false,
      });
    assert.equal(body.nextPageToken, "next");
    return json({ issues: [], isLast: true });
  });
  assert.equal(calls, 3);
  assert.equal(result.length, 1);
  assert.ok(!JSON.stringify(result).includes("omit"));
  await assert.rejects(
    collectSnapshot(jira, "secret", async (url) =>
      json(url.includes("/project/") ? { id: "1", key: "WORK" } : { issues: [], isLast: false }),
    ),
    /incomplete/,
  );
});
test("provider errors redact bodies and reject oversized responses", async () => {
  await assert.rejects(
    providerRequest(github, "secret", "/repos/example/work", {}, async () =>
      json({ secret: "never expose" }, 401),
    ),
    /denied access/,
  );
  await assert.rejects(
    providerRequest(github, "secret", "/repos/example/work", {}, async () => json({}, 429)),
    /rate limit/,
  );
  await assert.rejects(
    providerRequest(
      github,
      "secret",
      "/repos/example/work",
      {},
      async () => new Response("x".repeat(8 * 1024 * 1024 + 1)),
    ),
    /8 MB/,
  );
});
test("API connections enforce roles, persist encrypted snapshots, retain on failure and isolate projects", async () => {
  const path = `/projects/${pid}/connections`;
  assert.equal((await request(path, null)).status, 401);
  assert.equal((await request(`/projects/${other}/connections`, "developer")).status, 403);
  for (const role of ["developer", "client"])
    assert.equal(
      (await request(path + "/github", role, "POST", { ...github, token: "secret" })).status,
      403,
    );
  let fail = false;
  globalThis.fetch = async (url, options) => {
    assert.ok(String(url).startsWith("https://api.github.com/"));
    if (fail) return json({ error: "secret" }, 401);
    return String(url).includes("/pulls?")
      ? json([{ id: 2, number: 1, title: "Real upstream fixture", state: "open" }])
      : json({ id: 1, full_name: "example/work" });
  };
  try {
    assert.equal(
      (
        await request(path + "/github", "project_manager", "POST", {
          owner: "example",
          repository: "work",
          token: "secret",
        })
      ).status,
      200,
    );
    const row = await get("SELECT * FROM app_connections WHERE project_id=?", [pid]);
    assert.notEqual(row.credential_ciphertext, "secret");
    const list = await request(path, "developer");
    assert.equal(list.body.canManage, false);
    assert.ok(!JSON.stringify(list.body).includes("credential"));
    assert.ok(!JSON.stringify(list.body).includes("secret"));
    for (let i = 0; i < 2; i++)
      assert.equal((await request(path + "/github/sync", "project_manager", "POST")).body.count, 2);
    const before = (await request(path + "/github/records")).body;
    fail = true;
    assert.equal((await request(path + "/github/sync", "project_manager", "POST")).status, 502);
    assert.deepEqual((await request(path + "/github/records")).body, before);
    await run("UPDATE app_connections SET lease_until=? WHERE project_id=?", [
      Date.now() + 90000,
      pid,
    ]);
    assert.equal((await request(path + "/github/sync", "project_manager", "POST")).status, 409);
    assert.equal((await request(path + "/github", "project_manager", "DELETE")).status, 409);
    await run("UPDATE app_connections SET lease_until=0 WHERE project_id=?", [pid]);
    assert.equal((await request(path + "/github", "project_manager", "DELETE")).status, 200);
    assert.equal(await get("SELECT * FROM app_connections WHERE project_id=?", [pid]), null);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('public GitHub omits authorization while Jira still requires a token', async () => {
  const config = connectionSchema.parse({provider:'github',owner:'example',repository:'work'});
  assert.equal(config.token, '');
  assert.equal(connectionSchema.safeParse({provider:'jira',site:'https://example.atlassian.net',email:'a@example.test',projectKey:'EX',token:''}).success, false);
  let headers;
  await providerRequest(config, '', '/repos/example/work', {}, async (_url, options) => {
    headers=options.headers;
    return new Response('{}',{headers:{'Content-Type':'application/json'}});
  });
  assert.equal(headers.Authorization, undefined);
});


test('readiness confirms the initialized SQLite database without revealing details', async () => {
  const response=await fetch(base+'/ready');
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'no-store');
  assert.deepEqual(await response.json(),{status:'ready'});
});

test('Jira demo is opt-in, idempotent, project scoped and separate from real connections',async()=>{
 const demoPath=`/projects/${pid}/connections/jira/demo`;
 assert.equal((await request(demoPath,'developer')).body.records.length,0);
 assert.equal((await request(demoPath,'developer','POST',{})).status,403);
 const before=await get('SELECT count(*) AS n FROM app_connections');
 for(let i=0;i<2;i++)assert.equal((await request(demoPath,'project_manager','POST',{})).status,200);
 const loaded=await request(demoPath,'developer');
 assert.equal(loaded.body.demo,true);assert.equal(loaded.body.records.length,3);
 assert.equal((await request(`/projects/${other}/connections/jira/demo`,'project_manager')).body.records.length,0);
 assert.deepEqual(await get('SELECT count(*) AS n FROM app_connections'),before);
 assert.equal((await request(demoPath,'project_manager','DELETE')).status,200);
 assert.equal((await request(demoPath,'project_manager')).body.records.length,0);
});
