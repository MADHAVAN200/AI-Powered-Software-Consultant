import { randomUUID } from 'node:crypto';
// Log route templates only: never URLs, queries, headers, bodies, or error messages.
export function requestContext(req, res, next) {
  req.requestId = randomUUID();
  res.setHeader('X-Request-ID', req.requestId);
  const start = performance.now();
  res.once('finish', () => {
    console.log(JSON.stringify({event:'http_request',request_id:req.requestId,method:req.method,route:req.route?.path || 'unmatched',status:res.statusCode,duration_ms:Math.round(performance.now()-start)}));
  });
  next();
}
export function logRequestError(req, status) {
  console.error(JSON.stringify({event:'http_error',request_id:req.requestId,method:req.method,route:req.route?.path || 'unmatched',status}));
}
