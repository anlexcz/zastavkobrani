import pg from 'pg';
import { readConfig } from './config.mjs';
import { createApi } from './http.mjs';
const config = readConfig();
const pool = new pg.Pool(config.database);
pool.on('error', () => console.error('Idle database connection failed'));
const server = createApi(() => pool.query('SELECT 1'));
server.listen(config.port, config.host, () => console.log('API listening on ' + config.host + ':' + config.port));
let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  server.close(async () => { await pool.end(); });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
