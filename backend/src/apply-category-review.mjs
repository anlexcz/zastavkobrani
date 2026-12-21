import pg from 'pg';
import {readFile} from 'node:fs/promises';
import {readConfig} from './config.mjs';
import {planCategoryReview} from './category-review.mjs';
import {mergeInitialDraft} from './draft-merge.mjs';
const path=process.argv[2],flag=process.argv[3];
if(!path||(flag&&flag!=='--apply')||process.argv.length>4)throw Error('Usage: apply-category-review.mjs <review.json> [--apply]');
const review=JSON.parse((await readFile(path,'utf8')).replace(/^\uFEFF/,''));
const client=new pg.Client({...readConfig().database,query_timeout:0});
await client.connect();
try{
 await client.query('BEGIN');
 await client.query('SELECT pg_advisory_xact_lock(726184303)');
 const {rows:[v]}=await client.query('SELECT v.id AS version,v.state,i.content_sha256 AS "sourceHash" FROM map_versions v JOIN source_imports i ON i.id=v.source_import_id WHERE v.id=$1 FOR UPDATE OF v',[review.map_version]);
 if(!v||v.state!=='draft')throw Error('Only an existing draft may be corrected');
 const {rows:territories}=await client.query('SELECT t.id,t.display_name AS name, array_agg(s.provider_stop_id ORDER BY s.provider_stop_id) AS "pointIds" FROM territories t JOIN territory_geo_assignments x ON x.territory_id=t.id JOIN capture_points p ON p.territory_id=t.id JOIN capture_point_versions pv ON pv.capture_point_id=p.id AND pv.map_version_id=x.map_version_id LEFT JOIN source_stops s ON s.id=p.source_stop_id WHERE x.map_version_id=$1 AND t.id=ANY($2::uuid[]) GROUP BY t.id,t.display_name',[v.version,review.decisions.map(a=>a.id)]);
 const {rows}=await client.query('SELECT territory_id,category_code,classification_origin,supporting_source_refs FROM territory_transport_categories WHERE valid_to_map_version_id IS NULL AND territory_id=ANY($1::uuid[])',[review.decisions.map(a=>a.id)]);
 const plan=planCategoryReview(review,{...v,territories},rows);
 const merges=[];
 for(const decision of review.merges||[])merges.push(await mergeInitialDraft(client,v.version,decision,flag==='--apply'));
 if(flag==='--apply'){
  for(const a of plan.additions){
   const refs={review_id:review.review_id,pid_sha256:review.pid_sha256,evidence:a.evidence,point_ids:a.pointIds};
   await client.query('INSERT INTO territory_transport_categories(territory_id,category_code,valid_from_map_version_id,classification_origin,supporting_source_refs,reason) VALUES($1,$2,$3,$4,$5,$6)',[a.id,a.category,v.version,a.origin,JSON.stringify(refs),a.reason]);
   await client.query("INSERT INTO admin_audit(action_type,target_type,target_id,reason,before_json,after_json) VALUES('draft_category_review','territory',$1,$2,$3,$4)",[a.id,a.reason,JSON.stringify({categories:[]}),JSON.stringify({category:a.category,origin:a.origin,...refs})]);
  }
  await client.query('COMMIT');
 }else await client.query('ROLLBACK');
 console.log(JSON.stringify({version:v.version,mode:flag?'apply':'preview',planned:plan.additions.length,inserted:flag?plan.additions.length:0,alreadyApplied:plan.alreadyApplied,additions:plan.additions,merges},null,2));
}catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
finally{await client.end();}
