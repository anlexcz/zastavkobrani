// Plan additive corrections to an unpublished map using verified GTFS evidence.
const codes=new Set(['metro','train','funicular','tram','trolleybus','ferry','urban_bus','regional_bus']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha=/^[0-9a-f]{64}$/i;
function categorySet(values){
 if(!Array.isArray(values)||values.some(v=>!codes.has(v)))throw Error('Unknown category');
 return new Set(values);
}
export function planTransportRepair(report,map,rows){
 if(!uuid.test(report.map_version)||report.map_version!==map.version||map.state!=='draft')throw Error('Only the audited draft map can be repaired');
 if(!sha.test(report.pid_sha256)||report.pid_sha256!==map.sourceHash||!sha.test(report.gtfs_sha256))throw Error('Source hash mismatch');
 if(report.territories!==map.territories.length)throw Error('Map territory count changed');
 const territories=new Map(map.territories.map(t=>[t.id,t]));
 const protectedIds=new Set(rows.filter(r=>r.overridden_by||!['provisional_pid','gtfs_verified'].includes(r.classification_origin)).map(r=>r.territory_id));
 const uncertain=new Set([...(report.missing_in_pid||[]),...(report.unmatched||[])].map(r=>r.id));
 const seen=new Set(),additions=[],review=[];
 for(const d of report.category_differences){
  const territory=territories.get(d.id);
  if(!territory||seen.has(d.id)||!uuid.test(d.id))throw Error('Invalid audit territory: '+d.id);
  seen.add(d.id);
  const old=categorySet(d.map_categories),target=categorySet(d.gtfs_categories),current=categorySet(territory.cats);
  // Accept an unchanged baseline or previously applied additions from this audit.
  if([...old].some(c=>!current.has(c))||[...current].some(c=>!old.has(c)&&!target.has(c)))throw Error('Stale category audit: '+d.id);
  if(protectedIds.has(d.id)||uncertain.has(d.id)){
   review.push({id:d.id,name:territory.name,reason:protectedIds.has(d.id)?'manual_or_other_classification':'incomplete_source_match'});
   continue;
  }
  for(const category of target)if(!current.has(category))additions.push({id:d.id,name:territory.name,category});
  const absent=[...current].filter(c=>!target.has(c));
  if(absent.length)review.push({id:d.id,name:territory.name,reason:'existing_category_not_in_gtfs',categories:absent});
  else if(!target.size)review.push({id:d.id,name:territory.name,reason:'no_regular_gtfs_service'});
 }
 for(const record of report.no_regular_categories||[]){
  if(seen.has(record.id))continue;
  const territory=territories.get(record.id);
  if(!territory||!uuid.test(record.id))throw Error('Invalid no-service territory: '+record.id);
  review.push({id:record.id,name:territory.name,reason:'no_regular_gtfs_service',substituteCategories:record.substitute_categories||[]});
 }
 return {additions,review};
}
