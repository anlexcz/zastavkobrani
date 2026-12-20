import { createServer } from 'node:http';
export function createApi(checkDatabase) {
  return createServer(async (req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const send = (status, body) => { res.writeHead(status); res.end(JSON.stringify(body)); };
    if (req.url !== '/api/health') return send(404, { error: 'not_found' });
    if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return send(405, { error: 'method_not_allowed' }); }
    try { await checkDatabase(); return send(200, { status: 'ok', database: 'ok' }); }
    catch { return send(503, { status: 'unavailable', database: 'unavailable' }); }
  });
}
