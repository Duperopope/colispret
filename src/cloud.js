import {clearTabSession,markActivity,idleRemaining,readTabSession,saveTabSession,syncAppHistory} from './tab-session.js';
const url='https://npduxphuhsalmkmlhebs.supabase.co';
// Supabase publishable key, intended for browsers. Authorization is enforced by Postgres.
const publicKey='sb_publishable_Mm-hU9FxjTFjnX5C52C2SA_BVaWzvBx';
export const cloudConfigured=Boolean(publicKey&&url);
const allowed=new Set([
 'cp_admin_parcel_storage_options','cp_admin_move_parcel_storage',
 'cp_my_office_reserves','cp_advance_parcel_to_reserve','cp_admin_office_reserves','cp_admin_add_reserve','cp_admin_set_reserve_active','cp_admin_move_parcel_to_reserve',
 'cp_admin_parcel_removal_options','cp_admin_apply_parcel_removal','cp_admin_archived_parcels',
 'cp_parcel_management_status','cp_set_parcel_management_status',
 'cp_record_parcel_inspection','cp_correct_parcel_contact','cp_correct_parcel_dispatch','cp_parcel_status_correction','cp_correct_parcel_status',
'cp_pickup_policy_v1','cp_configure_pickup_v1','cp_confirm_pickup_release_v1','cp_admin_rename_site','cp_pricing_my_rules','cp_pricing_admin_list','cp_pricing_admin_save','cp_refresh_parcel_vehicle','cp_set_parcel_vehicle_checked','cp_admin_transport_profile_lifecycle','cp_admin_site_retirement_preview','cp_admin_parcel_destination_options','cp_admin_reassign_parcel_destination','cp_admin_parcel_operations','cp_admin_update_parcel_operations','cp_admin_held_parcels','cp_create_deposit_receipt','cp_get_deposit_receipt','cp_declaration_sites','cp_weekly_declarations','cp_add_parcel_declaration','cp_my_actor','cp_activate_my_team','cp_activate_my_agency','cp_list_parcels','cp_dispatch_options','cp_create_parcel','cp_delete_parcel_draft','cp_advance_parcel','cp_city_colors','cp_set_city_color','cp_my_admin','cp_activate_my_admin','cp_activate_my_admin_invite','cp_admin_add_site','cp_admin_enable_dual_site','cp_admin_set_site_active','cp_admin_team','cp_admin_health','cp_admin_invite','cp_admin_invite_named','cp_admin_invite_owner_named','cp_admin_invite_owner_account','cp_admin_update_operator_named','cp_admin_revoke','cp_claim_invite','cp_search_contacts','cp_save_contact','cp_delete_contact','cp_office_profiles','cp_set_office_profile','cp_admin_update_operator','cp_admin_invite_owner','cp_admin_revoke_owner','cp_page_parcels','cp_get_parcel','cp_transport_directory','cp_save_transport_profile','cp_save_transport_vehicle','cp_link_transport_account','cp_create_profile_parcel','cp_admin_assign_carrier','cp_set_parcel_vehicle']);
let current=null, pending=null, epoch=0;
let loginFactors=null; // null only after the factor check has allowed the session
const fail=(message,status,code)=>Object.assign(new Error(message),{status,code});
for(const name of ['cp_my_parcel_permissions','cp_admin_parcel_contact_permission','cp_admin_set_parcel_contact_permission'])allowed.add(name);
allowed.add('cp_admin_assign_carrier_checked');
for(const name of ['cp_link_existing_scan_account','cp_available_scan_accounts'])allowed.add(name);
allowed.add('cp_admin_update_existing_operator');
for(const name of ['cp_admin_site_archive_preview','cp_admin_delete_unused_site'])allowed.add(name);
for(const name of ['cp_office_transfer_options','cp_request_office_transfer','cp_office_transfer_queue','cp_office_transfer_receiving_options','cp_scan_office_transfer','cp_act_office_transfer'])allowed.add(name);
const messages={
 invalid_credentials:'Adresse ou mot de passe incorrect.',
 email_not_confirmed:'Confirmez votre adresse avant de vous connecter.',
 '42501':'Cette action n’est pas autorisée pour ce compte.',
 '40001':'Le colis a changé sur un autre appareil. Rechargez la liste.',
 '22023':'Vérifiez les champs ou les prérequis de cette étape.',
 'P0002':'Ce colis n’est pas accessible à votre compte.',
 mfa_verification_failed:'Code incorrect ou expiré. Réessayez avec un nouveau code.',
 mfa_challenge_expired:'Le code a expiré. Réessayez.',
 email_address_not_authorized:'Le service ne peut pas envoyer de confirmation à cette adresse. Si vous avez déjà un compte, connectez-vous. Sinon, prévenez votre responsable.',
 over_email_send_rate_limit:'Trop de demandes de confirmation. Vérifiez vos indésirables avant de réessayer plus tard.'
};
async function request(path,data,{token,expectsBody=true,method='POST'}={}){
 let response;
 try {
  response=await fetch(url+path,{method,headers:{apikey:publicKey,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:['GET','DELETE'].includes(method)?undefined:JSON.stringify(data),credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)});
 } catch {
  throw fail('Le service équipe est indisponible. Réessayez sans ressaisir le colis ailleurs.',0);
 }
 const value=await response.json().catch(()=>null);
 if(!response.ok){
  const code=value?.error_code||value?.code;
  const officeReason=path==='/rest/v1/rpc/cp_admin_set_site_active'&&typeof value?.message==='string'&&
   /^CP_SITE_(?:HAS_OPEN_PARCELS|HAS_ACTIVE_ACCOUNTS|HAS_PENDING_INVITES|HAS_LINKED_TRANSPORT|NAME_CONFLICT|NOT_FOUND|RETRY)$/.test(value.message)?value.message:null;
  const mfaCarrier=['/rest/v1/rpc/cp_admin_assign_carrier_checked','/rest/v1/rpc/cp_link_existing_scan_account'].includes(path)&&value?.message==='CP_CARRIER_MFA_REQUIRED'?'CP_CARRIER_MFA_REQUIRED':null;
  const reason=typeof value?.message==='string'&&/^(?:transport_invalid|profile_unavailable|vehicle_unavailable|vehicle_duplicate|carrier_unavailable|carrier_linked|vehicle_required|site_unavailable|assignment_unavailable)$/.test(value.message)?value.message:null;
  const parcelReason=typeof value?.message==='string'&&
   /^CP_PARCEL_(?:OPERATIONS_STALE|NOT_STORED|ON_HOLD)$/.test(value.message)?value.message:null;
  const officeArchiveReason=['/rest/v1/rpc/cp_admin_site_archive_preview','/rest/v1/rpc/cp_admin_delete_unused_site'].includes(path)&&
   typeof value?.message==='string'&&/^CP_SITE_(?:ARCHIVE_LINKED|ARCHIVE_STALE|NOT_FOUND|RETRY)$/.test(value.message)?value.message:null;
  const officeRenameReason=path==='/rest/v1/rpc/cp_admin_rename_site'&&typeof value?.message==='string'&&
   /^CP_SITE_(?:INVALID_NAME|NAME_CONFLICT|NOT_FOUND|RENAME_CONFLICT)$/.test(value.message)?value.message:null;
  const flowReason=typeof value?.message==='string'&&/^CP_(?:INSPECTION_REQUIRED|WITHDRAWAL_QR_REQUIRED)$/.test(value.message)?value.message:null;
  const removalReason=(path==='/rest/v1/rpc/cp_admin_apply_parcel_removal'||path==='/rest/v1/rpc/cp_delete_parcel_draft')&&
   typeof value?.message==='string'&&/^CP_REMOVAL_(?:STEP_UP_REQUIRED|STALE|BLOCKED)$/.test(value.message)?value.message:null;
  const operatorReason=path==='/rest/v1/rpc/cp_admin_update_existing_operator'&&typeof value?.message==='string'&&
   /^CP_ACCOUNT_(?:FLEET_LINKED|OPEN_PARCELS|PENDING_ADMIN|STALE)$/.test(value.message)?value.message:null;
  const transferReason=/^\/rest\/v1\/rpc\/cp_(?:act|request)_office_transfer$/.test(path)&&typeof value?.message==='string'&&
   /^CP_TRANSFER_(?:TARGET_UNREADY|CARRIER_UNREADY|JOURNEY_REQUIRED)$/.test(value.message)?value.message:null;
  const fleetReason=path==='/rest/v1/rpc/cp_admin_transport_profile_lifecycle'&&typeof value?.message==='string'&&/^CP_TRANSPORT_(?:STALE|LINKED|IN_USE)$/.test(value.message)?value.message:null;
  throw Object.assign(fail((parcelReason==='CP_PARCEL_ON_HOLD'?'Ce colis est mis de côté. L’enlèvement est bloqué.':null)||(reason==='vehicle_required'?'Le bureau doit renseigner le véhicule avant l’enlèvement.':null)||messages[code]||(response.status===429?'Trop de tentatives. Réessayez dans quelques minutes.':response.status===401?'Reconnectez-vous à l’espace équipe.':'Le service équipe a refusé la demande.'),response.status,code),reason||officeReason||officeArchiveReason||officeRenameReason||parcelReason||fleetReason||transferReason||operatorReason||mfaCarrier||flowReason||removalReason?{reason:reason||officeReason||officeArchiveReason||officeRenameReason||parcelReason||fleetReason||transferReason||operatorReason||mfaCarrier||flowReason||removalReason}:{});
 }
 if(expectsBody&&value===null&&path.startsWith('/auth/'))throw fail('La connexion n’a pas pu être confirmée.',502);
 return value;
}
function session(value){
 if(!value?.access_token||!value?.refresh_token||!value?.user?.id)throw fail('Connexion incomplète.',401);
 return {token:value.access_token,refresh:value.refresh_token,until:value.expires_at||Math.floor(Date.now()/1000)+(Number(value.expires_in)||3600),user:{id:value.user.id,email:value.user.email}};
}
function assurance(token){
 try{const base=token.split('.')[1].replace(/-/g,'+').replace(/_/g,'/');return JSON.parse(atob(base)).aal==='aal2'?'aal2':'aal1';}catch{return 'aal1';}
}
export function getCloudSession(){
 return current?{user:current.user,aal:assurance(current.token),...(loginFactors?.length?{mfaFactors:loginFactors}:{})}:null;
}
const saveCurrent=()=>{const saved=current;return saveTabSession(saved,()=>saved===current&&loginFactors===null);};
let restoring=null;
export function restoreCloudSession(){
 if(restoring)return restoring;
 if(current&&idleRemaining()){syncAppHistory();return Promise.resolve(getCloudSession());}
 if(current)void signOut();
 const turn=++epoch;
 restoring=(async()=>{
  const saved=await readTabSession();
  if(!saved||turn!==epoch)return null;
  current=saved;loginFactors=[]; // block all business RPCs until the server confirms the user
  try{
   const token=await liveToken();
   // Renewals rotate the refresh credential. Keep the replacement for a
   // transient /user failure, but never let it bypass the next factor check.
   if(current!==saved&&turn===epoch)await saveTabSession(current,()=>turn===epoch);
   if(turn!==epoch)return null;
   const user=await request('/auth/v1/user',undefined,{token,method:'GET'});
   if(turn!==epoch)return null;
   if(!idleRemaining()||user?.id!==saved.user.id)throw fail('Reconnectez-vous à l’espace équipe.',401);
   const factors=checkedFactors(user);
   current.user={id:user.id,email:user.email};
   loginFactors=assurance(token)==='aal2'?null:factors.filter(f=>f.status==='verified');
   if(!loginFactors?.length)loginFactors=null;
   else {clearTabSession();markActivity();}
   return turn===epoch?getCloudSession():null;
  }catch(error){
   if(turn!==epoch)return null;
   current=null;loginFactors=null;
   if([400,401,403].includes(error.status)){clearTabSession();return null;}
   throw error;
  }
 })().finally(()=>{restoring=null;});
 return restoring;
}
export async function signIn(email,password){
 clearTabSession();
 const turn=++epoch;current=null;pending=null;loginFactors=[];
 try{
  const value=await request('/auth/v1/token?grant_type=password',{email:email.trim(),password});
  if(turn!==epoch)throw fail('Cette connexion a été annulée.',401);
  current=session(value);
  if(assurance(current.token)!=='aal2'){
   const factors=await listMfaFactors();
   if(turn!==epoch)throw fail('Cette connexion a été annulée.',401);
   loginFactors=factors.filter(f=>f.status==='verified');
  }
  markActivity();
  if(!loginFactors.length){loginFactors=null;await saveCurrent();}
  if(turn!==epoch)throw fail('Cette connexion a été annulée.',401);
  return getCloudSession();
 }catch(error){
  if(turn===epoch)void signOut();
  throw error;
 }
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
  pending=request('/auth/v1/token?grant_type=refresh_token',{refresh_token:current.refresh}).then(async value=>{
   if(turn!==epoch)throw fail('Cette connexion a été fermée.',401);
   const renewed=session(value);
   if(renewed.user.id!==current.user.id||assurance(current.token)==='aal2'&&assurance(renewed.token)!=='aal2')
    throw fail('Reconnectez-vous à l’espace équipe.',401);
   current=renewed;
   if(loginFactors===null)await saveCurrent();
   if(turn!==epoch)throw fail('Cette connexion a été fermée.',401);
   return current.token;
  }).catch(e=>{if(turn===epoch&&[400,401,403].includes(e.status)){
    current=null;clearTabSession();throw fail('Reconnectez-vous à l’espace équipe.',401);
   }throw e;}).finally(()=>{if(turn===epoch)pending=null;});
 }
 return pending;
}
export async function signOut(){
 clearTabSession();
 const previous=current;epoch++;current=null;pending=null;loginFactors=null;
 if(previous)await request('/auth/v1/logout?scope=local',{}, {token:previous.token,expectsBody:false}).catch(()=>{});
}
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export async function listMfaFactors(){
 const token=await liveToken();
 const user=await request('/auth/v1/user',undefined,{token,method:'GET'});
 return checkedFactors(user);
}
function checkedFactors(user){
 if(!user?.id||user.id!==current?.user.id||(user.factors!=null&&!Array.isArray(user.factors)))
  throw fail('La configuration de la double vérification n’a pas pu être confirmée.',502);
 const factors=user.factors??[];
 if(factors.some(f=>f?.status==='verified'&&(f.factor_type!=='totp'||!uuid.test(f.id||''))))
  throw fail('L’application d’authentification de ce compte n’est pas prise en charge ici. Contactez votre responsable.',403);
 return factors.filter(f=>f?.factor_type==='totp'&&uuid.test(f.id||'')&&['verified','unverified'].includes(f.status));
}
export async function enrollMfaFactor(){
 const token=await liveToken();
 return request('/auth/v1/factors',{factor_type:'totp',issuer:'TATA GOLDEN',friendly_name:'ColisPrêt '+Date.now()},{token});
}
export async function removeMfaFactor(id){
 if(!uuid.test(id))throw fail('Facteur inconnu.',400);
 if(!(await listMfaFactors()).some(f=>f.id===id&&f.status==='unverified'))throw fail('Seule une configuration inachevée peut être retirée ici.',403);
 const token=await liveToken();
 return request('/auth/v1/factors/'+id,undefined,{token,method:'DELETE',expectsBody:false});
}
export async function verifyMfaFactor(id,code){
 if(!uuid.test(id)||!/^\d{6}$/.test(code))throw fail('Saisissez les six chiffres de l’application d’authentification.',400);
 const turn=epoch;
 if(loginFactors!==null&&!loginFactors.some(f=>f.id===id))throw fail('Application d’authentification non reconnue.',403);
 const token=await liveToken(),user=current?.user;
 if(turn!==epoch||!user)throw fail('Cette connexion a été fermée.',401);
 const path='/auth/v1/factors/'+id;
 const challenge=await request(path+'/challenge',{}, {token});
 if(!uuid.test(challenge?.id||''))throw fail('Le défi de sécurité n’a pas pu être démarré.',502);
 const response=await request(path+'/verify',{challenge_id:challenge.id,code},{token});
 if(turn!==epoch)throw fail('Cette connexion a été fermée.',401);
 if(assurance(response?.access_token)!=='aal2')throw fail('La double authentification n’a pas été confirmée.',403);
 const verified=session({...response,user:response.user||user});
 if(verified.user.id!==user.id)throw fail('La double authentification n’a pas été confirmée.',403);
 current=verified;pending=null;loginFactors=null;markActivity();await saveCurrent();
 if(turn!==epoch)throw fail('Cette connexion a été fermée.',401);
 return getCloudSession();
}
export async function cloudRPC(name,params={}){
 if(!allowed.has(name))throw fail('Action équipe inconnue.',400);
 if(loginFactors!==null)throw fail('Terminez la double vérification pour ouvrir l’espace équipe.',403);
 if(current&&!idleRemaining()){void signOut();throw fail('Reconnectez-vous à l’espace équipe.',401);}
 const token=await liveToken();
 try {return await request('/rest/v1/rpc/'+name,params,{token});}
 catch(e){if(e.status===401&&current?.token===token){current=null;epoch++;pending=null;clearTabSession();}throw e;}
}

// This endpoint never receives the signed-in operator's access token.
export function trackPublic(trackingNumber){
 return request('/rest/v1/rpc/cp_track_public',{p_tracking_number:trackingNumber});
}

// Re-authenticate with the current account through Supabase Auth only. The
// previous UI session stays active until the same user completes MFA. No
// password, TOTP or transient credential is stored in the browser or sent to
// a business RPC.
export async function beginParcelRemovalStepUp(password){
 const turn=epoch,user=current?.user,deadline=Date.now()+105000;
 const live=()=>turn===epoch&&Date.now()<deadline&&idleRemaining();
 if(!user?.email||loginFactors!==null||!idleRemaining()||assurance(current.token)!=='aal2')
  throw fail('Reconnectez-vous à l’espace administrateur.',401);
 if(typeof password!=='string'||!password)throw fail('Saisissez votre mot de passe.',400);
 let candidate=null,done=false;
 async function discard(){
  if(done)return;
  done=true;
  const temporary=candidate;candidate=null;
  if(temporary)await request('/auth/v1/logout?scope=local',{}, {token:temporary.token,expectsBody:false}).catch(()=>{});
 }
 try{
  const signingIn=request('/auth/v1/token?grant_type=password',{email:user.email,password});
  password='';
  candidate=session(await signingIn);
  if(!live()||candidate.user.id!==user.id)throw fail('L’identité du compte n’a pas pu être confirmée.',403);
  const identity=await request('/auth/v1/user',undefined,{token:candidate.token,method:'GET'});
  if(!live()||identity?.id!==user.id)throw fail('L’identité du compte n’a pas pu être confirmée.',403);
  const factors=checkedFactors(identity).filter(f=>f.status==='verified');
  if(!factors.length)throw fail('Une application d’authentification doit être configurée.',403);
  return {factors,cancel:discard,verify:async(id,code)=>{
   if(done||!live()||!candidate)throw fail('Cette confirmation n’est plus disponible.',401);
   if(!factors.some(f=>f.id===id)||!/^\d{6}$/.test(code))throw fail('Saisissez les six chiffres de l’application d’authentification.',400);
   const path='/auth/v1/factors/'+id;
   const challenge=await request(path+'/challenge',{}, {token:candidate.token});
   if(done||!live()||!candidate||!uuid.test(challenge?.id||''))throw fail('Cette confirmation n’est plus disponible.',401);
   const response=await request(path+'/verify',{challenge_id:challenge.id,code},{token:candidate.token});
   const verified=session({...response,user:response.user||candidate?.user});
   if(done||!live())throw fail('Cette confirmation n’est plus disponible.',401);
   if(verified.user.id!==user.id||assurance(verified.token)!=='aal2')
    throw fail('La double authentification n’a pas été confirmée.',403);
   // MFA can invalidate the previous Auth session. Adopt the verified session
   // so the ordinary application remains signed in under the same identity.
   done=true;candidate=null;const confirmedTurn=++epoch;
   current=verified;pending=null;loginFactors=null;markActivity();await saveCurrent();
   if(confirmedTurn!==epoch)throw fail('Cette confirmation n’est plus disponible.',401);
  }};
 }catch(error){void discard();throw error;}
}
