import pg from 'pg';
import { readConfig } from './config.mjs';
import { createApi } from './http.mjs';
import { readMap } from './read-map.mjs';
import { createAuthStore } from './auth-store.mjs';
import { createAuthHttp } from './auth-http.mjs';
const config = readConfig();
const pool = new pg.Pool(config.database);
pool.on('error', () => console.error('Idle database connection failed'));
const auth=createAuthHttp(createAuthStore(pool),config.auth);
const server = createApi(() => pool.query('SELECT 1'), timings => readMap(pool,config.draftPreview,timings),{auth,allowDraftPreview:config.draftPreview});
server.listen(config.port, config.host, () => console.log('API listening on ' + config.host + ':' + config.port));
let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  server.close(async () => { await pool.end(); });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
