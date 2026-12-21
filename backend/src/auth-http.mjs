import {hashPassword,verifyPassword,tokenHash,newToken,normalizeUsername,validUsername,normalizeEmail,validEmail,validPassword,validDisplayName,makeRateLimiter,sessionCookie,sessionToken} from './auth-security.mjs';
const DAY=86400, lifespan=7*DAY;
const colors=['green','blue','purple','orange','red','teal'];
const fail=(status,code)=>Object.assign(Error(code),{status,code});
const own=u=>({id:u.id,username:u.username,displayName:u.display_name,email:u.email_normalized,role:u.role,verified:!!u.account_verified_at,colorKey:u.color_key});
const publicUser=u=>({id:u.id,username:u.username,displayName:u.display_name,colorKey:u.color_key});
const routes=new Map([['/api/auth/register','POST'],['/api/auth/login','POST'],['/api/auth/logout','POST'],['/api/auth/me','GET'],['/api/auth/password','POST'],['/api/auth/profile','PATCH']]);
async function jsonBody(req){
 if(String(req.headers['content-type']||'').split(';')[0].trim().toLowerCase()!=='application/json')throw fail(415,'json_required');
 const length=Number(req.headers['content-length']||0);if(length>8192)throw fail(413,'body_too_large');
 let size=0;const chunks=[];
 for await(const chunk of req){size+=chunk.length;if(size>8192)throw fail(413,'body_too_large');chunks.push(chunk);}
 try{const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));if(!body||Array.isArray(body)||typeof body!=='object')throw Error();return body;}catch{throw fail(400,'invalid_json');}
}
export function createAuthHttp(store,config){
 const rate=makeRateLimiter();
 function take(key,limit){if(!rate(key,limit))throw fail(429,'too_many_requests');}
 const getHash=req=>{const t=sessionToken(req,config);return t?tokenHash(t):null;};
 async function authorize(req){const hash=getHash(req);return hash?store.session(hash):null;}
 function issue(){const token=newToken();return {token,hash:tokenHash(token),expires:new Date(Date.now()+lifespan*1000)};}
 function acceptSession(res,user,session,send,status=200){res.setHeader('Set-Cookie',sessionCookie(config,session.token,lifespan));return send(status,{user:own(user)});}
 async function handle(req,res,send){
  const path=req.url,publicMatch=/^\/api\/profile\/([a-z0-9_]{3,24})$/.exec(path),method=routes.get(path)||(publicMatch?'GET':null);
  if(!method)return false;
  try{
   if(req.method!==method){res.setHeader('Allow',method);throw fail(405,'method_not_allowed');}
   let body;
   if(method!=='GET'){
    if(req.headers.origin!==config.origin||req.headers['x-zb-request']!=='1')throw fail(403,'invalid_origin');
    take('write-global',180);
    body=await jsonBody(req);
   }
   if(path==='/api/auth/register'){
    if(!config.registrationEnabled)throw fail(403,'registration_disabled');
    take('register-global',20);
    const username=normalizeUsername(body.username),email=normalizeEmail(body.email);
    if(!validUsername(username)||!validEmail(email)||!validPassword(body.password))throw fail(400,'invalid_registration');
    const session=issue(),passwordHash=await hashPassword(body.password),colorKey=colors[parseInt(session.hash.slice(0,2),16)%colors.length];
    try{const user=await store.register({username,email,displayName:username,passwordHash,colorKey,...session});acceptSession(res,user,session,send,201);}catch(e){if(e.code==='23505')throw fail(409,'account_unavailable');throw e;}
   }else if(path==='/api/auth/login'){
    take('login-global',100);
    const username=normalizeUsername(body.username);
    if(!validUsername(username)||typeof body.password!=='string')throw fail(401,'invalid_credentials');
    take('login:'+tokenHash(username),12);
    const user=await store.findCredentials(username);
    if(!await verifyPassword(body.password,user?.password_hash)||user?.status!=='active')throw fail(401,'invalid_credentials');
    const session=issue(),updated=await store.login({id:user.id,passwordHash:user.password_hash,...session});
    if(!updated)throw fail(401,'invalid_credentials');acceptSession(res,updated,session,send);
   }else if(path==='/api/auth/logout'){
    const hash=getHash(req);if(hash)await store.revoke(hash);
    res.setHeader('Set-Cookie',sessionCookie(config,'',0));send(200,{ok:true});
   }else{
    const user=await authorize(req);if(!user)throw fail(401,'authentication_required');
    if(path==='/api/auth/me')send(200,{user:own(user)});
    else if(publicMatch){const found=await store.publicProfile(publicMatch[1]);if(!found)throw fail(404,'profile_not_found');send(200,{user:publicUser(found)});}
    else if(path==='/api/auth/profile'){
     if(!validDisplayName(body.displayName)||Object.keys(body).some(k=>k!=='displayName'))throw fail(400,'invalid_profile');
     const updated=await store.updateProfile({id:user.id,hash:getHash(req),displayName:body.displayName.trim()});
     if(!updated)throw fail(401,'authentication_required');send(200,{user:own(updated)});
    }else if(path==='/api/auth/password'){
     take('password:'+user.id,8);
     if(!validPassword(body.newPassword)||typeof body.currentPassword!=='string')throw fail(400,'invalid_password');
     const current=await store.findCredentials(user.username);
     if(!await verifyPassword(body.currentPassword,current?.password_hash))throw fail(401,'invalid_credentials');
     const session=issue(),passwordHash=await hashPassword(body.newPassword);
     const updated=await store.changePassword({id:user.id,previousHash:current.password_hash,passwordHash,sessionHash:getHash(req),...session});
     if(!updated)throw fail(401,'authentication_required');acceptSession(res,updated,session,send);
    }
   }
  }catch(e){if(e.status&&e.code){if(e.status===429)res.setHeader('Retry-After','900');send(e.status,{error:e.code});}else{console.error('Account request failed');send(503,{error:'account_unavailable'});}}
  return true;
 }
 return {handle,authorize};
}
