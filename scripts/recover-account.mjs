// Restricted host-administrator recovery. Verify identity out of band first.
import {randomBytes} from 'node:crypto';
import {ensureIndexes,get,run,transaction} from '../backend/src/config/db.js';
import {digest,audit,revokeSessions} from '../backend/src/services/identity.js';
const [email,option]=process.argv.slice(2);
if(!email|| (option && option!=='--reset-mfa')) {
 console.error('Usage: node scripts/recover-account.mjs EMAIL [--reset-mfa]');process.exit(1);
}
await ensureIndexes();
const token=randomBytes(32).toString('hex');
await transaction(async()=>{
 const user=await get('SELECT id,disabled FROM accounts WHERE email=?',[email]);
 if(!user||user.disabled)throw new Error('Active account not found. Disabled accounts cannot be recovered.');
 await run('DELETE FROM account_recovery WHERE user_id=?',[user.id]);
 await run('INSERT INTO account_recovery VALUES(?,?,?,?)',[digest(token),user.id,new Date(Date.now()+30*60000).toISOString(),new Date().toISOString()]);
 if(option==='--reset-mfa') {
  await run('DELETE FROM account_mfa WHERE user_id=?',[user.id]);
  await run('DELETE FROM mfa_backup_codes WHERE user_id=?',[user.id]);
  await audit('host-administrator','mfa.emergency_reset',user.id);
 }
 await revokeSessions('host-administrator',user.id,'host recovery');
 await audit('host-administrator','recovery.issued',user.id);
});
console.log('One-use recovery token (expires in 30 minutes). Deliver privately to the verified account owner:');
console.log(token);
process.exit(0);
