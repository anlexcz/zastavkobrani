import { createServer } from 'node:http';
import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
const gzipAsync=promisify(gzip);
export function acceptsGzip(header){
  const encodings=new Map();
  for(const entry of String(header||'').split(',')){
    const [name,...params]=entry.trim().split(';');
    const q=params.find(p=>p.trim().toLowerCase().startsWith('q='));
    const value=q===undefined?1:Number(q.trim().slice(2));
    encodings.set(name.trim().toLowerCase(),Number.isFinite(value)&&value>=0&&value<=1?value:0);
  }
  return (encodings.get('gzip')??encodings.get('*')??0)>0;
}
export function createApi(checkDatabase, readMap, {auth,allowDraftPreview=false}={}) {
  return createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const send = (status, body) => { res.writeHead(status); res.end(JSON.stringify(body)); };
    if(auth&&await auth.handle(req,res,send))return;
    if (req.url !== '/api/health' && !(readMap && req.url === '/api/map')) return send(404, { error: 'not_found' });
    if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return send(405, { error: 'method_not_allowed' }); }
    if(req.url==='/api/map'){
      try{
        if(auth&&!allowDraftPreview&&!await auth.authorize(req))return send(401,{error:'authentication_required'});
        const timings={},start=performance.now();
        const map=await readMap(timings);
        const serialStart=performance.now();
        let body=Buffer.from(JSON.stringify(map),'utf8');
        timings.serialize=performance.now()-serialStart;
        const compressStart=performance.now();
        res.setHeader('Vary','Accept-Encoding');
        if(acceptsGzip(req.headers['accept-encoding'])){
          const compressed=await gzipAsync(body,{level:4});
          if(compressed.length<body.length){
            body=compressed;
            res.setHeader('Content-Encoding','gzip');
          }
          timings.gzip=performance.now()-compressStart;
        }
        res.setHeader('Content-Length',body.length);
        timings.total=performance.now()-start;
        res.setHeader('Server-Timing',Object.entries(timings)
          .filter(([name,duration])=>/^[a-z]+$/.test(name)&&Number.isFinite(duration))
          .map(([name,duration])=>name+';dur='+duration.toFixed(1)).join(', '));
        res.writeHead(200);return res.end(body);
      }catch(error){console.error('Map query failed:',error.message);return send(503,{error:'map_unavailable'});}
    }
    try { await checkDatabase(); return send(200, { status: 'ok', database: 'ok' }); }
    catch { return send(503, { status: 'unavailable', database: 'unavailable' }); }
  });
}
