import { createServer } from 'node:http';
export function createApi(checkDatabase, readMap) {
  return createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const send = (status, body) => { res.writeHead(status); res.end(JSON.stringify(body)); };
    if (req.url !== '/api/health' && !(readMap && req.url === '/api/map')) return send(404, { error: 'not_found' });
    if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return send(405, { error: 'method_not_allowed' }); }
    if(req.url==='/api/map'){
      try{
        const timings={},start=performance.now();
        const map=await readMap(timings);
        const serialStart=performance.now();
        const body=JSON.stringify(map);
        timings.serialize=performance.now()-serialStart;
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
