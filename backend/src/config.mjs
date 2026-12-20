export function readConfig(env = process.env) {
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  if (!env.PGPASSWORD) throw new Error('PGPASSWORD is required');
  return { host: '127.0.0.1', port, database: {
    host: env.PGHOST ?? '127.0.0.1', port: Number(env.PGPORT ?? 5432),
    database: env.PGDATABASE ?? 'zastavkobrani', user: env.PGUSER ?? 'zastavkobrani_app',
    password: env.PGPASSWORD, connectionTimeoutMillis: 3000, query_timeout: 3000, max: 5
  }};
}
