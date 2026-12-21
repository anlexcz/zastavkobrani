import {test} from 'node:test';
import assert from 'node:assert/strict';
import {hashPassword,verifyPassword,newToken,tokenHash,makeRateLimiter,sessionCookie,sessionToken} from '../src/auth-security.mjs';
import {createAuthHttp} from '../src/auth-http.mjs';
import {createApi} from '../src/http.mjs';
import {readConfig} from '../src/config.mjs';
const config={origin:'http://zastavkobrani.local',secureCookie:false,registrationEnabled:true};
const secret='test-only password 1234',next='changed test password 567';
test('password hashing uses unique salts, supports verification, and rejects invalid encoding',async()=>{
 const a=await hashPassword(secret),b=await hashPassword(secret);
 assert.notEqual(a,b);assert.ok(!a.includes(secret));
 assert.ok(await verifyPassword(secret,a));
 assert.equal(await verifyPassword('wrong',a),false);
 assert.equal(await verifyPassword(secret,'invalid'),false);
});
test('session tokens and cookies are opaque, hashed, scoped and reject duplicate cookies',()=>{
 const token=newToken();assert.equal(token.length,43);assert.equal(tokenHash(token).length,64);
 const tls={secureCookie:true};const cookie=sessionCookie(tls,token,100);
 assert.match(cookie,/^__Host-zb_session=/);assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/);assert.match(cookie,/; Secure/);
 assert.equal(sessionToken({headers:{cookie:'__Host-zb_session='+token}},tls),token);
 assert.equal(sessionToken({headers:{cookie:'__Host-zb_session='+token+'; __Host-zb_session='+token}},tls),null);
 assert.doesNotMatch(sessionCookie(config,token,100),/; Secure/);
});
test('rate limiter rejects excess attempts and expires bounded state',()=>{
 let time=0;const hit=makeRateLimiter({windowMs:10,maxKeys:2,now:()=>time});
 assert.ok(hit('a',1));assert.equal(hit('a',1),false);assert.ok(hit('b',1));assert.equal(hit('c',1),false);time=11;assert.ok(hit('c',1));
});
test('auth config requires HTTPS outside explicit local draft',()=>{
 assert.throws(()=>readConfig({PGPASSWORD:'x',AUTH_ORIGIN:'http://other.local'}));
 assert.equal(readConfig({PGPASSWORD:'x'}).auth.secureCookie,true);
 assert.equal(readConfig({PGPASSWORD:'x'}).auth.registrationEnabled,false);
 assert.equal(readConfig({PGPASSWORD:'x',MAP_DRAFT_PREVIEW:'1'}).auth.registrationEnabled,true);
});
function fixture(){
 const users=new Map(),sessions=new Map();let seq=0;
 const find=id=>[...users.values()].find(u=>u.id===id);
 const session=hash=>{const s=sessions.get(hash),u=s&&find(s.id);return s&&s.expires>Date.now()&&u?.status==='active'?u:null;};
 const issue=({id,hash,expires})=>sessions.set(hash,{id,expires});
 return {users,sessions,store:{
  register:async x=>{if(users.has(x.username))throw Object.assign(Error(),{code:'23505'});
    const u={id:String(++seq),username:x.username,email_normalized:x.email,display_name:x.displayName,password_hash:x.passwordHash,role:'player',status:'active',color_key:x.colorKey};
    users.set(x.username,u);issue({...x,id:u.id});return u;},
  findCredentials:async name=>users.get(name),session:async hash=>session(hash),
  login:async x=>{const u=find(x.id);if(u?.password_hash!==x.passwordHash||u.status!=='active')return null;issue(x);return u;},
  revoke:async hash=>sessions.delete(hash),
  updateProfile:async x=>{const u=session(x.hash);if(!u||u.id!==x.id)return null;u.display_name=x.displayName;return u;},
  changePassword:async x=>{const u=session(x.sessionHash);if(!u||u.password_hash!==x.previousHash)return null;u.password_hash=x.passwordHash;for(const [k,s] of sessions)if(s.id===u.id)sessions.delete(k);issue(x);return u;},
  publicProfile:async name=>users.get(name)
 }};
}
test('real HTTP contract: register/login/profile/password rotation/logout and map authorization',async t=>{
 const f=fixture(),auth=createAuthHttp(f.store,config),server=createApi(async()=>{},async()=>({territories:[]}),{auth});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)));
 const base='http://127.0.0.1:'+server.address().port;
 const call=(path,{method='GET',body,cookie,origin=config.origin,header=true,type='application/json'}={})=>fetch(base+path,{method,headers:{...(cookie?{cookie}:{}),...(method==='GET'?{}:{origin,'content-type':type,...(header?{'x-zb-request':'1'}:{})})},...(method==='GET'?{}:{body:JSON.stringify(body||{})})});
 const post=(path,body,cookie)=>call(path,{method:'POST',body,cookie});
 const cookie=r=>r.headers.get('set-cookie').split(';')[0];
 assert.equal((await call('/api/map')).status,401);
 assert.equal((await call('/api/auth/me')).status,401);
 const reg={username:'Example_User',email:'Example@example.invalid',password:secret,role:'admin'};
 assert.equal((await call('/api/auth/register',{method:'POST',body:reg,origin:'http://evil.local'})).status,403);
 assert.equal((await call('/api/auth/register',{method:'POST',body:reg,header:false})).status,403);
 assert.equal((await call('/api/auth/register',{method:'POST',body:reg,type:'text/plain'})).status,415);
 const r=await post('/api/auth/register',reg);assert.equal(r.status,201);const first=cookie(r),user=(await r.json()).user;
 assert.equal(user.username,'example_user');assert.equal(user.role,'player');assert.equal(user.verified,false);assert.equal(user.password_hash,undefined);
 assert.ok(!f.sessions.has(first.split('=')[1]));assert.equal((await call('/api/map',{cookie:first})).status,200);
 assert.equal((await post('/api/auth/register',reg)).status,409);
 assert.equal((await post('/api/auth/login',{username:'example@example.invalid',password:secret})).status,401);
 assert.equal((await post('/api/auth/login',{username:'example_user',password:'wrong'})).status,401);
 const login=await post('/api/auth/login',{username:'example_user',password:secret});assert.equal(login.status,200);const second=cookie(login);
 const edit=await call('/api/auth/profile',{method:'PATCH',cookie:second,body:{displayName:'Nové jméno'}});assert.equal(edit.status,200);
 assert.equal((await call('/api/auth/profile',{method:'PATCH',cookie:second,body:{displayName:'test',role:'admin'}})).status,400);
 const pub=await call('/api/profile/example_user',{cookie:second});const profile=(await pub.json()).user;
 assert.equal(profile.displayName,'Nové jméno');assert.equal(profile.email,undefined);assert.equal(profile.role,undefined);assert.equal(profile.password_hash,undefined);
 const changed=await post('/api/auth/password',{currentPassword:secret,newPassword:next},second);assert.equal(changed.status,200);const third=cookie(changed);
 assert.equal((await call('/api/auth/me',{cookie:first})).status,401);assert.equal((await call('/api/auth/me',{cookie:second})).status,401);
 assert.equal((await call('/api/auth/me',{cookie:third})).status,200);
 assert.equal((await post('/api/auth/login',{username:'example_user',password:secret})).status,401);
 assert.equal((await post('/api/auth/logout',{},third)).status,200);
 assert.equal((await call('/api/auth/me',{cookie:third})).status,401);
});
