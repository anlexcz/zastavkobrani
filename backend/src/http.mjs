import { createServer } from 'node:http';
export function createApi(checkDatabase, readMap) {
  return createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const send = (status, body) => { res.writeHead(status); res.end(JSON.stringify(body)); };
    if (req.url !== '/api/health' && !(readMap && req.url === '/api/map')) return send(404, { error: 'not_found' });
    if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return send(405, { error: 'method_not_allowed' }); }
    if(req.url==='/api/map'){try{return send(200,await readMap());}catch(error){console.error('Map query failed:',error.message);return send(503,{error:'map_unavailable'});}}
    try { await checkDatabase(); return send(200, { status: 'ok', database: 'ok' }); }
    catch { return send(503, { status: 'unavailable', database: 'unavailable' }); }
  });
}
