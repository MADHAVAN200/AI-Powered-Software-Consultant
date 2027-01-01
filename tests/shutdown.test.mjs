import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {installShutdown} from '../backend/src/shutdown.js';
test('shutdown drains requests before storage and handles duplicate signals',async()=>{
 const order=[],signals=new EventEmitter();let drained;
 const stop=installShutdown({close:cb=>{order.push('drain');drained=cb}},async()=>{order.push('storage')},{signals,exit:code=>order.push(code)});
 const done=stop();await stop();assert.deepEqual(order,['drain']);drained();await done;assert.deepEqual(order,['drain','storage',0]);
});
test('shutdown deadline forces stalled requests closed',async()=>{
 const order=[];
 installShutdown({close:()=>{},closeAllConnections:()=>order.push('forced')},async()=>order.push('storage'),{signals:new EventEmitter(),exit:code=>order.push(code),timeoutMs:10})();
 await new Promise(r=>setTimeout(r,30));assert.deepEqual(order,['forced',1]);
});
