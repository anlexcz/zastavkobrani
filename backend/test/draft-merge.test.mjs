import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mergeInitialDraft} from '../src/draft-merge.mjs';
const decision={sourceId:'a',sourceName:'Donor',targetName:'Target',sourcePoints:['1/461'],targetKnownPoints:['1/101'],reason:'Approved'};
function fixture({history=false,retired=false,count=1}={}){
 const writes=[];
 const client={query:async(sql,params)=>{
  if(sql.startsWith('SELECT count(*)::int AS n FROM map_versions'))return {rows:[{n:count}]};
  if(sql.startsWith('SELECT id,display_name'))return {rows:[{id:'a',name:'Donor',status:retired?'retired':'draft',canonical:retired?'b':null}]};
  if(sql.startsWith('SELECT t.id,t.display_name'))return {rows:[{id:'b',name:'Target',status:'draft'}]};
  if(sql.startsWith('SELECT p.id'))return {rows:params[1]==='a'?(retired?[]:[{id:'p',sid:'1/461',enabled:false}]):[{id:'q',sid:'1/101',enabled:false},...(retired?[{id:'p',sid:'1/461',enabled:false}]:[])]};
  if(sql.startsWith('SELECT EXISTS'))return {rows:[{has_history:history}]};
  if(sql.startsWith('SELECT count(*)'))return {rows:[{n:sql.includes('territory_transport_categories')?0:1}]};
  writes.push(sql);return {rowCount:1};
 }};
 return {client,writes};
}
test('initial draft merge preview does not write; apply keeps donor identity',async()=>{
 const {client,writes}=fixture();
 assert.equal((await mergeInitialDraft(client,'v',decision,false)).applied,false);
 assert.equal(writes.length,0);
 const result=await mergeInitialDraft(client,'v',decision,true);
 assert.equal(result.target,'b');assert.deepEqual(result.points,['1/461']);
 assert.equal(writes.length,5);
 assert.ok(writes.some(sql=>sql.includes("status='retired'")));
 assert.ok(!writes.some(sql=>sql.includes('DELETE FROM territories')));
});
test('draft merge refuses gameplay history and a second map, and is idempotent',async()=>{
 for(const option of [{history:true},{count:2}]){
  const {client,writes}=fixture(option);
  await assert.rejects(mergeInitialDraft(client,'v',decision,true));assert.equal(writes.length,0);
 }
 const {client,writes}=fixture({retired:true});
 assert.equal((await mergeInitialDraft(client,'v',decision,true)).alreadyApplied,true);assert.equal(writes.length,0);
});
