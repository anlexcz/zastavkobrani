// Initial unpublished map only. Keep the donor identity as a canonical alias.
// This operation is deliberately not a production merge facility.
export async function mergeInitialDraft(client,version,decision,apply){
 const q=(sql,args=[])=>client.query(sql,args);
 const one=async(sql,args)=>(await q(sql,args)).rows[0];
 const versions=await one('SELECT count(*)::int AS n FROM map_versions');
 if(versions.n!==1)throw Error('Merge requires the only initial map');
 const source=await one('SELECT id,display_name AS name,status,canonical_territory_id AS canonical FROM territories WHERE id=$1 FOR UPDATE',[decision.sourceId]);
 const targets=(await q('SELECT t.id,t.display_name AS name,t.status FROM territories t JOIN territory_geo_assignments x ON x.territory_id=t.id WHERE x.map_version_id=$1 AND t.display_name=$2 FOR UPDATE OF t',[version,decision.targetName])).rows;
 if(!source||source.name!==decision.sourceName||targets.length!==1||targets[0].status!=='draft')throw Error('Ambiguous merge identity');
 const target=targets[0];
 if(source.id===target.id)throw Error('Self merge');
 const points=async(id)=>(await q('SELECT p.id,s.provider_stop_id AS sid,pv.enabled FROM capture_points p JOIN capture_point_versions pv ON pv.capture_point_id=p.id AND pv.map_version_id=$1 LEFT JOIN source_stops s ON s.id=p.source_stop_id WHERE p.territory_id=$2',[version,id])).rows;
 const tp=await points(target.id),sp=await points(source.id);
 if(!tp.some(p=>decision.targetKnownPoints.includes(p.sid)))throw Error('Target PID identity mismatch');
 if(source.status==='retired'&&source.canonical===target.id&&!sp.length&&decision.sourcePoints.every(s=>tp.some(p=>p.sid===s)))return {source:source.id,target:target.id,alreadyApplied:true};
 if(source.status!=='draft'||source.canonical||sp.length!==decision.sourcePoints.length||!sp.every(p=>decision.sourcePoints.includes(p.sid)&&p.enabled===false)||tp.some(p=>p.enabled||decision.sourcePoints.includes(p.sid)))throw Error('Unexpected merge points or status');
 const ids=[source.id,target.id];
 const history=await one('SELECT EXISTS(SELECT 1 FROM current_ownership WHERE territory_id=ANY($1::uuid[]) AND (owner_user_id IS NOT NULL OR row_version<>0)) OR EXISTS(SELECT 1 FROM player_actions WHERE territory_id=ANY($1::uuid[])) OR EXISTS(SELECT 1 FROM game_events WHERE territory_id=ANY($1::uuid[])) OR EXISTS(SELECT 1 FROM ownership_periods WHERE territory_id=ANY($1::uuid[])) OR EXISTS(SELECT 1 FROM daily_challenges WHERE territory_id=ANY($1::uuid[])) OR EXISTS(SELECT 1 FROM closure_territory_results WHERE territory_id=ANY($1::uuid[])) OR EXISTS(SELECT 1 FROM player_territory_visits WHERE territory_id=ANY($1::uuid[])) AS has_history',[ids]);
 if(history.has_history)throw Error('Merge blocked by gameplay history');
 const sourceCategories=await one('SELECT count(*)::int AS n FROM territory_transport_categories WHERE territory_id=$1',[source.id]);
 const assignments=await one('SELECT count(*)::int AS n FROM territory_geo_assignments WHERE territory_id=$1 AND map_version_id=$2',[source.id,version]);
 const groups=await one('SELECT count(*)::int AS n FROM territory_group_memberships WHERE territory_id=$1 AND valid_from_map_version_id=$2 AND valid_to_map_version_id IS NULL',[source.id,version]);
 if(sourceCategories.n!==0||assignments.n!==1||groups.n!==1)throw Error('Unexpected donor categories or geography');
 if(apply){
  const moved=await q('UPDATE capture_points SET territory_id=$1 WHERE territory_id=$2',[target.id,source.id]);
  if(moved.rowCount!==sp.length)throw Error('Unexpected moved point count');
  const membership=await q("UPDATE territory_group_memberships SET territory_id=$1,origin='initial_draft_merge' WHERE territory_id=$2 AND valid_from_map_version_id=$3 AND valid_to_map_version_id IS NULL",[target.id,source.id,version]);
  if(membership.rowCount!==1)throw Error('Unexpected moved group count');
  await q('DELETE FROM territory_geo_assignments WHERE territory_id=$1 AND map_version_id=$2',[source.id,version]);
  await q("UPDATE territories SET status='retired',canonical_territory_id=$1,retired_at=now(),notes_internal=$3 WHERE id=$2",[target.id,source.id,decision.reason]);
  await q("INSERT INTO admin_audit(action_type,target_type,target_id,reason,before_json,after_json) VALUES('initial_draft_merge','territory',$1,$2,$3,$4)",[source.id,decision.reason,JSON.stringify({name:source.name,points:sp}),JSON.stringify({canonical:target.id,targetName:target.name,points:sp})]);
 }
 return {source:source.id,target:target.id,alreadyApplied:false,points:sp.map(p=>p.sid),applied:apply};
}
