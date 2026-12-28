// Exit nonzero on missing/unhealthy services. Suitable for a supervisor/monitor job.
// Deliberately emits no environment, container logs, credentials or user data.
import {execFileSync} from 'node:child_process';
const services=['aristotle-backend','aristotle-frontend','aristotle-ai-service'];
let healthy=true;
for(const service of services){
 let status='unavailable';
 try{
  const state=JSON.parse(execFileSync('docker',['inspect','--format','{{json .State}}',service],{encoding:'utf8',stdio:['ignore','pipe','pipe']}));
  status=state.Running?(state.Health?.Status||'healthcheck_missing'):'stopped';
 }catch{}
 if(status!=='healthy')healthy=false;
 console.log(JSON.stringify({time:new Date().toISOString(),service,status}));
}
process.exitCode=healthy?0:1;
