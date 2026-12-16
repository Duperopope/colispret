const url='https://npduxphuhsalmkmlhebs.supabase.co';
// Supabase publishable key, intended for browsers. Authorization is enforced by Postgres.
const publicKey='sb_publishable_Mm-hU9FxjTFjnX5C52C2SA_BVaWzvBx';
export const cloudConfigured=Boolean(publicKey&&url);
const allowed=new Set(['cp_my_actor','cp_activate_my_agency','cp_list_parcels','cp_dispatch_options','cp_create_parcel','cp_advance_parcel','cp_city_colors','cp_set_city_color','cp_my_admin','cp_activate_my_admin','cp_admin_add_site','cp_admin_team','cp_admin_health','cp_admin_invite','cp_admin_revoke','cp_claim_invite','cp_search_contacts','cp_save_contact','cp_delete_contact']);
let current=null, pending=null, epoch=0;
const fail=(message,status,code)=>Object.assign(new Error(message),{status,code});
const messages={
 invalid_credentials:'Adresse ou mot de passe incorrect.',
 email_not_confirmed:'Confirmez votre adresse avant de vous connecter.',
 '42501':'Cette action n’est pas autorisée pour ce compte.',
 '40001':'Le colis a changé sur un autre appareil. Rechargez la liste.',
 '22023':'Vérifiez les champs ou les prérequis de cette étape.',
 'P0002':'Ce colis n’est pas accessible à votre compte.'
};
async function request(path,data,{token,expectsBody=true}={}){
 let response;
 try {
  response=await fetch(url+path,{method:'POST',headers:{apikey:publicKey,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(data),credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
 } catch {
  throw fail('Le service équipe est indisponible. Réessayez sans ressaisir le colis ailleurs.',0);
 }
 const value=await response.json().catch(()=>null);
 if(!response.ok){
  const code=value?.error_code||value?.code;
  throw fail(messages[code]||(response.status===429?'Trop de tentatives. Réessayez dans quelques minutes.':response.status===401?'Reconnectez-vous à l’espace équipe.':'Le service équipe a refusé la demande.'),response.status,code);
 }
 if(expectsBody&&value===null&&path.startsWith('/auth/'))throw fail('La connexion n’a pas pu être confirmée.',502);
 return value;
}
function session(value){
 if(!value?.access_token||!value?.refresh_token||!value?.user?.id)throw fail('Connexion incomplète.',401);
 return {token:value.access_token,refresh:value.refresh_token,until:value.expires_at||Math.floor(Date.now()/1000)+(Number(value.expires_in)||3600),user:{id:value.user.id,email:value.user.email}};
}
export function getCloudSession(){return current?{user:current.user}:null}
export async function signIn(email,password){
 const turn=++epoch;current=null;pending=null;
 const value=await request('/auth/v1/token?grant_type=password',{email:email.trim(),password});
 if(turn!==epoch)throw fail('Cette connexion a été annulée.',401);
 current=session(value);
 return getCloudSession();
}
export async function register(email,password){
 // A confirmation redirect must not deliver reusable session credentials to a fallback URL.
 // We only need email confirmation; password login is a separate, explicit action.
 const verifier=Array.from(crypto.getRandomValues(new Uint8Array(32)), x=>x.toString(16).padStart(2,'0')).join('');
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));
 const codeChallenge=btoa(String.fromCharCode(...hash)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
 const callback='https://duperopope.github.io/colispret/';
 await request('/auth/v1/signup?redirect_to='+encodeURIComponent(callback),{email:email.trim(),password,code_challenge:codeChallenge,code_challenge_method:'s256'});
}
async function liveToken(){
 if(!current)throw fail('Connectez-vous à l’espace équipe.',401);
 if(current.until>Date.now()/1000+45)return current.token;
 if(!pending){
  const turn=epoch;
  pending=request('/auth/v1/token?grant_type=refresh_token',{refresh_token:current.refresh}).then(value=>{
   if(turn!==epoch)throw fail('Cette connexion a été fermée.',401);
   current=session(value);return current.token;
  }).catch(e=>{if(turn===epoch&&[400,401,403].includes(e.status))current=null;throw e;}).finally(()=>{if(turn===epoch)pending=null;});
 }
 return pending;
}
export async function signOut(){
 const previous=current;epoch++;current=null;pending=null;
 if(previous)await request('/auth/v1/logout?scope=local',{}, {token:previous.token,expectsBody:false}).catch(()=>{});
}
export async function cloudRPC(name,params={}){
 if(!allowed.has(name))throw fail('Action équipe inconnue.',400);
 const token=await liveToken();
 try {return await request('/rest/v1/rpc/'+name,params,{token});}
 catch(e){if(e.status===401&&current?.token===token){current=null;epoch++;pending=null;}throw e;}
}
