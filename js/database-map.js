// Compatibility is based on actual PID platform identities, never a similar name.
export function buildLegacyAliases(stops,legacy) {
 const oldByPoint=new Map();
 for(const old of legacy)for(const p of old.points){
  if(!oldByPoint.has(p.id))oldByPoint.set(p.id,new Set());
  oldByPoint.get(p.id).add(old.id);
 }
 const candidates=new Map(),reverse=new Map();
 for(const stop of stops){
  const possible=new Set(stop.points.flatMap(p=>[...(oldByPoint.get(p.sourceStopId)||[])]));
  candidates.set(stop.id,possible);
  for(const id of possible){
   if(!reverse.has(id))reverse.set(id,new Set());
   reverse.get(id).add(stop.id);
  }
 }
 const aliases=new Map();
 const approvedMerged=new Set(stops.filter(s=>s.mergedFrom?.length).map(s=>s.id));
 for(const [id,possible] of candidates)if(possible.size===1||approvedMerged.has(id)){
  for(const old of possible)if(reverse.get(old).size===1)aliases.set(old,id);
 }
 for(const stop of stops)for(const old of stop.mergedFrom||[])aliases.set(old,stop.id);
 return aliases;
}
export function normalizeDatabaseMap(data,legacy){
 const knownPoints=new Set(legacy.flatMap(s=>s.points.filter(p=>p.insidePrague&&!p.isMetro).map(p=>p.id)));
 const stops=data.territories.map(t=>({...t,
  dailyEligible:t.cats.length>0&&t.points.some(p=>!p.isMetro&&knownPoints.has(p.sourceStopId)),
  points:t.points.map(p=>({...p,platform:p.platform||"",cats:t.cats,captureEnabled:false,insidePrague:false,review:"GPS dosud neschváleno"}))}));
 return {stops,aliases:buildLegacyAliases(stops,legacy)};
}
export function districtSummary(stops,ownership,visited,player){
 const counts=new Map();
 let discovered=0;
 for(const s of stops){
  const owner=ownership[s.id]?.owner;
  if(owner)counts.set(owner,(counts.get(owner)||0)+1);
  if(visited.has(s.id))discovered++;
 }
 const ranking=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
 const ruler=ranking[0]?.[1]>=3&&ranking[0][1]!==ranking[1]?.[1]?ranking[0][0]:null;
 return {ruler,ranking,discovered,mine:counts.get(player)||0,total:stops.length};
}
