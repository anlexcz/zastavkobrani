import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planTransportRepair} from '../src/transport-repair.mjs';
const id='11111111-1111-4111-8111-111111111111',version='22222222-2222-4222-8222-222222222222',hash='a'.repeat(64);
const report={map_version:version,pid_sha256:hash,gtfs_sha256:'b'.repeat(64),territories:1,category_differences:[{id,map_categories:[],gtfs_categories:['urban_bus']}]};
const map={version,state:'draft',sourceHash:hash,territories:[{id,name:'Sample',cats:[]}]};
test('draft repair adds only evidence, preserves identity, and is idempotent',()=>{
 assert.deepEqual(planTransportRepair(report,map,[]).additions,[{id,name:'Sample',category:'urban_bus'}]);
 const repaired={...map,territories:[{...map.territories[0],cats:['urban_bus']}]};
 assert.equal(planTransportRepair(report,repaired,[]).additions.length,0);
 assert.throws(()=>planTransportRepair(report,{...map,state:'active'},[]),/draft/);
 assert.throws(()=>planTransportRepair(report,{...map,sourceHash:'wrong'},[]),/hash/);
});
test('incomplete matches and manual overrides are never touched',()=>{
 assert.equal(planTransportRepair({...report,unmatched:[{id}]},map,[]).additions.length,0);
 assert.equal(planTransportRepair(report,map,[{territory_id:id,classification_origin:'manual'}]).additions.length,0);
});
test('stale audit is rejected; existing categories absent from GTFS are not removed',()=>{
 const withTram={...map,territories:[{...map.territories[0],cats:['tram']}]};
 assert.throws(()=>planTransportRepair(report,withTram,[]),/Stale/);
 const diff={...report,category_differences:[{id,map_categories:['tram'],gtfs_categories:['urban_bus']}]};
 const plan=planTransportRepair(diff,withTram,[]);
 assert.equal(plan.additions[0].category,'urban_bus');
 assert.equal(plan.review[0].reason,'existing_category_not_in_gtfs');
});
test('empty map and empty GTFS categories still appear in the review list',()=>{
 const plan=planTransportRepair({...report,category_differences:[],no_regular_categories:[{id,substitute_categories:['urban_bus']}]},map,[]);
 assert.equal(plan.additions.length,0);
 assert.equal(plan.review[0].reason,'no_regular_gtfs_service');
 assert.deepEqual(plan.review[0].substituteCategories,['urban_bus']);
});
