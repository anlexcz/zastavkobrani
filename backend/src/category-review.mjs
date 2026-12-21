// Add individually documented categories to the matching unpublished map.
const codes=new Set(['metro','train','funicular','tram','trolleybus','ferry','urban_bus','regional_bus']);
const origins=new Set(['provisional_pid','manual_review']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha=/^[0-9a-f]{64}$/i;
const same=(a,b)=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
export function planCategoryReview(review,map,rows){
 if(!uuid.test(review.map_version)||map.version!==review.map_version||map.state!=='draft')throw Error('Only matching draft permitted');
 if(!sha.test(review.pid_sha256)||map.sourceHash!==review.pid_sha256)throw Error('Source hash mismatch');
 if(typeof review.review_id!=='string'||!review.review_id.trim()||!Array.isArray(review.decisions))throw Error('Missing review identity or decisions');
 const byId=new Map(map.territories.map(t=>[t.id,t]));
 const seen=new Set(),additions=[],alreadyApplied=[];
 for(const a of review.decisions){
  if(!uuid.test(a.id)||seen.has(a.id)||!codes.has(a.category)||!origins.has(a.origin)||typeof a.reason!=='string'||!a.reason.trim()||!a.evidence||!Array.isArray(a.pointIds)||!a.pointIds.length)throw Error('Invalid review decision');
  seen.add(a.id);
  const t=byId.get(a.id);
  if(!t||t.name!==a.name||!same(a.pointIds,t.pointIds))throw Error('Identity mismatch: '+a.name);
  const existing=rows.filter(r=>r.territory_id===a.id);
  if(existing.length===1&&existing[0].category_code===a.category&&existing[0].classification_origin===a.origin&&existing[0].supporting_source_refs?.review_id===review.review_id){alreadyApplied.push(a.id);continue;}
  if(existing.length)throw Error('Existing category protected: '+a.name);
  additions.push(a);
 }
 return {additions,alreadyApplied};
}
