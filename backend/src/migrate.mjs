import pg from 'pg';
import { readConfig } from './config.mjs';
import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
const dir = new URL('../migrations/', import.meta.url);
const client = new pg.Client({...readConfig().database, query_timeout: 0});
await client.connect();
try {
 await client.query('SELECT pg_advisory_lock(726184301)');
 await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
 const names = (await readdir(dir)).filter(n => /^\d{3}_[a-z_]+\.sql$/.test(n)).sort();
 const applied = new Map((await client.query('SELECT name, checksum FROM schema_migrations')).rows.map(r=>[r.name,r.checksum]));
 const migrations = [];
 for (const name of names) {
  const sql = await readFile(new URL(name,dir),'utf8');
  const checksum = createHash('sha256').update(sql.replace(/\r\n/g,'\n')).digest('hex');
  if (applied.has(name) && applied.get(name)!==checksum) throw new Error('Changed migration: '+name);
  migrations.push({name,sql,checksum});
 }
 for (const name of applied.keys()) if (!names.includes(name)) throw new Error('Missing migration: '+name);
 for (const {name,sql,checksum} of migrations) {
  if(applied.has(name)) continue;
  await client.query('BEGIN');
  try {
   await client.query(sql);
   await client.query('INSERT INTO schema_migrations(name,checksum) VALUES($1,$2)',[name,checksum]);
   await client.query('COMMIT');
   console.log('Applied '+name);
  } catch(e) { await client.query('ROLLBACK'); throw e; }
 }
 console.log('Schema migrations: '+names.length);
} finally { await client.end(); }
