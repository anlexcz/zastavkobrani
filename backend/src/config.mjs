export function readConfig(env = process.env) {
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  if (!env.PGPASSWORD) throw new Error('PGPASSWORD is required');
  const draftPreview=env.MAP_DRAFT_PREVIEW==='1';
  const origin=env.AUTH_ORIGIN??(draftPreview?'http://zastavkobrani.local':'https://zastavkobrani.cz');
  if(draftPreview&&origin!=='http://zastavkobrani.local')throw new Error('Draft preview is local only');
  const parsed=new URL(origin);
  if(parsed.origin!==origin||!(parsed.protocol==='https:'||(draftPreview&&origin==='http://zastavkobrani.local')))throw new Error('Invalid AUTH_ORIGIN');
  return { draftPreview,auth:{origin,secureCookie:parsed.protocol==='https:',registrationEnabled:draftPreview},host: '127.0.0.1', port, database: {
    host: env.PGHOST ?? '127.0.0.1', port: Number(env.PGPORT ?? 5432),
    database: env.PGDATABASE ?? 'zastavkobrani', user: env.PGUSER ?? 'zastavkobrani_app',
    password: env.PGPASSWORD, connectionTimeoutMillis: 3000, query_timeout: 3000, max: 5
  }};
}
