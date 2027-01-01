import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID, randomBytes } from "node:crypto";
process.env.DB_PATH = join(mkdtempSync(join(tmpdir(), "lifecycle-")), "db.sqlite3");
process.env.NODE_ENV = "production";
process.env.INTEGRATION_ENCRYPTION_KEY = randomBytes(32).toString("hex");
const { ensureIndexes, run, get, all, exec, transaction } =
  await import("../backend/src/config/db.js");
const { passwordHash, digest } = await import("../backend/src/services/identity.js");
const { nextRecordCode } = await import("../backend/src/services/record-codes.js");
await ensureIndexes();
await ensureIndexes();
const { default: app } = await import("../backend/src/app.js");
const server = app.listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
after(() => new Promise((r) => server.close(r)));
const base = `http://127.0.0.1:${server.address().port}/api/v1`;
async function request(path, token, method = "GET", body) {
  const res = await fetch(base + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
}
async function account(role = "developer") {
  const id = randomUUID(),
    password = randomBytes(24).toString("hex"),
    email = `${id}@example.test`,
    hash = await passwordHash(password);
  await run(
    "INSERT INTO accounts(id,email,full_name,role,password_hash,password_salt,created_at) VALUES(?,?,?,?,?,?,?)",
    [id, email, "Test", role, hash.hash, hash.salt, new Date().toISOString()],
  );
  const result = { id, email, password, role };
  result.token = (await login(result)).body.access_token;
  return result;
}
const login = (user) =>
  request("/auth/login", null, "POST", {
    email: user.email,
    password: user.password,
    role: user.role,
  });
const manager = await account("project_manager"),
  dev = await account();
const pid = randomUUID();
await run("INSERT INTO projects(id,owner_id,name) VALUES(?,?,?)", [
  pid,
  manager.id,
  "Lifecycle fixture",
]);

test("administration rejects non-administrators and does not expose credential hashes", async () => {
  assert.equal((await request("/accounts", dev.token)).status, 403);
  assert.equal(
    (await request(`/accounts/${manager.id}`, dev.token, "PATCH", { disabled: true })).status,
    403,
  );
  const result = await request("/accounts", manager.token);
  assert.equal(result.status, 200);
  assert.ok(!JSON.stringify(result.body).includes("password_hash"));
  assert.equal(
    (await request(`/accounts/${manager.id}`, manager.token, "PATCH", { disabled: true })).status,
    409,
  );
  assert.equal(
    (await request(`/accounts/${manager.id}`, manager.token, "PATCH", { role: "client" })).status,
    409,
  );
});
test("invitation token is hashed, single-use under concurrency, and excluded from audit", async () => {
  const email = `${randomUUID()}@example.test`;
  const invited = await request("/accounts", manager.token, "POST", {
    email,
    full_name: "Invited",
    role: "developer",
  });
  assert.equal(invited.status, 201);
  const token = invited.body.recovery_token;
  const row = await get("SELECT * FROM account_recovery WHERE user_id=?", [invited.body.id]);
  assert.equal(row.token_hash, digest(token));
  assert.ok(!JSON.stringify(await all("SELECT * FROM security_events")).includes(token));
  const password = "A long invitation passphrase";
  const responses = await Promise.all(
    [1, 2].map(() => request("/auth/recover", null, "POST", { token, password })),
  );
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 400]);
  assert.equal((await login({ email, password, role: "developer" })).status, 200);
});
test("offboarding and role changes revoke every session and pending recovery", async () => {
  const user = await account();
  const second = (await login(user)).body.access_token;
  assert.equal(
    (await request(`/accounts/${user.id}`, manager.token, "PATCH", { disabled: true })).status,
    200,
  );
  for (const token of [user.token, second])
    assert.equal((await request("/auth/me", token)).status, 401);
  assert.equal((await login(user)).status, 401);
  await request(`/accounts/${user.id}`, manager.token, "PATCH", { disabled: false });
  const active = (await login(user)).body.access_token;
  await request(`/accounts/${user.id}`, manager.token, "PATCH", { role: "client" });
  assert.equal((await request("/auth/me", active)).status, 401);
  assert.equal((await login({ ...user, role: "client" })).status, 200);
});
test("membership removal also removes ownership access and revokes sessions", async () => {
  const user = await account(),
    project = randomUUID();
  await run("INSERT INTO projects(id,owner_id,name) VALUES(?,?,?)", [
    project,
    user.id,
    "Owned project",
  ]);
  assert.equal((await request(`/projects/${project}/records/api`, user.token)).status, 200);
  assert.equal(
    (
      await request(`/accounts/${user.id}/membership`, manager.token, "POST", {
        project_id: project,
        grant: false,
      })
    ).status,
    200,
  );
  const fresh = (await login(user)).body.access_token;
  assert.equal((await request(`/projects/${project}/records/api`, fresh)).status, 403);
});
test("recovery expiry and password changes invalidate old credentials and sessions", async () => {
  const user = await account();
  const issued = await request(`/accounts/${user.id}/recovery`, manager.token, "POST", {});
  assert.equal((await request("/auth/me", user.token)).status, 401);
  assert.equal((await login(user)).status, 401);
  await run("UPDATE account_recovery SET expires_at=? WHERE user_id=?", [
    "2000-01-01T00:00:00.000Z",
    user.id,
  ]);
  assert.equal(
    (
      await request("/auth/recover", null, "POST", {
        token: issued.body.recovery_token,
        password: "New secure passphrase here",
      })
    ).status,
    400,
  );
  const next = await request(`/accounts/${user.id}/recovery`, manager.token, "POST", {});
  assert.equal(
    (
      await request("/auth/recover", null, "POST", {
        token: next.body.recovery_token,
        password: "New secure passphrase here",
      })
    ).status,
    200,
  );
  user.password = "New secure passphrase here";
  user.token = (await login(user)).body.access_token;
  assert.equal(
    (
      await request("/auth/change-password", user.token, "POST", {
        current_password: "wrong",
        new_password: "Another secure passphrase here",
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await request("/auth/change-password", user.token, "POST", {
        current_password: user.password,
        new_password: "Another secure passphrase here",
      })
    ).status,
    200,
  );
  assert.equal((await request("/auth/me", user.token)).status, 401);
  assert.equal((await login(user)).status, 401);
});
test("account update rolls back if audit write fails; audit events reject modification", async () => {
  const user = await account();
  await exec(
    `CREATE TRIGGER test_audit_failure BEFORE INSERT ON security_events WHEN NEW.action='account.updated' BEGIN SELECT RAISE(ABORT,'Injected audit failure'); END;`,
  );
  try {
    assert.equal(
      (await request(`/accounts/${user.id}`, manager.token, "PATCH", { disabled: true })).status,
      500,
    );
    assert.equal((await get("SELECT disabled FROM accounts WHERE id=?", [user.id])).disabled, 0);
    assert.equal((await request("/auth/me", user.token)).status, 200);
  } finally {
    await exec("DROP TRIGGER test_audit_failure");
  }
  await assert.rejects(run("DELETE FROM security_events"), /append only/);
});
test("transaction rollback is isolated from another connection and read sees committed state", async () => {
  const row = randomUUID(),
    outside = randomUUID();
  let started;
  const ready = new Promise((r) => (started = r));
  let release;
  const barrier = new Promise((r) => (release = r));
  const work = transaction(async () => {
    await run("INSERT INTO projects(id,name) VALUES(?,?)", [row, "Rollback"]);
    started();
    await barrier;
    throw new Error("Injected failure");
  });
  const failed = assert.rejects(work, /Injected failure/);
  await ready;
  assert.equal(await get("SELECT id FROM projects WHERE id=?", [row]), null);
  const unrelated = run("INSERT INTO projects(id,name) VALUES(?,?)", [outside, "Independent"]);
  release();
  await failed;
  await unrelated;
  assert.equal(await get("SELECT id FROM projects WHERE id=?", [row]), null);
  assert.ok(await get("SELECT id FROM projects WHERE id=?", [outside]));
});
test("code allocation survives concurrent calls, deletion and existing manual codes", async () => {
  await run("INSERT INTO requirements(id,project_id,code,title) VALUES(?,?,?,?)", [
    randomUUID(),
    pid,
    "REQ-900",
    "Existing",
  ]);
  const codes = await Promise.all(Array.from({ length: 12 }, () => nextRecordCode(pid, "REQ")));
  assert.equal(new Set(codes).size, 12);
  assert.ok(codes.every((c) => Number(c.slice(4)) > 900));
  await run("DELETE FROM requirements WHERE project_id=?", [pid]);
  const next = await nextRecordCode(pid, "REQ");
  assert.ok(Number(next.slice(4)) > Math.max(...codes.map((c) => Number(c.slice(4)))));
});
test("requirement snapshot and edit commit together and concurrent versions are distinct", async () => {
  const id = randomUUID();
  await run("INSERT INTO requirements(id,project_id,code,title,version) VALUES(?,?,?,?,?)", [
    id,
    pid,
    "REQ-version",
    "Original",
    1,
  ]);
  await exec(
    `CREATE TRIGGER test_edit_failure BEFORE UPDATE ON requirements WHEN NEW.title='Injected failure' BEGIN SELECT RAISE(ABORT,'Injected failure'); END;`,
  );
  try {
    const failed = await request(`/projects/${pid}/requirements/${id}`, manager.token, "PATCH", {
      title: "Injected failure",
    });
    assert.equal(failed.status, 500);
    assert.equal(
      (await get("SELECT count(*) AS n FROM requirement_versions WHERE requirement_id=?", [id])).n,
      0,
    );
  } finally {
    await exec("DROP TRIGGER test_edit_failure");
  }
  const results = await Promise.all(
    ["Concurrent A", "Concurrent B"].map((title) =>
      request(`/projects/${pid}/requirements/${id}`, manager.token, "PATCH", { title }),
    ),
  );
  assert.ok(results.every((r) => r.status === 200));
  assert.equal((await get("SELECT version FROM requirements WHERE id=?", [id])).version, 3);
  assert.deepEqual(
    (
      await all(
        "SELECT version FROM requirement_versions WHERE requirement_id=? ORDER BY version",
        [id],
      )
    ).map((r) => r.version),
    [1, 2],
  );
});
test("document child guards reject mismatched project and deletion removes child records", async () => {
  const doc = randomUUID(), wrongProject=randomUUID();
  await run('INSERT INTO projects(id,name) VALUES(?,?)',[wrongProject,'Other project']);
  await run("INSERT INTO documents(id,project_id,title) VALUES(?,?,?)", [doc, pid, "Doc"]);
  await assert.rejects(
    run("INSERT INTO document_versions(id,document_id,project_id,version) VALUES(?,?,?,?)", [
      randomUUID(),
      doc,
      wrongProject,
      1,
    ]),
    /same project/,
  );
  await run("INSERT INTO document_versions(id,document_id,project_id,version) VALUES(?,?,?,?)", [
    randomUUID(),
    doc,
    pid,
    1,
  ]);
  await run("DELETE FROM documents WHERE id=?", [doc]);
  assert.equal(
    (await get("SELECT count(*) AS n FROM document_versions WHERE document_id=?", [doc])).n,
    0,
  );
});

test("MFA enrollment, required-role gating, replay protection and backup recovery", async () => {
  const { authenticator } = await import("../backend/src/services/mfa.js");
  const user = await account();
  process.env.MFA_REQUIRED_ROLES = "developer";
  try {
    assert.equal((await request(`/projects/${pid}/records/api`, user.token)).status, 403);
    assert.equal((await request("/auth/me", user.token)).body.mfa_required, true);
    const setup = await request("/auth/mfa/setup", user.token, "POST", { password: user.password });
    assert.equal(setup.status, 200);
    const stored = await get("SELECT secret_ciphertext FROM account_mfa WHERE user_id=?", [
      user.id,
    ]);
    assert.ok(!stored.secret_ciphertext.includes(setup.body.secret));
    const code = authenticator(setup.body.secret).generate();
    const confirmed = await request("/auth/mfa/confirm", user.token, "POST", { code });
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.body.backup_codes.length, 10);
    assert.equal((await request("/auth/me", user.token)).status, 401);
    assert.equal((await login(user)).status, 401);
    assert.equal(
      (
        await request("/auth/login", null, "POST", {
          email: user.email,
          password: user.password,
          role: user.role,
          mfa_code: code,
        })
      ).status,
      401,
    );
    const backup = confirmed.body.backup_codes[0];
    const signed = await request("/auth/login", null, "POST", {
      email: user.email,
      password: user.password,
      role: user.role,
      mfa_code: backup,
    });
    assert.equal(signed.status, 200);
    assert.equal(
      (
        await request("/auth/login", null, "POST", {
          email: user.email,
          password: user.password,
          role: user.role,
          mfa_code: backup,
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await request("/auth/mfa/disable", signed.body.access_token, "POST", {
          password: user.password,
          code: confirmed.body.backup_codes[1],
        })
      ).status,
      403,
    );
    const recovery = await request(`/accounts/${user.id}/recovery`, manager.token, "POST", {});
    assert.equal(
      (
        await request("/auth/recover", null, "POST", {
          token: recovery.body.recovery_token,
          password: "MFA protected new password",
        })
      ).status,
      401,
    );
    assert.equal(
      (
        await request("/auth/recover", null, "POST", {
          token: recovery.body.recovery_token,
          password: "MFA protected new password",
          mfa_code: confirmed.body.backup_codes[1],
        })
      ).status,
      200,
    );
    assert.equal(
      (await get("SELECT enabled FROM account_mfa WHERE user_id=?", [user.id])).enabled,
      1,
    );
  } finally {
    delete process.env.MFA_REQUIRED_ROLES;
  }
});


test('table and column replacement rolls back on a failed column insert',async()=>{
 const id=randomUUID();
 const original={id,table_name:'orders',columns:[{column_name:'id',data_type:'INTEGER',is_pk:true}]};
 assert.equal((await request(`/projects/${pid}/database/tables`,manager.token,'POST',original)).status,200);
 await exec("CREATE TRIGGER test_column_failure BEFORE INSERT ON database_columns WHEN NEW.column_name='fail' BEGIN SELECT RAISE(ABORT,'Injected failure'); END;");
 try{
  const result=await request(`/projects/${pid}/database/tables`,manager.token,'POST',{id,table_name:'changed',columns:[{column_name:'new',data_type:'TEXT'},{column_name:'fail',data_type:'TEXT'}]});
  assert.equal(result.status,500);
  assert.equal((await get('SELECT table_name FROM database_tables WHERE id=?',[id])).table_name,'orders');
  assert.deepEqual((await all('SELECT column_name FROM database_columns WHERE table_id=?',[id])).map(c=>c.column_name),['id']);
 }finally{await exec('DROP TRIGGER test_column_failure');}
});
test('boundary generation requires actual inputs and records no fabricated execution',async()=>{
 assert.equal((await request(`/projects/${pid}/tests/generate-bva`,manager.token,'POST',{})).status,400);
 const result=await request(`/projects/${pid}/tests/generate-bva`,manager.token,'POST',{feature:'Amount input',parameters:[{name:'amount',type:'number',min:1,max:10}]});
 assert.equal(result.status,200);assert.ok(result.body.testCases.length>0);
 assert.ok(result.body.testCases.every(t=>t.last_run===null && t.automated===0 && t.status==='Pending'));
});
