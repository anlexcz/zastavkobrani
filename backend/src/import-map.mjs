import pg from 'pg';
import {readFile} from 'node:fs/promises';
import {readConfig} from './config.mjs';
const m=JSON.parse(await readFile(process.argv[2],'utf8'));
const c=new pg.Client({...readConfig().database,query_timeout:0});await c.connect();
const q=(s,a=[])=>c.query(s,a), one=async(s,a)=> (await q(s,a)).rows[0];
try{
 await q('BEGIN');await q('SELECT pg_advisory_xact_lock(726184303)');
 const source=await one("SELECT id FROM source_imports WHERE source_kind='pid_stops' AND content_sha256=$1 AND validation_status='valid'",[m.pidHash]);
 if(!source)throw Error('PID snapshot not imported');
 if((await one('SELECT count(*)::int AS n FROM map_versions')).n)throw Error('Initial map only: existing version must not be overwritten');
 const v=(await one("INSERT INTO map_versions(state,source_import_id) VALUES('draft',$1) RETURNING id",[source.id])).id;
 const areas=new Map();
 for(const a of m.areas){
 const id=(await one("INSERT INTO geo_areas(stable_code,name,status) VALUES($1,$2,'draft') RETURNING id",[a.code,a.name])).id;
 areas.set(a.name,id);
 await q("INSERT INTO geo_area_versions(area_id,map_version_id,source_dataset,source_id,source_revision,source_geometry,game_geometry) VALUES($1,$2,'RUIAN',$3,$4,$5,$6)",[id,v,a.code,m.geoHash,JSON.stringify({type:'FeatureCollection',features:a.source}),JSON.stringify(a.geometry)]);
 }
 for(const t of m.territories){
 const groups=await q("SELECT DISTINCT ss.source_group_id FROM source_stops_snapshot ss JOIN source_stops s ON s.id=ss.source_stop_id WHERE ss.import_id=$1 AND s.provider_stop_id=ANY($2::text[])",[source.id,t.stops]);
 if(groups.rowCount!==1)throw Error('Ambiguous source group: '+t.name);
 const gid=groups.rows[0].source_group_id;
 const id=(await one("INSERT INTO territories(display_name,status,map_lat,map_lon) VALUES($1,'draft',$2,$3) RETURNING id",[t.name,t.lat,t.lon])).id;
 await q("INSERT INTO territory_group_memberships(territory_id,source_group_id,valid_from_map_version_id,origin) VALUES($1,$2,$3,'initial_import')",[id,gid,v]);
 await q("INSERT INTO territory_geo_assignments(territory_id,map_version_id,area_id,assignment_method) VALUES($1,$2,$3,$4)",[id,v,areas.get(t.area),t.method]);
 await q("INSERT INTO current_ownership(territory_id) VALUES($1)",[id]);
 const stops=await q('SELECT source_stop_id,lat,lon FROM source_stops_snapshot WHERE import_id=$1 AND source_group_id=$2',[source.id,gid]);
 for(const s of stops.rows){
 const p=(await one("INSERT INTO capture_points(territory_id,source_stop_id,origin) VALUES($1,$2,'pid') RETURNING id",[id,s.source_stop_id])).id;
 await q("INSERT INTO capture_point_versions(capture_point_id,map_version_id,lat,lon,radius_m,enabled,reason) VALUES($1,$2,$3,$4,30,false,'Pending GPS review')",[p,v,s.lat,s.lon]);
 }
 }
 await q('COMMIT');console.log(JSON.stringify({draftMap:v,areas:m.areas.length,territories:m.territories.length,unresolved:m.review.length}));
}catch(e){await q('ROLLBACK');throw e;}finally{await c.end();}
