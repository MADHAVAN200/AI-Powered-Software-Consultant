// Read-only review of legacy data. Does not migrate, rename or delete records.
import sqlite3 from 'sqlite3';
import {env} from '../backend/src/config/env.js';
const db=await new Promise((resolve,reject)=>{const connection=new sqlite3.Database(env.DB_PATH,sqlite3.OPEN_READONLY,error=>error?reject(error):resolve(connection));});
const all=(sql,params=[])=>new Promise((resolve,reject)=>db.all(sql,params,(error,rows)=>error?reject(error):resolve(rows)));
try{
 const findings=[];
 const integrity=await all('PRAGMA integrity_check');
 for(const row of integrity)if(row.integrity_check!=='ok')findings.push({kind:'sqlite_integrity',detail:row.integrity_check});
 for(const row of await all('PRAGMA foreign_key_check'))findings.push({kind:'foreign_key',table:row.table,rowid:row.rowid});
 for(const {name:table} of await all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")){
  if(!/^[a-z_]+$/.test(table))continue;
  const fields=new Set((await all(`PRAGMA table_info(${table})`)).map(c=>c.name));
  if(fields.has('project_id')){
   const [{count}]=await all(`SELECT count(*) AS count FROM ${table} r WHERE project_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM projects WHERE id=r.project_id)`);
   if(count)findings.push({kind:'orphan_project',table,count});
  }
  if(fields.has('code')&&fields.has('project_id')){
   const [{count}]=await all(`SELECT count(*) AS count FROM (SELECT project_id,code FROM ${table} WHERE code IS NOT NULL AND code!='' GROUP BY project_id,code HAVING count(*)>1)`);
   if(count)findings.push({kind:'duplicate_code_groups',table,count});
  }
  for(const [column,parent] of [['document_id','documents'],['requirement_id','requirements'],['story_id','user_stories'],['table_id','database_tables']]){
   if(!fields.has(column))continue;
   if(!(await all("SELECT name FROM sqlite_master WHERE type='table' AND name=?",[parent])).length)continue;
   const [{count}]=await all(`SELECT count(*) AS count FROM ${table} r WHERE ${column} IS NOT NULL AND NOT EXISTS(SELECT 1 FROM ${parent} p WHERE p.id=r.${column}${fields.has('project_id')?' AND p.project_id IS r.project_id':''})`);
   if(count)findings.push({kind:'orphan_or_mismatched_parent',table,column,count});
  }
 }
 console.log(JSON.stringify({ok:findings.length===0,findings},null,2));
 process.exitCode=findings.length?1:0;
}finally{await new Promise((resolve,reject)=>db.close(error=>error?reject(error):resolve()));}
