import pg from 'pg';
import { readFile,mkdir,writeFile } from 'node:fs/promises';
import { resolve,join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { readConfig } from './config.mjs';
import { parsePid,hash,matchGroups } from './pid-parse.mjs';
const file=process.argv[2];
if(!file) throw Error('Usage: node src/import-pid.mjs <stops.json>');
const raw=await readFile(file), checksum=hash(raw), {data,stats}=parsePid(raw.toString('utf8'));
const archive=resolve(process.env.PID_ARCHIVE_DIR||'../private-data/pid');
await mkdir(archive,{recursive:true});
const objectPath=join(archive,checksum+'.json');
await writeFile(objectPath,raw,{flag:'wx'}).catch(e=>{if(e.code!=='EEXIST')throw e;});
if(hash(await readFile(objectPath))!==checksum)throw Error('Archive checksum mismatch');
const client=new pg.Client({...readConfig().database,query_timeout:0});
await client.connect();
const q=(sql,args=[])=>client.query(sql,args);
const json=v=>JSON.stringify(v??null);
try{
 await q('BEGIN');
 await q('SELECT pg_advisory_xact_lock(726184302)');
 const duplicate=await q("SELECT id FROM source_imports WHERE source_kind='pid_stops' AND content_sha256=$1",[checksum]);
 if(duplicate.rowCount){await q('ROLLBACK');console.log('Already imported',duplicate.rows[0].id); }
 else {
 const latest=(await q("SELECT id,generated_at FROM source_imports WHERE source_kind='pid_stops' AND validation_status='valid' ORDER BY generated_at DESC LIMIT 1")).rows[0];
 const generated=(await q("SELECT $1::timestamp AT TIME ZONE 'Europe/Prague' AS value",[data.generatedAt])).rows[0].value;
 if(latest&&generated<=latest.generated_at)throw Error('Snapshot is not newer than latest import');
 const previous=latest?(await q('SELECT s.provider_stop_id,s.id,ss.source_group_id,ss.raw_stop_json FROM source_stops_snapshot ss JOIN source_stops s ON s.id=ss.source_stop_id WHERE ss.import_id=$1',[latest.id])).rows:[];
 const old=new Map(previous.map(s=>[s.provider_stop_id,s]));
 const matches=matchGroups(data.stopGroups,previous);
 const imp=randomUUID();
 await q("INSERT INTO source_imports(id,source_kind,generated_at,data_format_version,content_sha256,object_path,validation_status,stats_jsonb,parser_version) VALUES($1,'pid_stops',$2,$3,$4,$5,'valid',$6,'1')",[imp,generated,String(data.dataFormatVersion),checksum,objectPath,json(stats)]);
 const candidate=(type,evidence)=>q("INSERT INTO import_change_candidates(import_id,change_type,status,evidence_json) VALUES($1,$2,'pending',$3)",[imp,type,json(evidence)]);
 await q("UPDATE source_groups SET active_in_latest_snapshot=false WHERE provider='pid'");
 const seen=new Set();let added=0,changed=0,removed=0,reviews=0;
 for(let i=0;i<data.stopGroups.length;i++){
 const g=data.stopGroups[i],m=matches[i],gid=m.id||randomUUID();
 await q("INSERT INTO source_groups(id,provider,stable_source_key,first_seen_import_id,last_seen_import_id,identity_confidence) VALUES($1,'pid',$2,$3,$3,$4) ON CONFLICT(id) DO UPDATE SET last_seen_import_id=$3,active_in_latest_snapshot=true",[gid,gid,imp,m.review?'needs_review':'platform_continuity']);
 if(m.review){reviews++;await candidate('group_identity',{group:gid,previous:m.candidates,name:g.name});}
 await q('INSERT INTO source_groups_snapshot(import_id,source_group_id,raw_group_json,name,district_code,is_train,node_key,municipality,avg_lat,avg_lon,main_traffic_type,labels_json,group_fingerprint) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',[imp,gid,json(g),g.name,g.districtCode,g.isTrain??false,String(g.node),g.municipality,g.avgLat,g.avgLon,g.mainTrafficType,json({uniqueName:g.uniqueName,fullName:g.fullName}),hash(json(g))]);
 for(const s of g.stops){
 seen.add(s.id);
 const sid=(await q("INSERT INTO source_stops(provider,provider_stop_id,stable_source_key,first_seen_import_id,last_seen_import_id) VALUES('pid',$1,$1,$2,$2) ON CONFLICT(provider,stable_source_key) DO UPDATE SET last_seen_import_id=$2 RETURNING id",[s.id,imp])).rows[0].id;
 await q('INSERT INTO source_stops_snapshot(import_id,source_stop_id,source_group_id,lat,lon,platform,zone,gtfs_ids_json,flags_json,raw_stop_json,source_fingerprint) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',[imp,sid,gid,s.lat,s.lon,s.platform??null,s.zone??null,json(s.gtfsIds),json({wheelchairAccess:s.wheelchairAccess}),json(s),hash(json(s))]);
 const before=old.get(s.id);
 if(latest&&!before){added++;await candidate('stop_added',{id:s.id,sourceStopId:sid,lat:s.lat,lon:s.lon});}
 else if(before&&hash(json(before.raw_stop_json))!==hash(json(s))){changed++;await candidate('stop_changed',{id:s.id,before:before.raw_stop_json,after:s});}
 if(s.lines.length)await q('INSERT INTO source_lines_snapshot(import_id,source_stop_id,line_source_id,name,type,is_night,direction,exit_only,raw_line_json) SELECT $1,$2,x.id,x.name,x.type,x."isNight",x.direction,x."exitOnly",x.raw FROM jsonb_to_recordset($3::jsonb) AS x(id text,name text,type text,"isNight" boolean,direction text,"exitOnly" boolean,raw jsonb)',[imp,sid,json(s.lines.map(l=>({...l,raw:l})))]);
 }
 }
 for(const s of previous)if(!seen.has(s.provider_stop_id)){removed++;await candidate('stop_removed',{id:s.provider_stop_id,sourceStopId:s.id,before:s.raw_stop_json});}
 const result={...stats,added,changed,removed,reviews};
 await q('UPDATE source_imports SET stats_jsonb=$2 WHERE id=$1',[imp,json(result)]);
 await q('COMMIT');console.log(JSON.stringify({importId:imp,...result},null,2));
 }
}catch(e){await q('ROLLBACK');throw e;}finally{await client.end();}
