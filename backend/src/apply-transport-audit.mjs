// Usage: node src/apply-transport-audit.mjs <audit.json> [--apply]
// Defaults to preview; only adds GTFS-evidenced categories to the audited draft.
import pg from 'pg';
import {readFile} from 'node:fs/promises';
import {readConfig} from './config.mjs';
import {planTransportRepair} from './transport-repair.mjs';
const path=process.argv[2],flag=process.argv[3];
if(!path||(flag&&flag!=='--apply')||process.argv.length>4)throw Error('Usage: apply-transport-audit.mjs <audit.json> [--apply]');
const report=JSON.parse((await readFile(path,'utf8')).replace(/^\uFEFF/,''));
const client=new pg.Client({...readConfig().database,query_timeout:0});
await client.connect();
try{
 await client.query('BEGIN');
 await client.query('SELECT pg_advisory_xact_lock(726184303)');
 const {rows:[v]}=await client.query(
  'SELECT v.id AS version,v.state,i.content_sha256 AS "sourceHash" FROM map_versions v JOIN source_imports i ON i.id=v.source_import_id WHERE v.id=$1 FOR UPDATE OF v',
  [report.map_version]);
 if(!v||v.state!=='draft')throw Error('Only an existing draft may be corrected');
 const {rows}=await client.query(
  'SELECT t.id,t.display_name AS name FROM territories t JOIN territory_geo_assignments x ON x.territory_id=t.id WHERE x.map_version_id=$1 ORDER BY t.id',[v.version]);
 const {rows:categories}=await client.query(
  'SELECT territory_id,category_code,classification_origin,overridden_by FROM territory_transport_categories WHERE valid_from_map_version_id=$1 AND valid_to_map_version_id IS NULL ORDER BY territory_id,category_code',[v.version]);
 const territories=rows.map(t=>({...t,cats:[]}));
 const byId=new Map(territories.map(t=>[t.id,t]));
 for(const c of categories)byId.get(c.territory_id)?.cats.push(c.category_code);
 const plan=planTransportRepair(report,{...v,territories},categories);
 const refs=JSON.stringify({pid_sha256:report.pid_sha256,gtfs_sha256:report.gtfs_sha256,feed:report.feed});
 let inserted=0;
 if(flag==='--apply'){
  for(const a of plan.additions){
   const result=await client.query(`INSERT INTO territory_transport_categories
    (territory_id,category_code,valid_from_map_version_id,classification_origin,supporting_source_refs,reason)
    VALUES($1,$2,$3,'gtfs_verified',$4,'Regular GTFS route at PID platform; audited draft correction')`,
    [a.id,a.category,v.version,refs]);
   inserted+=result.rowCount;
  }
  await client.query('COMMIT');
 }else await client.query('ROLLBACK');
 console.log(JSON.stringify({version:v.version,mode:flag?'apply':'preview',planned:plan.additions.length,inserted,review:plan.review.length,
  additionsByCategory:Object.fromEntries([...new Set(plan.additions.map(a=>a.category))].map(c=>[c,plan.additions.filter(a=>a.category===c).length])),
  reviewDetails:plan.review},null,2));
}catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
finally{await client.end();}
