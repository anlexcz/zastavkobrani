import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planCategoryReview} from '../src/category-review.mjs';
const id='11111111-1111-4111-8111-111111111111',version='22222222-2222-4222-8222-222222222222',hash='a'.repeat(64);
const decision={id,name:'Sample',category:'train',pointIds:['1/301'],origin:'manual_review',reason:'Documented classification',evidence:{document:'04'}};
const review={review_id:'review-1',map_version:version,pid_sha256:hash,decisions:[decision]};
const map={version,state:'draft',sourceHash:hash,territories:[{id,name:'Sample',pointIds:['1/301']}]};
test('individual review is bound to draft, source and exact platform identities',()=>{
 assert.deepEqual(planCategoryReview(review,map,[]).additions,[decision]);
 assert.throws(()=>planCategoryReview(review,{...map,state:'active'},[]),/draft/);
 assert.throws(()=>planCategoryReview(review,{...map,sourceHash:'wrong'},[]),/hash/);
 assert.throws(()=>planCategoryReview(review,{...map,territories:[{...map.territories[0],pointIds:['1/302']}]},[]),/Identity/);
});
test('manual review is idempotent and never replaces an existing classification',()=>{
 const row={territory_id:id,category_code:'train',classification_origin:'manual_review',supporting_source_refs:{review_id:'review-1'}};
 assert.deepEqual(planCategoryReview(review,map,[row]),{additions:[],alreadyApplied:[id]});
 assert.throws(()=>planCategoryReview(review,map,[{...row,classification_origin:'manual'}]),/protected/);
 assert.throws(()=>planCategoryReview(review,map,[{...row,category_code:'tram'}]),/protected/);
});
