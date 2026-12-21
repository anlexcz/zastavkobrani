// Local-only end-to-end account test through Apache. Creates one clearly named test account.
// Passwords/tokens are ephemeral, never printed. This does not touch real user accounts.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
const origin='http://zastavkobrani.local';
const username='zbtest_'+randomBytes(6).toString('hex'),email=username+'@example.invalid';
const password=randomBytes(24).toString('base64url'),nextPassword=randomBytes(24).toString('base64url');
const checks=[];
async function call(path,{method='GET',data,cookie,requestOrigin=origin,csrf=true}={}){
 const response=await fetch(origin+path,{method,signal:AbortSignal.timeout(30000),headers:{...(cookie?{cookie}:{}),...(method==='GET'?{}:{origin:requestOrigin,'Content-Type':'application/json',...(csrf?{'X-ZB-Request':'1'}:{})})},...(method==='GET'?{}:{body:JSON.stringify(data||{})})});
 let body;try{body=await response.json();}catch{body={error:'non_json_response'};}
 return {status:response.status,body,setCookie:response.headers.get('set-cookie')};
}
function expect(r,code){assert.equal(r.status,code,'HTTP '+r.status+' ('+(r.body.error||'no error code')+'), expected '+code);}
const post=(path,data,cookie)=>call('/api/auth/'+path,{method:'POST',data,cookie});
const cookie=r=>{assert.ok(r.setCookie?.includes('HttpOnly'));assert.ok(r.setCookie.includes('SameSite=Strict'));assert.ok(!r.setCookie.includes('; Secure'));return r.setCookie.split(';')[0];};
async function check(name,run){await run();checks.push({name,ok:true});}
let first,second,third;
try{
 await check('Anonymous session rejected',async()=>expect(await call('/api/auth/me'),401));
 await check('CSRF checks',async()=>{
  expect(await call('/api/auth/register',{method:'POST',data:{username,email,password},requestOrigin:'http://evil.invalid'}),403);
  expect(await call('/api/auth/register',{method:'POST',data:{username,email,password},csrf:false}),403);
 });
 await check('Registration and initial session',async()=>{
  const r=await post('register',{username,email,password});expect(r,201);first=cookie(r);
  assert.equal(r.body.user.username,username);assert.equal(r.body.user.displayName,username);
  assert.equal(r.body.user.role,'player');assert.equal(r.body.user.verified,false);assert.equal(r.body.user.passwordHash,undefined);
  expect(await call('/api/auth/me',{cookie:first}),200);
 });
 await check('Duplicate and wrong credentials rejected',async()=>{
  expect(await post('register',{username,email,password}),409);
  expect(await post('login',{username,password:'wrong password'}),401);
  expect(await post('login',{username:email,password}),401);
 });
 await check('Login and private/public profile',async()=>{
  const r=await post('login',{username,password});expect(r,200);second=cookie(r);
  const updated=await call('/api/auth/profile',{method:'PATCH',cookie:second,data:{displayName:'Testovací účet'}});expect(updated,200);
  assert.equal(updated.body.user.displayName,'Testovací účet');
  const pub=await call('/api/profile/'+username,{cookie:second});expect(pub,200);assert.equal(pub.body.user.email,undefined);assert.equal(pub.body.user.role,undefined);
  expect(await call('/api/profile/'+username),401);
  expect(await call('/api/auth/profile',{method:'PATCH',cookie:second,data:{displayName:'test',role:'admin'}}),400);
 });
 await check('Password change revokes old sessions',async()=>{
  const r=await post('password',{currentPassword:password,newPassword:nextPassword},second);expect(r,200);third=cookie(r);
  expect(await call('/api/auth/me',{cookie:first}),401);expect(await call('/api/auth/me',{cookie:second}),401);
  expect(await call('/api/auth/me',{cookie:third}),200);
  expect(await post('login',{username,password}),401);
 });
 await check('Logout revokes session',async()=>{
  expect(await post('logout',{},third),200);expect(await call('/api/auth/me',{cookie:third}),401);
 });
 console.log(JSON.stringify({username,checks,errors:[]},null,2));
}catch(e){console.error(JSON.stringify({username,checks,error:e.message},null,2));process.exitCode=1;}
finally{for(const c of [first,second,third].filter(Boolean)){try{await post('logout',{},c);}catch{}}}
