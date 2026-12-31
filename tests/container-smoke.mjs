// Acceptance containers only. No organisational DB is mounted by this test stack.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
const names=['aristotle-backend','aristotle-frontend','aristotle-ai-service'];
const docker=(args)=>execFileSync('docker',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
for(const name of names){
 const project=docker(['inspect','--format','{{index .Config.Labels "com.docker.compose.project"}}',name]);
 assert(['acceptance','aristotle-acceptance'].includes(project),'Refusing to mutate a non-acceptance container');
 assert.notEqual(docker(['exec',name,'id','-u']),'0',name+' must run non-root');
}
const marker=randomUUID();
const sqlite=(name,code)=>docker(['exec',name,'node','--input-type=module','-e',`import sqlite3 from 'sqlite3'; const db=new sqlite3.Database('/app/data/db.sqlite3'); ${code}`]);
sqlite(names[0],`db.exec('CREATE TABLE IF NOT EXISTS acceptance_probe(value TEXT)',e=>{if(e)throw e;db.run('INSERT INTO acceptance_probe VALUES(?)',[${JSON.stringify(marker)}],e=>{if(e)throw e;db.close()})});`);
const check=()=>assert.equal(sqlite(names[1],`db.get('SELECT value FROM acceptance_probe WHERE value=?',[${JSON.stringify(marker)}],(e,row)=>{if(e)throw e;console.log(row?.value);db.close()});`),marker);
check();
assert.equal((await fetch('http://127.0.0.1:8080/login')).status,200);
docker(['stop','--time','35',names[1],names[0]]);
assert.equal(docker(['inspect','--format','{{.State.ExitCode}}',names[0]]),'0','Backend did not drain successfully');
docker(['start',names[0],names[1]]);
let ready=false;
for(let i=0;i<60;i++){
 if(names.every(name=>docker(['inspect','--format','{{.State.Health.Status}}',name])==='healthy')){ready=true;break}
 await new Promise(r=>setTimeout(r,2000));
}
assert(ready,'Services did not recover health after restart');
check();
sqlite(names[0],`db.run('DELETE FROM acceptance_probe WHERE value=?',[${JSON.stringify(marker)}],e=>{if(e)throw e;db.close()});`);
console.log('Container acceptance passed: non-root services, shared SQLite, frontend HTTP, graceful backend stop, restart health and persisted records.');
