// One-shot HTTP health probe for deployments without containers. No alerts are sent.
// Configure URLs in the environment; output deliberately excludes URLs and bodies.
const checks=[
 ['frontend',process.env.FRONTEND_URL,'/login'],
 ['backend',process.env.BACKEND_URL,'/api/v1/ready'],
 ['ai',process.env.AI_SERVICE_URL,'/ai/health'],
];
let ok=true;
for(const [service,base,path] of checks){
 let status='not_configured';
 if(base){
  try{
   const origin=new URL(base);
   if(!['http:','https:'].includes(origin.protocol)||origin.username||origin.password)throw new Error('Invalid URL');
   const response=await fetch(new URL(path,origin),{signal:AbortSignal.timeout(5000),redirect:'error'});
   status=response.ok?'healthy':`http_${response.status}`;
   await response.body?.cancel();
  }catch{status='unavailable'}
 }
 if(status!=='healthy')ok=false;
 console.log(JSON.stringify({time:new Date().toISOString(),service,status}));
}
process.exitCode=ok?0:1;
