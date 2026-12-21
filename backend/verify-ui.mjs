// Real local browser smoke test; Node 22+, existing Chrome or Edge, fresh temporary profile.
// No credentials, real GPS requests, game actions, production URLs or browser profile changes.
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const origin='http://zastavkobrani.local';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(fn,timeout=45000){
 const end=Date.now()+timeout;let last;
 while(Date.now()<end){try{const result=await fn();if(result)return result;}catch(e){last=e;}await sleep(250);}
 throw Error('Timed out'+(last?': '+last.message:''));
}
const paths=[process.env.BROWSER_PATH,...[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA].filter(Boolean).flatMap(p=>[join(p,'Google','Chrome','Application','chrome.exe'),join(p,'Microsoft','Edge','Application','msedge.exe')]),'/usr/bin/chromium','/usr/bin/google-chrome'].filter(Boolean);
let browser;
for(const p of paths){try{await access(p);browser=p;break;}catch{}}
if(!browser)throw Error('Chrome/Edge not found; set BROWSER_PATH to the browser executable');
const response=await fetch(origin+'/api/map',{signal:AbortSignal.timeout(30000)});
assert.ok(response.ok,'Map API unavailable');
const world=await response.json();
assert.equal(world.state,'draft');
const merged=world.territories.find(t=>t.name==='Hlavní nádraží'&&t.mergedFrom?.length);
assert.ok(merged,'Merged Hlavní nádraží missing');
const district=world.areas.find(a=>a.id===merged.areaId);
assert.ok(district,'District missing');
const temp=await mkdtemp(join(tmpdir(),'zb-ui-'));
let child,ws,sequence=0,browserError='';
const pending=new Map(),errors=[],checks=[];
try{
 child=spawn(browser,['--headless=new','--remote-debugging-port=0','--user-data-dir='+temp,'--no-first-run','--no-default-browser-check','--disable-background-networking','--enable-unsafe-swiftshader','--window-size=420,900',...(process.platform==='linux'&&process.getuid?.()===0?['--no-sandbox']:[]),'about:blank'],{stdio:['ignore','ignore','pipe'],windowsHide:true});
 child.on('error',e=>errors.push(e.message));
 child.stderr.on('data',data=>{browserError=(browserError+data.toString()).slice(-2000);});
 const port=await until(async()=>Number((await readFile(join(temp,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]),15000).catch(e=>{throw Error('Browser startup failed: '+(browserError.trim()||e.message));});
 const page=await until(async()=>(await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page'),10000);
 ws=new WebSocket(page.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('DevTools connection timed out')),10000);ws.addEventListener('open',()=>{clearTimeout(timer);resolve()},{once:true});ws.addEventListener('error',()=>{clearTimeout(timer);reject(Error('DevTools connection failed'))},{once:true});});
 ws.addEventListener('message',e=>{
  const msg=JSON.parse(e.data);
  if(msg.method==='Runtime.exceptionThrown')errors.push(msg.params.exceptionDetails.exception?.description||msg.params.exceptionDetails.text);
  const p=pending.get(msg.id);
  if(p){pending.delete(msg.id);clearTimeout(p.timer);msg.error?p.reject(Error(msg.error.message)):p.resolve(msg.result);}
 });
 function cmd(method,params={}){
  return new Promise((resolve,reject)=>{
   const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error(method+' timeout'));},15000);
   pending.set(id,{resolve,reject,timer});ws.send(JSON.stringify({id,method,params}));
  });
 }
 async function ev(expression){
  const r=await cmd('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);
  return r.result.value;
 }
 const click=selector=>ev('document.querySelector('+JSON.stringify(selector)+').click(); true');
 const visible=id=>ev('!document.getElementById('+JSON.stringify(id)+').hidden');
 async function check(name,run){try{await run();checks.push({name,ok:true});}catch(e){checks.push({name,ok:false,error:e.message});}}
 await cmd('Page.enable');await cmd('Runtime.enable');
 await cmd('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});
 await cmd('Page.navigate',{url:origin+'/app/'});
 await check('Database map initialized',async()=>{
  await until(()=>ev('document.documentElement.dataset.mapReady==="true"'),60000);
  assert.ok(await ev('document.querySelector(".test-label").textContent.includes("DATABÁZOVÁ MAPA")'));
  assert.ok(await ev('!!document.querySelector("#map canvas")'));
  assert.ok(await ev('document.querySelector("#gps-toggle").disabled'));
 });
 await check('District and strategic layer switching',async()=>{
  await click('#map-layers-toggle');await click('#layer-stops');await click('#layer-districts');
  assert.ok(await ev('mapOverlayState.districts&&!mapOverlayState.stops'));
  await click('#layer-districts');await click('#layer-polygons');
  assert.ok(await ev('!mapOverlayState.districts&&!mapOverlayState.polygons'));
  await click('#layer-polygons');await click('#map-layers-toggle');
 });
 await check('Search, merged stop card, no GPS actions',async()=>{
  await click('#map-search-toggle');
  await ev('document.querySelector("#map-search-input").value="hlavni nadrazi";document.querySelector("#map-search-input").dispatchEvent(new Event("input",{bubbles:true}));true');
  await click('[data-result-stop="'+merged.id+'"]');
  assert.ok(await visible('screen-stop'));assert.equal(await ev('document.querySelector("#stopname").textContent'),'Hlavní nádraží');
  assert.ok(await ev('document.querySelector("#capture").disabled&&document.querySelector("#layer-stops").checked&&mapOverlayState.stops'));
  await click('#close');
 });
 await check('Unclassified stop is not playable',async()=>{
  const stop=world.territories.find(t=>t.name==='Schorova');
  assert.ok(stop&&!stop.cats.length);
  await click('#map-search-toggle');
  await ev('document.querySelector("#map-search-input").value="Schorova";document.querySelector("#map-search-input").dispatchEvent(new Event("input",{bubbles:true}));true');
  await click('[data-result-stop="'+stop.id+'"]');
  assert.ok(await ev('document.querySelector("#capture").disabled&&document.querySelector("#capture").textContent.includes("Dočasně nezařazeno")'));
  await click('#close');
 });
 await check('Canonical UUID link',async()=>{
  await ev('location.hash='+JSON.stringify('#screen=stop&stop='+merged.mergedFrom[0])+';true');
  await until(()=>ev('!document.querySelector("#sheet").hidden&&document.querySelector("#stopname").textContent==="Hlavní nádraží"'));
  await click('[data-screen="map"]');
 });
 await check('District list and stop drilldown',async()=>{
  await click('[data-screen="profile"]');await click('[data-open-screen="profile-districts"]');
  assert.equal(await ev('document.querySelectorAll("#district-list [data-district]").length'),world.areas.length);
  await click('[data-district="'+district.id+'"]');
  assert.ok(await visible('screen-district'));
  assert.equal(await ev('document.querySelector("#district-name").textContent'),district.name);
  assert.equal(await ev('document.querySelectorAll("#district-stops [data-district-stop]").length'),world.territories.filter(t=>t.areaId===district.id).length);
  await click('[data-district-stop="'+merged.id+'"]');
  assert.ok(await visible('screen-stop'));await click('#close');assert.ok(await visible('screen-district'));
 });
 await check('Daily stop and ranking',async()=>{
  await click('[data-screen="daily"]');assert.ok(await visible('screen-daily'));
  const name=await ev('document.querySelector("#challenge").textContent');
  assert.ok(world.territories.some(t=>t.name===name&&t.cats.length),'Daily challenge unavailable: '+name);
  await click('#show-challenge');assert.ok(await ev('document.querySelector("#sheet").hidden'));
  await click('[data-screen="ranking"]');assert.ok(await visible('screen-ranking'));assert.ok(await ev('document.querySelector("#leaderboard").children.length>0'));
 });
 await check('Profile statistics and mobile overflow',async()=>{
  await click('[data-screen="profile"]');
  if(!await visible('screen-profile'))await click('[data-screen="profile"]');
  await click('[data-open-screen="profile-statistics"]');
  assert.ok(await visible('screen-profile-statistics'));assert.ok(await ev('document.querySelector("#profile-statistics").children.length>0'));
  assert.ok(await ev('document.documentElement.scrollWidth<=innerWidth+2'));
 });
 console.log(JSON.stringify({viewport:'390x844',checks,errors},null,2));
 if(checks.some(c=>!c.ok)||errors.length)process.exitCode=1;
}catch(e){console.error(e.message);process.exitCode=1;}
finally{
 if(ws?.readyState===WebSocket.OPEN){try{ws.send(JSON.stringify({id:++sequence,method:"Browser.close"}));}catch{}}
 if(child?.pid&&child.exitCode===null)await Promise.race([new Promise(r=>child.once("exit",r)),sleep(3000)]);
 ws?.close();if(child?.exitCode===null)child.kill();
 await rm(temp,{recursive:true,force:true,maxRetries:3,retryDelay:250}).catch(e=>console.warn('Temporary browser profile cleanup:',e.message));
}
