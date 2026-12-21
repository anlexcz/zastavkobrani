"use strict";
// Only the local development site has live accounts enabled in this phase.
(function(){
 const enabled=location.origin==="http://zastavkobrani.local";
 const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
 function field(label,name,type,autocomplete,extra=""){return '<label>'+esc(label)+'<input name="'+name+'" type="'+type+'" autocomplete="'+autocomplete+'" required '+extra+'></label>';}
 const link=(path,label)=>'<a href="'+path+'/">'+label+'</a>';
 const wrap=(title,body)=>'<section class="auth card stack"><div class="page-intro"><h1>'+title+'</h1><p>Lokální vývojové účty. Použij pouze testovací údaje.</p></div>'+body+'<p id="account-status" role="status" aria-live="polite"></p></section>';
 const button=label=>'<button class="primary" type="submit">'+label+'</button>';
 const form=fields=>'<form id="account-form" class="auth-fields">'+fields+'</form>';
 const password=(label,name,auto)=>field(label,name,"password",auto,'minlength="12" maxlength="128"');
 function render(page){
  if(page==="register")return wrap("Registrace",form(field("Uživatelské jméno","username","text","username",'minlength="3" maxlength="24" pattern="[a-zA-Z0-9_]{3,24}"')+field("E-mail pro obnovu","email","email","email",'maxlength="254"')+password("Heslo","password","new-password")+password("Heslo znovu","confirm","new-password")+'<small>Uživatelské jméno nelze později změnit. Heslo má alespoň 12 znaků.</small>'+button("Vytvořit účet"))+link("prihlaseni","Už máš účet? Přihlášení"));
  if(page==="login")return wrap("Přihlášení",form(field("Uživatelské jméno","username","text","username",'maxlength="24"')+field("Heslo","password","password","current-password",'maxlength="128"')+button("Přihlásit se"))+link("registrace","Nemáš účet? Registrace")+' · '+link("obnova-hesla","Zapomenuté heslo?"));
  if(page==="change-password")return wrap("Změna hesla",form(field("Současné heslo","currentPassword","password","current-password",'maxlength="128"')+password("Nové heslo","newPassword","new-password")+password("Nové heslo znovu","confirm","new-password")+button("Změnit heslo"))+link("prihlaseni","Zpět na účet"));
  if(page==="logout")return wrap("Odhlášení",form(button("Odhlásit se"))+link("prihlaseni","Zpět na účet"));
  if(page==="forgot-password")return wrap("Obnova hesla","<p>Obnova e-mailem zatím není aktivní. Kontaktní údaje jsou v testovacím prostředí neveřejné.</p>"+link("prihlaseni","Zpět k přihlášení"));
  return null;
 }
 async function request(path,method="GET",body){
  const res=await fetch("/api/auth/"+path,{method,credentials:"same-origin",cache:"no-store",...(method==="GET"?{}:{headers:{"Content-Type":"application/json","X-ZB-Request":"1"},body:JSON.stringify(body||{})})});
  const data=await res.json();if(!res.ok)throw Object.assign(Error(data.error||"account_unavailable"),{status:res.status});return data;
 }
 const statusText={invalid_credentials:"Nesprávné uživatelské jméno nebo heslo.",invalid_registration:"Zkontroluj uživatelské jméno, e-mail a délku hesla.",account_unavailable:"Účet není dostupný nebo se operace nezdařila.",authentication_required:"Přihlas se prosím znovu.",registration_disabled:"Registrace není v tomto prostředí povolena.",too_many_requests:"Příliš mnoho pokusů. Zkus to později.",invalid_profile:"Zobrazované jméno musí mít 1 až 36 znaků.",invalid_password:"Nové heslo musí mít 12 až 128 znaků."};
 function status(message){const el=document.querySelector("#account-status");if(el)el.textContent=message;}
 function err(e){status(statusText[e.message]||"Účetní služba není dostupná. Zkus to později.");}
 async function showAccount(user){
  const el=document.querySelector(".auth");if(!el)return;
  el.innerHTML='<div class="page-intro"><h1>Můj účet</h1><p>Skutečný lokální účet. Herní mapa zatím používá oddělené demo.</p></div><p>@'+esc(user.username)+'</p><form id="profile-form" class="auth-fields"><label>Zobrazované jméno<input name="displayName" autocomplete="nickname" maxlength="36" required value="'+esc(user.displayName)+'"></label>'+button("Uložit přezdívku")+'</form><p>E-mail pro obnovu: '+esc(user.email)+'</p><a class="button" href="app/">Otevřít herní demo</a>'+link("zmena-hesla","Změnit heslo")+link("odhlaseni","Odhlásit se")+'<p id="account-status" role="status" aria-live="polite"></p>';
  const formEl=el.querySelector("#profile-form");
  formEl.addEventListener("submit",async e=>{e.preventDefault();const submit=formEl.querySelector("button");submit.disabled=true;try{const data=await request("profile","PATCH",{displayName:formEl.elements.displayName.value});formEl.elements.displayName.value=data.user.displayName;status("Přezdívka uložena.");}catch(e){err(e);}finally{submit.disabled=false;}});
 }
 function wire(page){
  if(!enabled)return;
  const formEl=document.querySelector("#account-form");if(!formEl)return;
  if(page==="login")request("me").then(r=>showAccount(r.user)).catch(e=>{if(e.status!==401)err(e);});
  formEl.addEventListener("submit",async e=>{
   e.preventDefault();const values=Object.fromEntries(new FormData(formEl)),submit=formEl.querySelector("button");
   if("confirm" in values&&values.confirm!==(values.newPassword||values.password)){status("Hesla se neshodují.");return;}
   delete values.confirm;submit.disabled=true;status("");
   try{
    if(page==="login"||page==="register"){const r=await request(page,"POST",values);await showAccount(r.user);}
    else if(page==="change-password"){await request("password","POST",values);formEl.reset();status("Heslo změněno. Ostatní relace byly odhlášeny.");}
    else if(page==="logout"){await request("logout","POST",{});location.href=new URL("prihlaseni/",document.baseURI).href;}
   }catch(e){err(e);}finally{submit.disabled=false;}
  });
 }
 window.ZBLocalAuth={enabled,render,wire};
})();
