const {test}=require('node:test');
const assert=require('node:assert/strict');
const legacy=[{id:'old',cats:['tram'],points:[{id:'1/1',insidePrague:true,isMetro:false}]}];
const t={id:'uuid',lat:50,lon:14,cats:['tram'],points:[{id:'p',sourceStopId:'1/1',isMetro:false,captureEnabled:false}]};
test('old IDs map only to unambiguous platform continuity; GPS stays disabled',async()=>{
 const {normalizeDatabaseMap,buildLegacyAliases}=await import('../js/database-map.js');
 const {resolveDailyStop}=await import('../js/daily-stops.js');
 const {stops,aliases}=normalizeDatabaseMap({territories:[t]},legacy);
 assert.equal(aliases.get('old'),'uuid');
 assert.equal(stops[0].points[0].insidePrague,false);
 assert.equal(resolveDailyStop('2026-12-21',stops,{days:{'2026-12-21':'old'}},aliases).id,'uuid');
 assert.equal(buildLegacyAliases([t,{...t,id:'other'}],legacy).size,0);
});
test('district ruler requires a unique lead of at least three',async()=>{
 const {districtSummary}=await import('../js/database-map.js');
 const stops=Array.from({length:6},(_,i)=>({id:String(i)}));
 const ownership=Object.fromEntries(stops.map((s,i)=>[s.id,{owner:i<3?'a':'b'}]));
 assert.equal(districtSummary(stops,ownership,new Set(),'a').ruler,null);
 delete ownership['5'];
 const summary=districtSummary(stops,ownership,new Set(['0']),'a');
 assert.equal(summary.ruler,'a');assert.equal(summary.discovered,1);
 delete ownership['0'];assert.equal(districtSummary(stops,ownership,new Set(),'a').ruler,null);
});
test('strategic cells are generated from live UUIDs and duplicate centres are omitted',async()=>{
 const {buildStrategicMap}=await import('../js/strategic-map.js');
 const result=buildStrategicMap([t,{...t,id:'other',lon:14.001}]);
 assert.equal(result.strategic.features.length,2);
 assert.ok(result.boundaries.some(([a,b])=>a==='other'&&b==='uuid'));
 assert.equal(buildStrategicMap([t,{...t,id:'other'}]).strategic.features.length,0);
});
test('approved merge preserves both legacy identities and retired UUID without guessing other mergers',async()=>{
 const {normalizeDatabaseMap,buildLegacyAliases}=await import('../js/database-map.js');
 const second={id:'old2',points:[{id:'2/1',insidePrague:true}]};
 const merged={...t,points:[...t.points,{sourceStopId:'2/1'}]};
 assert.equal(buildLegacyAliases([merged],[...legacy,second]).size,0);
 const {aliases}=normalizeDatabaseMap({territories:[{...merged,mergedFrom:['retired']}]},[...legacy,second]);
 assert.equal(aliases.get('old'),'uuid');
 assert.equal(aliases.get('old2'),'uuid');
 assert.equal(aliases.get('retired'),'uuid');
});
test('showStops restores hidden stops when leaving district mode',async()=>{
 const {createMapLayerControls}=await import('../js/ui.js');
 const origStorage=global.localStorage,origDoc=global.document;
 const elements=new Map(),events=new Map(),applied=[];
 const $=id=>{if(!elements.has(id))elements.set(id,{checked:false,hidden:true,addEventListener:(type,fn)=>events.set(id+type,fn),setAttribute(){}});return elements.get(id)};
 global.localStorage={getItem:()=>JSON.stringify({stops:false,polygons:true}),setItem(){}};
 global.document={addEventListener(){}};
 try{
  const c=createMapLayerControls({$,getMap:()=>({}),setMapOverlayVisibility:(_,prefs)=>applied.push({...prefs})});
  c.setReady(true);$('layer-districts').checked=true;events.get('layer-districtschange')();
  c.showStops();
  assert.equal($('layer-stops').checked,true);
  assert.equal($('layer-districts').checked,false);
  assert.deepEqual(applied.at(-1),{stops:true,polygons:true,districts:false});
 }finally{if(origStorage===undefined)delete global.localStorage;else global.localStorage=origStorage;if(origDoc===undefined)delete global.document;else global.document=origDoc;}
});
test('unclassified stop cannot start a game action or request GPS',async()=>{
 const {createGameActions}=await import('../js/game-actions.js');
 let info='',rendered=0;
 const actions=createGameActions({getSelectedStop:()=> 'x',STOP_BY_ID:new Map([['x',{id:'x',cats:[]}]]),note:v=>info=v,render:()=>rendered++});
 await actions.doGpsAction('capture');
 assert.match(info,/není zařazena/);assert.equal(rendered,1);
});
