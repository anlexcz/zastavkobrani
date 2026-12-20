import pg from 'pg';
import { readConfig } from './config.mjs';
import { createApi } from './http.mjs';
const config = readConfig();
const pool = new pg.Pool(config.database);
pool.on('error', () => console.error('Idle database connection failed'));
const server = createApi(() => pool.query('SELECT 1'), async () => {
 const result=await pool.query({text:`SELECT v.id AS version, v.state,
 (SELECT coalesce(jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'geometry',g.game_geometry) ORDER BY a.name),'[]') FROM geo_area_versions g JOIN geo_areas a ON a.id=g.area_id WHERE g.map_version_id=v.id) AS areas,
 (SELECT coalesce(jsonb_agg(jsonb_build_object('id',t.id,'name',t.display_name,'lat',t.map_lat,'lon',t.map_lon,'areaId',x.area_id,'ownerId',o.owner_user_id,'points',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'lat',pv.lat,'lon',pv.lon,'platform',ss.platform,'captureEnabled',false,'isMetro',EXISTS(SELECT 1 FROM source_lines_snapshot l WHERE l.import_id=v.source_import_id AND l.source_stop_id=p.source_stop_id AND l.type='metro')) ORDER BY p.id),'[]') FROM capture_points p JOIN capture_point_versions pv ON pv.capture_point_id=p.id AND pv.map_version_id=v.id LEFT JOIN source_stops_snapshot ss ON ss.source_stop_id=p.source_stop_id AND ss.import_id=v.source_import_id WHERE p.territory_id=t.id),'cats',(SELECT coalesce(jsonb_agg(c.category_code ORDER BY c.category_code),'[]') FROM territory_transport_categories c WHERE c.territory_id=t.id AND c.valid_from_map_version_id=v.id)) ORDER BY t.id),'[]') FROM territory_geo_assignments x JOIN territories t ON t.id=x.territory_id LEFT JOIN current_ownership o ON o.territory_id=t.id WHERE x.map_version_id=v.id) AS territories
 FROM map_versions v WHERE v.state='active' OR (v.state='draft' AND $1::boolean) ORDER BY (v.state='active') DESC,v.created_at DESC LIMIT 1`,values:[process.env.MAP_DRAFT_PREVIEW==='1'],query_timeout:30000});
 if(!result.rowCount)throw Error('No map');
 return result.rows[0];
});
server.listen(config.port, config.host, () => console.log('API listening on ' + config.host + ':' + config.port));
let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  server.close(async () => { await pool.end(); });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
