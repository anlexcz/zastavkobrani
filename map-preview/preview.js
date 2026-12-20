'use strict';
(async()=>{const status=document.getElementById('status');try{
const r=await fetch('/api/map',{cache:'no-store'});if(!r.ok)throw Error('API '+r.status);const d=await r.json();
const areas=new Map(d.areas.map(a=>[a.id,a.name]));
const map=new maplibregl.Map({container:'map',style:'https://tiles.openfreemap.org/styles/liberty',center:[14.43,50.08],zoom:10.4});
map.addControl(new maplibregl.NavigationControl(),'bottom-right');
map.on('error',e=>{console.warn(e.error);});
map.on('load',()=>{
const fc=features=>({type:'FeatureCollection',features});
map.addSource('districts',{type:'geojson',data:fc(d.areas.map((a,i)=>({type:'Feature',geometry:a.geometry,properties:{name:a.name,color:['#438b91','#7b75b5','#b18453','#5d9870','#b56e83'][i%5]}})))});
map.addLayer({id:'district-fill',type:'fill',source:'districts',paint:{'fill-color':['get','color'],'fill-opacity':0.24}});
map.addLayer({id:'district-line',type:'line',source:'districts',paint:{'line-color':'#526675','line-width':1.5}});
map.addSource('stops',{type:'geojson',data:fc(d.territories.map(t=>({type:'Feature',geometry:{type:'Point',coordinates:[t.lon,t.lat]},properties:{name:t.name,area:areas.get(t.areaId)||'',cats:t.cats.join(', '),owner:t.ownerId?'Obsazeno':'Neutrální'}})))});
map.addLayer({id:'stops',type:'circle',source:'stops',paint:{'circle-radius':['interpolate',['linear'],['zoom'],9,2,14,6],'circle-color':'#f8fafc','circle-stroke-color':'#253746','circle-stroke-width':1.3}});
map.on('click','stops',e=>{const p=e.features[0].properties;document.getElementById('name').textContent=p.name;document.getElementById('info').textContent=p.area+' · '+p.owner+(p.cats?' · '+p.cats:'');document.getElementById('detail').hidden=false;});
map.on('click','district-fill',e=>{if(map.queryRenderedFeatures(e.point,{layers:['stops']}).length)return;document.getElementById('name').textContent=e.features[0].properties.name;document.getElementById('info').textContent='Herní čtvrť';document.getElementById('detail').hidden=false;});
document.getElementById('close').onclick=()=>document.getElementById('detail').hidden=true;
status.textContent=d.areas.length+' čtvrtí · '+d.territories.length+' zastávek · '+(d.state==='draft'?'koncept':'aktivní mapa');
});
}catch(e){status.textContent='Mapu nelze načíst: '+e.message;}})();