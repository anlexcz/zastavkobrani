import {randomBytes,scrypt as rawScrypt,createHash,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
const scrypt=promisify(rawScrypt);
const options={N:32768,r:8,p:3,maxmem:64*1024*1024};
const format='scrypt-v1';
export const tokenHash=token=>createHash('sha256').update(token).digest('hex');
export const newToken=()=>randomBytes(32).toString('base64url');
export const isToken=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{43}$/.test(v);
export const normalizeUsername=v=>typeof v==='string'?v.trim().toLowerCase():'';
export const validUsername=v=>/^[a-z0-9_]{3,24}$/.test(v);
export const normalizeEmail=v=>typeof v==='string'?v.trim().toLowerCase():'';
export const validEmail=v=>typeof v==='string'&&v.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
export const validPassword=v=>typeof v==='string'&&v.length>=12&&v.length<=128&&Buffer.byteLength(v)<=512;
export const validDisplayName=v=>typeof v==='string'&&v.trim().length>=1&&v.trim().length<=36&&!/[\x00-\x1f\x7f]/.test(v);
let active=0;
async function derive(password,salt){
 if(active>=4)throw Object.assign(Error('Password service busy'),{status:429,code:'too_many_requests'});
 active++;try{return await scrypt(password,salt,32,options);}finally{active--;}
}
export async function hashPassword(password){
 if(!validPassword(password))throw Error('Invalid password');
 const salt=randomBytes(16),hash=await derive(password,salt);
 return format+'$'+salt.toString('base64url')+'$'+hash.toString('base64url');
}
const fakeHash=format+'$'+Buffer.alloc(16).toString('base64url')+'$'+Buffer.alloc(32).toString('base64url');
export async function verifyPassword(password,encoded){
 if(typeof password!=='string'||password.length>128||Buffer.byteLength(password)>512)return false;
 const valid=typeof encoded==='string'&&/^scrypt-v1\$[A-Za-z0-9_-]{22}\$[A-Za-z0-9_-]{43}$/.test(encoded);
 const [,salt,digest]=(valid?encoded:fakeHash).split('$');
 const actual=await derive(password,Buffer.from(salt,'base64url'));
 return timingSafeEqual(actual,Buffer.from(digest,'base64url'))&&valid;
}
export function makeRateLimiter({windowMs=15*60*1000,maxKeys=5000,now=Date.now}={}){
 const hits=new Map();
 return (key,limit)=>{
  const t=now();
  for(const [k,v] of hits)if(v.until<=t)hits.delete(k);
  let entry=hits.get(key);
  if(!entry){if(hits.size>=maxKeys)return false;entry={count:0,until:t+windowMs};hits.set(key,entry);}
  if(entry.count>=limit)return false;
  entry.count++;return true;
 };
}
export function cookieName(config){return config.secureCookie?'__Host-zb_session':'zb_session';}
export function sessionCookie(config,token,maxAge){
 return cookieName(config)+'='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+maxAge+(config.secureCookie?'; Secure':'');
}
export function sessionToken(req,config){
 const values=String(req.headers.cookie||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(cookieName(config)+'='));
 if(values.length!==1)return null;
 const token=values[0].slice(cookieName(config).length+1);
 return isToken(token)?token:null;
}
