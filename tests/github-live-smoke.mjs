// Opt-in live acceptance. Creates only disposable local data; never writes to GitHub.
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
const [owner,repository]=process.argv.slice(2);
if(!owner||!repository)throw new Error('Usage: node tests/github-live-smoke.mjs OWNER REPOSITORY');
process.env.DB_PATH=join(mkdtempSync(join(tmpdir(),'github-live-')),'db.sqlite3');
process.env.NODE_ENV='test';
process.env.MFA_REQUIRED_ROLES='';
process.env.INTEGRATION_ENCRYPTION_KEY=randomBytes(32).toString('hex');
const {ensureIndexes,run,get}=await import('../backend/src/config/db.js');
await ensureIndexes();
const {default:app}=await import('../backend/src/app.js');
const id=randomUUID(),project=randomUUID(),token=randomBytes(32).toString('hex');
await run('INSERT INTO accounts(id,email,full_name,role,password_hash,password_salt,created_at) VALUES(?,?,?,?,?,?,?)',[id,'live-test@example.test','Disposable acceptance','project_manager','unused','unused',new Date().toISOString()]);
await run('INSERT INTO sessions VALUES(?,?,?,?)',[createHash('sha256').update(token).digest('hex'),id,new Date(Date.now()+3600000).toISOString(),new Date().toISOString()]);
await run('INSERT INTO projects(id,owner_id,name) VALUES(?,?,?)',[project,id,'Disposable GitHub acceptance']);
const server=app.listen(0,'127.0.0.1');
await new Promise(r=>server.once('listening',r));
const base=`http://127.0.0.1:${server.address().port}/api/v1/projects/${project}/connections/github`;
async function request(path,method='GET',body){
 const response=await fetch(base+path,{method,headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
 const data=await response.json();
 assert.equal(response.status,200,JSON.stringify(data));return data;
}
try{
 await request('','POST',{owner,repository,token:process.env.GITHUB_TEST_TOKEN||''});
 await request('/sync','POST');
 const first=await request('/records');
 assert(first.records.some(r=>r.kind==='repository'&&r.title.toLowerCase()===`${owner}/${repository}`.toLowerCase()));
 const saved=await get('SELECT snapshot_json FROM app_connections WHERE project_id=? AND provider=?',[project,'github']);
 assert.deepEqual(JSON.parse(saved.snapshot_json),first.records);
 await request('/sync','POST');
 const second=await request('/records');
 assert.equal(new Set(second.records.map(r=>r.kind+':'+r.id)).size,second.records.length);
 console.log(JSON.stringify({ok:true,repository:`${owner}/${repository}`,records:second.records.length,pull_requests:second.records.filter(r=>r.kind==='pull_request').length,checks:['verify','live sync','SQLite snapshot','repeat sync without duplicate records']},null,2));
}finally{await new Promise(r=>server.close(r));}
