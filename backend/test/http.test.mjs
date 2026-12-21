import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApi } from '../src/http.mjs';
import { readConfig } from '../src/config.mjs';
test('configuration requires a password and binds loopback', () => {
  assert.throws(() => readConfig({}), /PGPASSWORD/);
  assert.equal(readConfig({PGPASSWORD:'test'}).host, '127.0.0.1');
});
for (const available of [true,false]) {
  test('health database available=' + available, async t => {
    const server = createApi(async () => { if (!available) throw new Error('private details'); });
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    const url = 'http://127.0.0.1:' + server.address().port;
    const response = await fetch(url + '/api/health');
    assert.equal(response.status, available ? 200 : 503);
    assert.deepEqual(await response.json(), available ? {status:'ok',database:'ok'} : {status:'unavailable',database:'unavailable'});
    assert.equal((await fetch(url + '/api/health', {method:'POST'})).status,405);
    assert.equal((await fetch(url + '/api/unknown')).status,404);
  });
}
test('map includes timings without changing the map payload',async t=>{
  const server=createApi(async()=>{},async timings=>{timings.points=12.34;return {state:'draft',territories:[]}});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/map');
  assert.match(response.headers.get('server-timing'),/points;dur=12.3/);
  assert.match(response.headers.get('server-timing'),/serialize;dur=/);
  assert.deepEqual(await response.json(),{state:'draft',territories:[]});
});
test('map gzip reduces transfer and preserves payload; identity and q=0 remain unchanged',async t=>{
  const map={state:'draft',territories:Array.from({length:100},(_,id)=>({id,name:'Repeated stop name',cats:['urban_bus']}))};
  const server=createApi(async()=>{},async()=>map);
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const url='http://127.0.0.1:'+server.address().port+'/api/map';
  const raw=await fetch(url,{headers:{'accept-encoding':'identity'}});
  const compressed=await fetch(url,{headers:{'accept-encoding':'gzip'}});
  const refused=await fetch(url,{headers:{'accept-encoding':'gzip;q=0, *;q=1'}});
  assert.equal(raw.headers.get('content-encoding'),null);
  assert.equal(compressed.headers.get('content-encoding'),'gzip');
  assert.equal(compressed.headers.get('vary'),'Accept-Encoding');
  assert.ok(Number(compressed.headers.get('content-length'))<Number(raw.headers.get('content-length')));
  assert.equal(refused.headers.get('content-encoding'),null);
  assert.deepEqual(await compressed.json(),map);
  assert.deepEqual(await raw.json(),map);
  assert.deepEqual(await refused.json(),map);
});
