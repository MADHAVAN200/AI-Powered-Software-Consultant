import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
const exec=promisify(execFile);
test('HTTP monitoring reports failures without leaking configured URLs or response bodies',async()=>{
 let failing=false;
 const server=createServer((_req,res)=>{res.writeHead(failing?503:200);res.end('private-response-body')});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{
  const url=`http://127.0.0.1:${server.address().port}`;
  const env={...process.env,FRONTEND_URL:url,BACKEND_URL:url,AI_SERVICE_URL:url};
  const result=await exec(process.execPath,['scripts/check-services.mjs'],{env});
  assert.equal(result.stdout.trim().split('\n').length,3);assert(!result.stdout.includes(url));assert(!result.stdout.includes('private-response-body'));
  failing=true;
  await assert.rejects(exec(process.execPath,['scripts/check-services.mjs'],{env}),error=>error.code===1&&error.stdout.includes('http_503')&&!error.stdout.includes('private-response-body'));
 }finally{await new Promise(r=>server.close(r))}
});
