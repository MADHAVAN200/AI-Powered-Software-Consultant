import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {requestContext,logRequestError} from '../backend/src/middleware/requestContext.js';
test('request logs exclude URLs, credentials and untrusted request IDs',()=>{
 const messages=[],oldLog=console.log,oldError=console.error;
 console.log=console.error=line=>messages.push(JSON.parse(line));
 try{
  const req={method:'GET',url:'/private?token=secret',headers:{authorization:'secret','x-request-id':'spoofed'},body:{password:'secret'},route:{path:'/:id'}};
  const res=new EventEmitter();res.statusCode=500;res.setHeader=(key,value)=>{assert.equal(key,'X-Request-ID');assert.match(value,/^[a-f0-9-]{36}$/)};
  requestContext(req,res,()=>{});logRequestError(req,500);res.emit('finish');
  assert.equal(messages.length,2);assert.equal(messages[0].request_id,messages[1].request_id);
  assert(!JSON.stringify(messages).includes('secret'));assert(!JSON.stringify(messages).includes('spoofed'));
 }finally{console.log=oldLog;console.error=oldError}
});
