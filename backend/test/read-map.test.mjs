import {test} from 'node:test';
import assert from 'node:assert/strict';
import {assembleMap,readMap,mapQueries} from '../src/read-map.mjs';
const version={version:'v',state:'draft',source_import_id:'s'};
const areas=[{id:'a',name:'A'}],territories=[{id:'t',areaId:'a',lat:50,lon:14}];
const points=[{territoryId:'t',id:'p',sourceStopId:'10/1',captureEnabled:false}];
const categories=[{territoryId:'t',code:'tram'}];
test('map assembly contains UUIDs, platform aliases and separate categories',()=>{
 const map=assembleMap(version,areas,territories,points,categories);
 assert.equal(map.territories[0].points[0].sourceStopId,'10/1');
 assert.deepEqual(map.territories[0].cats,['tram']);
 assert.equal(map.territories[0].points[0].captureEnabled,false);
 assert.throws(()=>assembleMap(version,areas,territories,[],categories),/Invalid territory/);
 assert.throws(()=>assembleMap(version,areas,territories,[{territoryId:'missing'}],categories),/Orphan/);
});
test('read uses a bounded consistent snapshot and releases connection',async()=>{
 const results=new Map([[mapQueries.version,[version]],[mapQueries.areas,areas],[mapQueries.territories,territories],[mapQueries.points,points],[mapQueries.categories,categories]]);
 const calls=[];
 const client={query:async (q,...args)=>{const sql=typeof q==='string'?q:q.text;calls.push(sql);return {rows:results.get(sql)||[]}},release:()=>calls.push('release')};
 const result=await readMap({connect:async()=>client},true);
 assert.equal(result.territories.length,1);
 assert.equal(calls[0],'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 assert.deepEqual(calls.slice(-2),['COMMIT','release']);
});
test('failed SQL rolls back and releases client',async()=>{
 const calls=[],client={query:async q=>{calls.push(q);if(q===mapQueries.version)throw Error('SQL');return {rows:[]}},release:()=>calls.push('release')};
 await assert.rejects(readMap({connect:async()=>client},false),/SQL/);
 assert.deepEqual(calls.slice(-2),['ROLLBACK','release']);
});
