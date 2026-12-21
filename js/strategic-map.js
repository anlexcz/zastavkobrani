// Display-only clipped Voronoi polygons from the current UUID catalogue.
// Equal centres are deliberately omitted: there is no unique visual cell.
export function buildStrategicMap(stops) {
 const radius=390,latScale=111320,lonScale=latScale*Math.cos(50.08*Math.PI/180);
 const points=stops.map(s=>({id:s.id,x:s.lon*lonScale,y:s.lat*latScale}));
 const duplicates=new Set();
 const unique=new Map();
 for(const p of points){
  const key=p.x+','+p.y;
  if(unique.has(key)){duplicates.add(p.id);duplicates.add(unique.get(key));}
  else unique.set(key,p.id);
 }
 const features=[],edges=new Map();
 for(const p of points){
  if(duplicates.has(p.id))continue;
  let ring=Array.from({length:48},(_,i)=>[radius*Math.cos(i*Math.PI/24),radius*Math.sin(i*Math.PI/24)]);
  for(const q of points){
   if(q===p)continue;
   const dx=q.x-p.x,dy=q.y-p.y,d2=dx*dx+dy*dy;
   if(d2===0||d2>4*radius*radius)continue;
   const h=d2/2,next=[];
   for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length],da=a[0]*dx+a[1]*dy-h,db=b[0]*dx+b[1]*dy-h;
    if(da<=0)next.push(a);
    if((da<=0)!==(db<=0)){const t=da/(da-db);next.push([a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]);}
   }
   ring=next;
  }
  if(ring.length<3)continue;
  const coords=ring.map(([x,y])=>[+( (p.x+x)/lonScale).toFixed(7),+((p.y+y)/latScale).toFixed(7)]);
  coords.push(coords[0]);
  features.push({type:'Feature',properties:{territoryId:p.id},geometry:{type:'Polygon',coordinates:[coords]}});
  for(let i=1;i<coords.length;i++){
   const a=coords[i-1],b=coords[i],key=[a.join(','),b.join(',')].sort().join('|');
   if(a.join(',')===b.join(','))continue;
   if(edges.has(key))edges.get(key).ids.push(p.id);
   else edges.set(key,{ids:[p.id],line:[a,b]});
  }
 }
 const groups=new Map();
 for(const {ids,line} of edges.values()){
  const [a,b=null]=[...new Set(ids)].sort(),key=JSON.stringify([a,b]);
  if(!groups.has(key))groups.set(key,[a,b,[]]);
  groups.get(key)[2].push(line);
 }
 return {strategic:{type:'FeatureCollection',features},boundaries:[...groups.values()],duplicates:[...duplicates]};
}
