import { createHash } from 'node:crypto';
export const hash = value => createHash('sha256').update(value).digest('hex');
export function parsePid(raw) {
 const data=JSON.parse(raw);
 if(String(data.dataFormatVersion)!=='3'||!Array.isArray(data.stopGroups)||!data.stopGroups.length) throw Error('Unsupported PID snapshot');
 const ids=new Set(); let lines=0;
 for(const g of data.stopGroups){
  if(typeof g.name!=='string'||!Array.isArray(g.stops)||!g.stops.length) throw Error('Invalid group');
  for(const s of g.stops){
   if(typeof s.id!=='string'||!s.id||ids.has(s.id)) throw Error('Invalid or duplicate stop ID: '+s.id);
   if(!Number.isFinite(s.lat)||Math.abs(s.lat)>90||!Number.isFinite(s.lon)||Math.abs(s.lon)>180||!Array.isArray(s.lines)) throw Error('Invalid stop: '+s.id);
   ids.add(s.id); lines+=s.lines.length;
  }
 }
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(data.generatedAt)) throw Error('Invalid generatedAt');
 return {data,stats:{groups:data.stopGroups.length,stops:ids.size,lines}};
}
// Only unambiguous continuity through existing platform IDs is automatic.
export function matchGroups(groups, previous){
 const owners=new Map(previous.map(s=>[s.provider_stop_id,s.source_group_id]));
 const candidates=groups.map(g=>[...new Set(g.stops.map(s=>owners.get(s.id)).filter(Boolean))]);
 const counts=new Map();
 for(const c of candidates) for(const id of c) counts.set(id,(counts.get(id)||0)+1);
 return candidates.map(c=>({id:c.length===1&&counts.get(c[0])===1?c[0]:null,review:c.length>0&&(c.length!==1||counts.get(c[0])!==1),candidates:c}));
}
