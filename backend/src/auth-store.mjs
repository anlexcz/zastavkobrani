const fields='id,username,display_name,email_normalized,role,status,account_verified_at,color_key,avatar_object_key';
const qualified=fields.split(',').map(k=>'u.'+k).join(',');
export function createAuthStore(pool){
 const one=async(db,sql,args)=>(await db.query(sql,args)).rows[0]||null;
 async function transaction(fn){
  const c=await pool.connect();try{await c.query('BEGIN');const value=await fn(c);await c.query('COMMIT');return value;}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}
 }
 async function issue(db,userId,hash,expires){
  await db.query('INSERT INTO auth_sessions(user_id,session_token_hash,expires_at) VALUES($1,$2,$3)',[userId,hash,expires]);
 }
 return {
  findCredentials:username=>one(pool,'SELECT '+fields+',password_hash FROM users WHERE username=$1',[username]),
  register:({username,email,displayName,passwordHash,colorKey,hash,expires})=>transaction(async c=>{
   const user=await one(c,'INSERT INTO users(username,email_normalized,display_name,password_hash,color_key,last_login_at) VALUES($1,$2,$3,$4,$5,now()) RETURNING '+fields,[username,email,displayName,passwordHash,colorKey]);
   await issue(c,user.id,hash,expires);return user;
  }),
  login:({id,passwordHash,hash,expires})=>transaction(async c=>{
   const user=await one(c,"UPDATE users SET last_login_at=now() WHERE id=$1 AND status='active' AND password_hash=$2 RETURNING "+fields,[id,passwordHash]);
   if(!user)return null;
   await issue(c,user.id,hash,expires);return user;
  }),
  session:hash=>one(pool,"SELECT "+qualified+" FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.session_token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND u.status='active'",[hash]),
  revoke:hash=>pool.query('UPDATE auth_sessions SET revoked_at=now() WHERE session_token_hash=$1 AND revoked_at IS NULL',[hash]),
  updateProfile:({id,hash,displayName})=>one(pool,"UPDATE users u SET display_name=$3 WHERE u.id=$1 AND u.status='active' AND EXISTS(SELECT 1 FROM auth_sessions s WHERE s.user_id=u.id AND s.session_token_hash=$2 AND s.revoked_at IS NULL AND s.expires_at>now()) RETURNING "+fields,[id,hash,displayName]),
  changePassword:({id,previousHash,passwordHash,sessionHash,hash,expires})=>transaction(async c=>{
   const user=await one(c,"UPDATE users u SET password_hash=$3 WHERE u.id=$1 AND u.password_hash=$2 AND u.status='active' AND EXISTS(SELECT 1 FROM auth_sessions s WHERE s.user_id=u.id AND s.session_token_hash=$4 AND s.revoked_at IS NULL AND s.expires_at>now()) RETURNING "+fields,[id,previousHash,passwordHash,sessionHash]);
   if(!user)return null;
   await c.query('UPDATE auth_sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',[id]);
   await issue(c,id,hash,expires);return user;
  }),
  publicProfile:username=>one(pool,"SELECT id,username,display_name,color_key,avatar_object_key FROM users WHERE username=$1 AND status='active'",[username])
 };
}
