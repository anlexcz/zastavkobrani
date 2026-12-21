// One consistent map snapshot, no per-territory correlated JSON aggregates.
export const mapQueries = {
 version: "SELECT v.id AS version,v.state,v.source_import_id,i.content_sha256 AS source_hash FROM map_versions v LEFT JOIN source_imports i ON i.id=v.source_import_id WHERE v.state='active' OR (v.state='draft' AND $1::boolean) ORDER BY (v.state='active') DESC,v.created_at DESC,v.id LIMIT 1",
 areas: "SELECT a.id,a.name,g.game_geometry AS geometry FROM geo_area_versions g JOIN geo_areas a ON a.id=g.area_id WHERE g.map_version_id=$1 ORDER BY a.name,a.id",
 territories: `SELECT t.id,t.display_name AS name,t.map_lat AS lat,t.map_lon AS lon,x.area_id AS "areaId",o.owner_user_id AS "ownerId", coalesce(a.aliases, ARRAY[]::uuid[]) AS "mergedFrom"
 FROM territory_geo_assignments x JOIN territories t ON t.id=x.territory_id
 LEFT JOIN current_ownership o ON o.territory_id=t.id LEFT JOIN (SELECT canonical_territory_id,array_agg(id ORDER BY id) AS aliases FROM territories WHERE status='retired' AND canonical_territory_id IS NOT NULL GROUP BY canonical_territory_id) a ON a.canonical_territory_id=t.id WHERE x.map_version_id=$1 ORDER BY t.id`,
 points: `WITH metro AS (
 SELECT DISTINCT source_stop_id FROM source_lines_snapshot WHERE import_id=$2 AND lower(type)='metro'
 )
 SELECT p.territory_id AS "territoryId",p.id,pv.lat,pv.lon,s.provider_stop_id AS "sourceStopId",ss.platform,
 false AS "captureEnabled", (m.source_stop_id IS NOT NULL OR coalesce(ss.raw_stop_json->>'isMetro','false')='true') AS "isMetro"
 FROM capture_point_versions pv JOIN capture_points p ON p.id=pv.capture_point_id
 JOIN territory_geo_assignments x ON x.territory_id=p.territory_id AND x.map_version_id=pv.map_version_id
 LEFT JOIN source_stops s ON s.id=p.source_stop_id
 LEFT JOIN source_stops_snapshot ss ON ss.source_stop_id=p.source_stop_id AND ss.import_id=$2
 LEFT JOIN metro m ON m.source_stop_id=p.source_stop_id
 WHERE pv.map_version_id=$1 ORDER BY p.id`,
 categories: `SELECT c.territory_id AS "territoryId",c.category_code AS code
 FROM territory_transport_categories c JOIN territory_geo_assignments x
 ON x.territory_id=c.territory_id AND x.map_version_id=$1
 WHERE c.valid_from_map_version_id=$1 ORDER BY c.category_code`
};
export function assembleMap(version,areas,territories,points,categories) {
 const ids=new Map(territories.map(t=>[t.id,{...t,points:[],cats:[]}]));
 const areaIds=new Set(areas.map(a=>a.id));
 if(ids.size!==territories.length||areaIds.size!==areas.length)throw Error('Duplicate map identity');
 for(const {territoryId,...point} of points){
  const territory=ids.get(territoryId);
  if(!territory)throw Error('Orphan point');
  territory.points.push(point);
 }
 for(const {territoryId,code} of categories){
  const territory=ids.get(territoryId);
  if(!territory)throw Error('Orphan category');
  territory.cats.push(code);
 }
 for(const t of ids.values()){
  if(!areaIds.has(t.areaId)||!Number.isFinite(t.lat)||!Number.isFinite(t.lon)||!t.points.length)throw Error('Invalid territory: '+t.id);
 }
 return {version:version.version,state:version.state,sourceHash:version.source_hash,areas,territories:[...ids.values()]};
}
export async function readMap(pool,preview,timings={}) {
 const poolStart=performance.now();
 const client=await pool.connect();
 timings.pool=performance.now()-poolStart;
 try {
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  await client.query("SET LOCAL statement_timeout = '10s'");
  const versionStart=performance.now();
  const {rows:[v]}=await client.query(mapQueries.version,[preview]);
  timings.version=performance.now()-versionStart;
  if(!v)throw Error('No map');
  const results=[];
  for(const key of ['areas','territories','points','categories']){
   const start=performance.now();
   const {rows}=await client.query({text:mapQueries[key],values:key==='points'?[v.version,v.source_import_id]:[v.version],query_timeout:12000});
   timings[key]=performance.now()-start;
   results.push(rows);
   if(process.env.MAP_QUERY_DEBUG==='1')console.log('Map query',key,rows.length,Math.round(performance.now()-start)+'ms');
  }
  const assembleStart=performance.now();
  const map=assembleMap(v,...results);
  timings.assemble=performance.now()-assembleStart;
  await client.query('COMMIT');
  return map;
 }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
 finally{client.release();}
}
