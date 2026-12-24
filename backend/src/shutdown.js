// Stop accepting new requests, allow active work to finish, then close storage.
export function installShutdown(server, closeStorage, {signals=process, exit=code=>process.exit(code), timeoutMs=25000}={}) {
 let stopping=false;
 const stop=async()=>{
  if(stopping)return;
  stopping=true;
  const deadline=setTimeout(()=>{server.closeAllConnections?.();exit(1)},timeoutMs);
  deadline.unref?.();
  try {
   await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
   await closeStorage();
   clearTimeout(deadline);
   exit(0);
  } catch {
   clearTimeout(deadline);
   console.error(JSON.stringify({event:'shutdown_failed'}));
   exit(1);
  }
 };
 signals.on('SIGTERM',stop);
 signals.on('SIGINT',stop);
 return stop;
}
