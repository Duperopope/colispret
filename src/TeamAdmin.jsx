import {useTeamText} from './TeamLanguage';
import {useEffect,useState} from 'react';
import {cloudRPC} from './cloud.js';
import {statuses} from './common.jsx';
import {TeamTutorial} from './TeamTutorial';
import {ParcelContactGrant} from './ParcelContactGrant.jsx';
import {TeamAccountPending,TeamAccountSetupMode} from './TeamAccountSetup.jsx';
import {ArchivedOfficeDetails} from './ArchivedOfficeDetails.jsx';
import {OfficeReservesAdmin} from './OfficeReservesAdmin.jsx';
import {OperatorAccessReview} from './OperatorAccessReview.jsx';
import './admin-grid.css';
import {Archive,ArchiveRestore,ArrowLeft,ArrowLeftRight,Building2,LayoutGrid,PackageCheck,PackagePlus,Pencil,ScanLine,ShieldCheck,Truck,UserPlus,UserRound,UserX,Users} from 'lucide-react';

const teamLink='https://duperopope.github.io/colispret/#equipe';
const roles={agency:'Employé au départ',carrier:'Conducteur (compte de scan)',depot:'Employé à l’arrivée'};
const kinds={agency:'Départ',depot:'Arrivée',both:'Départ et arrivée'};
const canUse=(site,role)=>site.active&&(site.kind==='both'||site.kind===(role==='depot'?'depot':'agency'));
const prefixes={agency:'TG',carrier:'TR',depot:'DP'};
const teamError=e=>e?.code==='23505'?'Un bureau, une affectation ou une invitation existe déjà pour cette saisie.':e?.message||'Une erreur a empêché l’opération.';
const dateTime=value=>new Date(value).toLocaleString('fr-FR');

const siteBlockers={
 CP_SITE_HAS_OPEN_PARCELS:'Ce bureau a des colis en cours. Terminez leur traitement avant de le retirer.',
 CP_SITE_HAS_ACTIVE_ACCOUNTS:'Des comptes actifs sont rattachés à ce bureau. Réaffectez-les avant de le retirer.',
 CP_SITE_HAS_PENDING_INVITES:'Des invitations sont en attente pour ce bureau. Annulez-les avant de le retirer.',
 CP_SITE_HAS_LINKED_TRANSPORT:'Déliez les comptes conducteurs des fiches transport de ce bureau avant de le retirer.',
 CP_SITE_NAME_CONFLICT:'Un bureau actif porte déjà ce nom pour le même type de trajet.',
 CP_SITE_NOT_FOUND:'Ce bureau n’est plus disponible. Actualisez la liste.',
 CP_SITE_INVALID_NAME:'Saisissez un nom de bureau entre 1 et 100 caractères.',
 CP_SITE_RENAME_CONFLICT:'Ce bureau a été renommé depuis l’ouverture de la fiche. Rouvrez la fiche pour recommencer.',
 CP_SITE_RETRY:'Le bureau est en cours de modification. Réessayez.',
};
const siteError=e=>siteBlockers[e?.reason]??(e?.code==='PGRST202'?'La gestion du retrait des bureaux n’est pas encore disponible.':teamError(e));

const officeTabs={overview:LayoutGrid,sites:Building2,carrier:Truck,people:Users,security:ShieldCheck};
function ActionIcon({icon:Icon,label,children,...props}){
 return <button type="button" className={children?'btn secondary cp-gest-action':'btn secondary cp-gest-icon'} aria-label={label} title={label} {...props}>
  <Icon size={18} aria-hidden="true"/>{children&&<span>{children}</span>}
 </button>;
}

function AccountName({value={},onChange,required=true}){
 const tx=useTeamText();
 return <div className="cp-name-pair">
  {['last_name','first_name'].map(field=><label key={field} className="field">{field==='last_name'?tx("Nom"):tx("Prénom")}
   <input autoComplete="off" maxLength={64} required={required} pattern=".*\S.*" value={value[field]??''} onChange={e=>onChange({...value,[field]:e.target.value})}/>
  </label>)}
 </div>;
}
const nameArgs=v=>({p_first_name:v.first_name.trim(),p_last_name:v.last_name.trim()});
const fullName=v=>v.first_name&&v.last_name?v.first_name+' '+v.last_name+' · ':'';

const focusAccountHeading=node=>node?.focus();
function AccountRole({value,onChange}){
 const tx=useTeamText();
 const tones={agency:{short:'Départ',icon:PackagePlus},carrier:{short:'Scan',icon:ScanLine},depot:{short:'Arrivée',icon:PackageCheck}};
 return <fieldset className="cp-account-roles">
  <legend>{tx('Fonction opérationnelle')}</legend>
  <div className="cp-account-role-list cp-role-segments">
   {Object.entries(roles).map(([id,label])=>{
    const {icon:Icon,short}=tones[id];
    return <label key={id} className="cp-account-role">
     <input className="sr-only" type="radio" name="operator-role" value={id} aria-label={tx(label)} checked={value===id} onChange={()=>onChange(id)}/>
     <Icon size={20} aria-hidden="true"/><span aria-hidden="true">{tx(short)}</span>
    </label>;
   })}
  </div>
 </fieldset>;
}

export function ClaimTeamInvite({onClaim}){
 const tx=useTeamText();
 const [token,setToken]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function submit(e){
  e.preventDefault();setBusy(true);setError('');
  try{
   const actor=await cloudRPC('cp_claim_invite',{p_token:token.trim().toLowerCase()});
   setToken('');
   await onClaim?.(actor);
  }catch(e){setError(e.code==='42501'?'Invitation expirée, déjà utilisée, révoquée ou liée à une autre adresse vérifiée.':teamError(e));}
  finally{setBusy(false);}
 }
 return <form className="flow" onSubmit={submit}>
  <h2>{tx("Activer une invitation équipe")}</h2>
  <p>{tx("Connectez-vous avec l’adresse e-mail exacte indiquée par TATA GOLDEN, après l’avoir confirmée. Collez ensuite le code reçu.")}</p>
  <label className="field"><span>{tx("Code d’invitation")}</span><input value={token} onChange={e=>setToken(e.target.value)} type="password" autoComplete="off" spellCheck={false} required maxLength={70}/></label>
  {error&&<p role="alert">{tx(error)}</p>}
  <button className="btn primary" disabled={busy||!token.trim()}>{tx("Activer mon accès")}</button>
 </form>;
}

const normalizedEmail=value=>typeof value==='string'?value.trim().toLowerCase():'';
function canInviteExistingAdmin(account,invites=[],now=Date.now()){
 const email=normalizedEmail(account?.email);
 return Boolean(account?.active&&account.role==='agency'&&!account.protected&&email&&!invites.some(item=>
  !item.claimed_at&&!item.revoked_at&&new Date(item.expires_at).getTime()>now&&normalizedEmail(item.email)===email));
}

function ExistingAdminInvite({operators,invites,busy,onInvite,initialAccountId=''}){
 const tx=useTeamText();
 const [selected,setSelected]=useState(initialAccountId),[review,setReview]=useState(Boolean(initialAccountId));
 const choices=operators.filter(o=>canInviteExistingAdmin(o,invites));
 const account=choices.find(o=>o.user_id===selected);
 return <section className="cp-setup flow" aria-label={tx('Donner les droits admin à un compte existant')}>
  <h3>{tx('Donner les droits admin à un compte existant')}</h3>
  <p>{tx('Les droits sont activés à la prochaine connexion avec le compte confirmé. La double vérification reste obligatoire. Son poste et son matricule ne changent pas.')}</p>
  {!choices.length?<p>{tx('Aucun compte actif disponible à inviter.')}</p>:<>
   <label className="field">{tx('Compte d’équipe existant')}<select value={selected} disabled={busy} onChange={event=>{setSelected(event.target.value);setReview(false);}}>
    <option value="">{tx('Choisir le compte à inviter')}</option>
    {choices.map(o=><option key={o.user_id} value={o.user_id}>{fullName(o)}{o.operator_id} · {o.email}</option>)}
   </select></label>
   {review&&account?<div className="flow">
    <strong tabIndex={-1} ref={focusAccountHeading}><bdi>{account.operator_id} · {account.email}</bdi></strong>
    <div className="row">
     <button type="button" className="btn primary" disabled={busy} onClick={()=>{setReview(false);void onInvite(account.user_id);}}>{tx('Confirmer l’invitation administrateur')}</button>
     <button type="button" className="btn secondary" disabled={busy} onClick={()=>setReview(false)}>{tx('Annuler')}</button>
    </div>
   </div>:<button type="button" className="btn secondary" disabled={!account||busy} onClick={()=>setReview(true)}>{tx('Préparer l’invitation')}</button>}
  </>}
 </section>;
}

export function TeamAdmin({admin,onClose,initialView=null,originSiteId}){
 const tx=useTeamText();
 const [person,setPerson]=useState({}),[ownerName,setOwnerName]=useState({});
 const [view,setView]=useState(initialView||'overview');
 const [team,setTeam]=useState(null),[health,setHealth]=useState(null),[busy,setBusy]=useState(true);
 const [email,setEmail]=useState(''),[role,setRole]=useState(initialView==='carrier'?'carrier':'agency'),[site,setSite]=useState(initialView==='carrier'?(originSiteId||''):''),[number,setNumber]=useState('');
 const [siteLabel,setSiteLabel]=useState(''),[siteKind,setSiteKind]=useState(initialView==='sites'?'depot':'both');
 const [adminEmail,setAdminEmail]=useState(''),[edit,setEdit]=useState(null),[dual,setDual]=useState(null);
 const [adminInviteTarget,setAdminInviteTarget]=useState('');
 const [showInvite,setShowInvite]=useState(false),[inviteSetup,setInviteSetup]=useState('new');
 const [accountQuery,setAccountQuery]=useState(''),[accountFilter,setAccountFilter]=useState(''),[accessReview,setAccessReview]=useState(null);
 const [renaming,setRenaming]=useState(null),[renameError,setRenameError]=useState('');
 const [officeLane,setOfficeLane]=useState('active'),[archiveDetails,setArchiveDetails]=useState(null);
 const [officeAction,setOfficeAction]=useState(null),[officeError,setOfficeError]=useState('');
 const [officePreview,setOfficePreview]=useState(null),[previewRetry,setPreviewRetry]=useState(0);
 useEffect(()=>{
  if(!officeAction?.active)return;
  let alive=true;
  setOfficePreview({loading:true});
  cloudRPC('cp_admin_site_retirement_preview',{p_site_id:officeAction.id}).then(result=>{
   if(!Array.isArray(result?.parcels)||result.active!==true)throw Error();
   if(alive)setOfficePreview({result});
  }).catch(()=>{if(alive)setOfficePreview({failed:true});});
  return()=>{alive=false};
 },[officeAction,previewRetry]);
 const officeBlockers=officePreview?.result;
 const officeBlocked=Boolean(officeBlockers?.parcels.length||officeBlockers?.accounts||officeBlockers?.pending_invites||officeBlockers?.linked_transport);
 function chooseOfficeAction(site){setArchiveDetails(null);setRenaming(null);setDual(null);setOfficeError('');setOfficePreview(null);setOfficeAction(site);}
 const [secret,setSecret]=useState(null),[confirm,setConfirm]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const tata=admin?.role==='tata_admin', technical=admin?.role==='dev_admin';
 const allowed=tata||technical;
 const sites=team?.sites??[], activeSites=sites.filter(s=>canUse(s,role));
 const activeInvites=(team?.invites??[]).filter(i=>!i.claimed_at&&!i.revoked_at&&new Date(i.expires_at)>Date.now());
 const mailbox=email.trim().toLowerCase();
 const sameEmail=record=>mailbox&&record.email?.trim().toLowerCase()===mailbox;
 const alreadyAttached=(team?.operators??[]).some(sameEmail);
 const alreadyInvited=activeInvites.some(sameEmail);
 const used=new Set([...(team?.operators??[]),...activeInvites].map(x=>x.operator_id));
 let nextNumber=1;
 while(used.has(prefixes[role]+'-'+String(nextNumber).padStart(4,'0')))nextNumber++;
 const suggested=String(nextNumber).padStart(4,'0');
 function operatorEditChanged(account){
  return edit?.id===account.user_id&&(
   (edit.first_name??'')!==(account.first_name??'')||(edit.last_name??'')!==(account.last_name??'')||
   edit.role!==account.role||edit.site!==account.site_id||edit.active!==account.active||edit.number!==account.operator_id.split('-')[1]
  );
 }
 function openAdminInvite(account){
  if(!technical||busy||operatorEditChanged(account)||!canInviteExistingAdmin(account,team?.admin_invites))return;
  setSecret(null);choose('security');setAdminInviteTarget(account.user_id);
 }
 function choose(next){
  setAccountQuery('');setAccountFilter('');setAccessReview(null);
  setOfficeLane('active');setArchiveDetails(null);
  setView(next);setAdminInviteTarget('');setShowInvite(false);setInviteSetup('new');setNotice('');setPerson({});setEmail('');setAdminEmail('');setOwnerName({});setError('');setConfirm(null);setEdit(null);setRenaming(null);setDual(null);setOfficeAction(null);setOfficeError('');
  if(next==='carrier'||next==='people'){
   setRole(next==='carrier'?'carrier':'agency');
   setSite(next==='carrier'?(originSiteId||''):'');setNumber('');
  }
 }
 const siteName=id=>sites.find(s=>s.id===id)?.name??'Bureau inconnu';
 useEffect(()=>{
  let changed=false;
  setTeam(null);setHealth(null);setBusy(true);setSecret(null);setConfirm(null);setError('');
  async function load(){
   try{
    if(allowed){const next=await cloudRPC('cp_admin_team');if(!changed)setTeam(next);}
    if(technical){const next=await cloudRPC('cp_admin_health');if(!changed)setHealth(next);}
   }catch(e){if(!changed)setError(teamError(e));}
   finally{if(!changed)setBusy(false);}
  }
  load();
  return ()=>{changed=true;};
 },[allowed,technical]);
 async function perform(action){
  setBusy(true);setError('');setNotice('');
  try{await action();}
  catch(e){setError(teamError(e));}
  finally{setBusy(false);}
 }
 async function invite(e){
  e.preventDefault();
  if(busy||alreadyAttached||alreadyInvited)return;
  setSecret(null);
  await perform(async()=>{
   const result=await cloudRPC('cp_admin_invite_named',{...nameArgs(person),p_email:email.trim(),p_operator_id:prefixes[role]+'-'+(number.trim()||suggested),p_role:role,p_site_id:site});
   if(typeof result?.id!=='string'||!result.id||!Number.isFinite(Date.parse(result.expires_at)))
    throw new Error('La préparation de l’accès n’a pas été confirmée. Vérifiez la liste des invitations.');
   setSecret({...result,email:email.trim(),staff:true,setup:inviteSetup});setEmail('');setNumber('');setPerson({});
   setTeam(await cloudRPC('cp_admin_team'));
  });
 }
 async function inviteAdmin(e){
  e.preventDefault();setSecret(null);
  await perform(async()=>{
   const address=adminEmail.trim();
   const result=await cloudRPC('cp_admin_invite_owner_named',{...nameArgs(ownerName),p_email:address});
   setSecret({...result,email:address});setAdminEmail('');setOwnerName({});
   setTeam(await cloudRPC('cp_admin_team'));
  });
 }
 async function inviteExistingAdmin(userId){
  if(!technical)return;
  setSecret(null);
  await perform(async()=>{
   const account=team?.operators?.find(o=>o.user_id===userId&&canInviteExistingAdmin(o,team?.admin_invites));
   if(!account)throw new Error('Le compte choisi n’est plus disponible. Actualisez la liste.');
   const result=await cloudRPC('cp_admin_invite_owner_account',{p_user_id:account.user_id});
   setSecret({...result,email:account.email.trim(),automatic:true});
   setTeam(await cloudRPC('cp_admin_team'));
  });
 }
 const normalizeAccount=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
 const operators=team?.operators??[];
 const matchingAccounts=operators.filter(a=>(view!=='carrier'||a.role==='carrier')&&
  (!accountFilter||(accountFilter==='admin'?a.protected===true:accountFilter==='inactive'?!a.active:a.role===accountFilter))&&
  normalizeAccount([a.first_name,a.last_name,a.operator_id,a.email,siteName(a.site_id)].filter(Boolean).join(' ')).includes(normalizeAccount(accountQuery)));
 function changeExistingRole(next){
  const currentOffice=sites.find(s=>s.id===edit.site);
  let suffix=edit.number;
  const taken=new Set([...operators.filter(o=>o.user_id!==edit.id),...activeInvites].map(x=>x.operator_id));
  if(taken.has(prefixes[next]+'-'+suffix)){
   let n=1;while(taken.has(prefixes[next]+'-'+String(n).padStart(4,'0')))n++;
   suffix=String(n).padStart(4,'0');
  }
  setEdit({...edit,role:next,site:currentOffice&&canUse(currentOffice,next)?edit.site:'',number:suffix});
 }
 function reviewOperator(e,account){
  e.preventDefault();if(!operatorEditChanged(account)||busy)return;
  if(edit.role!==account.role||edit.site!==account.site_id||edit.active!==account.active){setAccessReview(account);return;}
  void saveOperator(account);
 }
 async function saveOperator(account){
  setAccessReview(null);setBusy(true);setError('');setNotice('');
  try{
   const names={p_first_name:edit.first_name?.trim()||null,p_last_name:edit.last_name?.trim()||null};
   const expected={operator_id:account.operator_id,role:account.role,site_id:account.site_id,active:account.active,
     first_name:account.first_name??null,last_name:account.last_name??null};
   const operator=prefixes[edit.role]+'-'+edit.number.trim();
   const result=await cloudRPC('cp_admin_update_existing_operator',{...names,p_user_id:edit.id,p_operator_id:operator,
     p_role:edit.role,p_site_id:edit.site,p_active:edit.active,p_expected:expected});
   if(result?.user_id!==account.user_id||result.operator_id!==operator||result.role!==edit.role||
      result.site_id!==edit.site||result.active!==edit.active||result.first_name!==names.p_first_name||result.last_name!==names.p_last_name){
     throw Error('Affectation non confirmée. Actualisez les comptes avant de réessayer.');
   }
   setTeam(previous=>({...previous,operators:previous.operators.map(a=>a.user_id===account.user_id?{...a,...result}:a)}));
   setEdit(null);setAccountQuery('');setAccountFilter('');setNotice('Affectation du compte enregistrée.');
   if(view==='carrier'&&result.role!=='carrier'){setView('people');setAccountQuery('');setAccountFilter('');}
   try{setTeam(await cloudRPC('cp_admin_team'));}catch{/* Preserve the confirmed account. */}
  }catch(e){
   if(e?.code==='40001'){
    setEdit(null);
    try{setTeam(await cloudRPC('cp_admin_team'));}catch{/* New changes stay unconfirmed. */}
   }
   setError(({CP_ACCOUNT_FLEET_LINKED:'Ce compte est lié à une fiche transporteur. Dissociez-le dans Transport avant de changer son accès.',
    CP_ACCOUNT_OPEN_PARCELS:'Ce conducteur a des colis en cours. Terminez leur parcours ou réaffectez-les avant de changer son accès.',
    CP_ACCOUNT_PENDING_ADMIN:'Ce compte a une invitation administrateur en attente. Le super-administrateur doit d’abord l’annuler.',
    CP_ACCOUNT_STALE:'Ce compte a changé entre-temps. Rouvrez sa fiche avant de réessayer.'})[e?.reason]||teamError(e));
  }finally{setBusy(false);}
 }
 async function addSite(e){
  e.preventDefault();
  await perform(async()=>{
   await cloudRPC('cp_admin_add_site',{p_name:siteLabel.trim(),p_kind:siteKind});
   setSiteLabel('');setNotice('Bureau ajouté.');
   setTeam(await cloudRPC('cp_admin_team'));
  });
 }
 async function enableDual(selected){
  await perform(async()=>{
   await cloudRPC('cp_admin_enable_dual_site',{p_site_id:selected});
   setTeam(await cloudRPC('cp_admin_team'));setDual(null);
   setNotice('Ce bureau peut maintenant servir au départ et à l’arrivée. Les droits des comptes n’ont pas changé.');
  });
 }

 function beginRename(site){
  setArchiveDetails(null);setOfficeAction(null);setDual(null);setRenameError('');setNotice('');
  setRenaming({id:site.id,oldName:site.name,name:site.name});
 }
 async function renameOffice(e){
  e.preventDefault();
  if(!renaming||busy||!renaming.name.trim()||renaming.name.trim()===renaming.oldName)return;
  const {id,oldName,name}=renaming;
  setBusy(true);setError('');setRenameError('');
  try{
   const updated=await cloudRPC('cp_admin_rename_site',{p_site_id:id,p_expected_name:oldName,p_name:name.trim()});
   if(updated?.id!==id||updated.name!==name.trim())throw new Error('Le nouveau nom du bureau n’a pas été confirmé.');
   setTeam(previous=>previous&&({...previous,sites:previous.sites.map(s=>s.id===id?updated:s)}));
   setRenaming(null);setNotice('Bureau renommé.');
   try{setTeam(await cloudRPC('cp_admin_team'));}catch{/* Retain the confirmed rename. */}
  }catch(e){
   setRenameError(e?.code==='PGRST202'?'La modification du nom du bureau n’est pas encore disponible.':siteError(e));
   if(e?.reason==='CP_SITE_RENAME_CONFLICT'){
    try{setTeam(await cloudRPC('cp_admin_team'));}catch{/* Leave the attempted change visible. */}
   }
  }finally{setBusy(false);}
 }
 function officeRenameForm(id){
  if(renaming?.id!==id)return null;
  return <form className="cp-setup flow cp-account-form" onSubmit={renameOffice} aria-label={tx("Renommer le bureau")}>
   <label className="field">{tx("Nouveau nom du bureau")}<input ref={focusAccountHeading} maxLength={100} required disabled={busy} value={renaming.name} onChange={e=>setRenaming({...renaming,name:e.target.value})}/></label>
   {renameError&&<p role="alert">{tx(renameError)}</p>}
   <div className="cp-account-actions">
    <button type="button" className="btn secondary" disabled={busy} onClick={()=>setRenaming(null)}>{tx("Annuler")}</button>
    <button type="submit" className="btn primary" disabled={busy||!renaming.name.trim()||renaming.name.trim()===renaming.oldName}>{tx("Enregistrer")}</button>
   </div>
  </form>;
 }

 async function setOfficeActive(){
  if(!officeAction||busy||(officeAction.active&&(!officeBlockers||officeBlocked)))return;
  const {id,active}=officeAction;
  const nextActive=!active;
  setBusy(true);setError('');setOfficeError('');setNotice('');
  try{
   const result=await cloudRPC('cp_admin_set_site_active',{p_site_id:id,p_active:nextActive});
   if(result!==true)throw new Error('Le changement du bureau n’a pas été confirmé.');
   setTeam(previous=>previous&&({...previous,sites:previous.sites.map(s=>s.id===id?{...s,active:nextActive}:s)}));
   setOfficeAction(null);setOfficeLane(nextActive?'active':'archived');
   setNotice(nextActive?'Bureau réactivé.':'Bureau retiré. L’historique est conservé.');
   try{setTeam(await cloudRPC('cp_admin_team'));}catch{/* Confirmation reçue ; conserver le résultat affiché. */}
  }catch(e){setOfficeError(siteError(e));if(active){setOfficePreview(null);setPreviewRetry(n=>n+1);}}
  finally{setBusy(false);}
 }
 function chooseOfficeLane(lane){
  setOfficeLane(lane);setArchiveDetails(null);setRenaming(null);setDual(null);setOfficeAction(null);setOfficeError('');
 }
 async function finishOfficeDelete(id){
  setArchiveDetails(null);
  setTeam(previous=>previous&&({...previous,sites:previous.sites.filter(s=>s.id!==id)}));
  setNotice('Bureau inutilisé supprimé.');
  try{setTeam(await cloudRPC('cp_admin_team'));}catch{/* The confirmed removal remains visible. */}
 }
 async function revoke(){
  const target=confirm;
  await perform(async()=>{
   const ok=await cloudRPC(['admin','adminInvite'].includes(target.type)?'cp_admin_revoke_owner':'cp_admin_revoke',
    ['invite','adminInvite'].includes(target.type)?{p_invite_id:target.id}:{p_user_id:target.id});
   setConfirm(null);
   if(secret?.id===target.id)setSecret(null);
   setNotice(ok?'Accès retiré.':'Cet accès est déjà inactif.');
   setTeam(await cloudRPC('cp_admin_team'));
  });
 }
 return <section className="flow" data-team-admin aria-label={tx("Administration de l’équipe")}>
  <div className="cp-admin-intro">
   <ActionIcon icon={ArrowLeft} label={tx(initialView==='carrier'?"Retour au transport":initialView?"Retour au nouveau colis":"Retour aux colis")} onClick={onClose} disabled={busy}/>
   <h2>{tx(({sites:'Bureaux',carrier:'Comptes conducteurs',people:'Comptes et invitations',security:'Droits administrateur',overview:'Administration'})[view])}</h2>
   {['sites','security'].includes(view)&&<TeamTutorial key={view} topic={view==='sites'?'admin-sites':'admin-access'}/>}
  </div>
  {busy&&<p role="status">{tx("Communication avec le serveur…")}</p>}
  {notice&&<p role="status">{tx(notice)}</p>}
  {error&&<p role="alert">{tx(error)}</p>}
  {allowed&&team&&<>
   <div className="cp-admin-nav cp-admin-nav-grid" role="group" aria-label={tx("Sections d’administration")}>
     {Object.entries({overview:'Vue d’ensemble',sites:'Bureaux',carrier:'Comptes conducteurs',people:'Équipe',...(technical?{security:'Droits admin'}:{})}).map(([id,label])=>{
      const Icon=officeTabs[id];
      return <button type="button" className="btn secondary" aria-pressed={view===id} key={id} disabled={busy} onClick={()=>choose(id)}>
        <Icon size={17} aria-hidden="true"/><span>{tx(label)}</span>
      </button>;
     })}
   </div>
   {secret&&<div className="cp-setup flow" role="status">
    {secret.automatic?<>
     <strong>{tx('Accès administrateur préparé pour')+' '}<bdi dir="ltr">{secret.email}</bdi></strong>
     <p>{tx('Aucun code à envoyer. La personne se connecte avec ce compte confirmé avant le')+' '}{dateTime(secret.expires_at)}{tx('. La double vérification reste nécessaire.')}</p>
    </>:secret.staff?<TeamAccountPending key={'setup-'+secret.id} access={secret} teamLink={teamLink} expiry={dateTime(secret.expires_at)}
    />:<>
     <strong>{tx("Code à transmettre uniquement à")+' '}<bdi dir='ltr'>{secret.email}</bdi></strong>
     <p>{tx('La personne garde son compte actuel et ouvre « J’ai un code d’invitation » depuis Mon compte.')}</p>
     <p>{tx("Valable jusqu’au")+' '}{dateTime(secret.expires_at)}{tx(". Aucun e-mail n’a été envoyé. Le code ne sera plus visible après avoir quitté cet écran.")}</p>
    </>}
    {!secret.automatic&&secret.token&&<details key={secret.id} open={!secret.staff}>
     <summary>{secret.staff?tx("Code de secours à usage unique"):tx("Code administrateur")}</summary>
     {secret.staff&&<p>{tx("En cas de besoin uniquement, communiquez ce code à la personne invitée. Il ne sera plus visible après avoir quitté cet écran.")}</p>}
     <label className="field"><span>{tx("Code d’invitation à copier")}</span><input readOnly dir="ltr" value={secret.token} onFocus={e=>e.target.select()}/></label>
    </details>}
    <button className="btn secondary" type="button" onClick={()=>setSecret(null)}>{(secret.staff||secret.automatic)?tx("Fermer"):tx("Masquer le code")}</button>
   </div>}
   {view==='overview'&&<div className="cp-admin-overview">
    <div className="cp-admin-shortcuts">
     <ActionIcon icon={Building2} label={tx("Ajouter un bureau")} onClick={()=>choose('sites')} disabled={busy}>{tx("Ajouter un bureau")}</ActionIcon>
     <ActionIcon icon={UserPlus} label={tx("Ajouter un compte")} onClick={()=>{choose('people');setShowInvite(true);}} disabled={busy}>{tx("Ajouter un compte")}</ActionIcon>
     <ActionIcon icon={Users} label={tx("Gérer les comptes existants")} onClick={()=>choose('people')} disabled={busy}>{tx("Gérer les comptes existants")}</ActionIcon>
    </div>
    <dl className="cp-admin-summary">
     <div><dt>{tx("Bureaux actifs")}</dt><dd data-admin-count="sites">{sites.filter(s=>s.active).length}</dd></div>
     <div><dt>{tx("Comptes actifs")}</dt><dd data-admin-count="accounts">{(team.operators??[]).filter(o=>o.active).length}</dd></div>
     <div><dt>{tx("Invitations en attente")}</dt><dd data-admin-count="invites">{activeInvites.length}</dd></div>
    </dl>
   </div>}
   {view==='sites'&&<>
   <div className="cp-admin-nav cp-office-lanes" role="group" aria-label={tx("Listes de bureaux")}>
    <button type="button" className="btn secondary" aria-pressed={officeLane==='active'} disabled={busy} onClick={()=>chooseOfficeLane('active')}>
     <Building2 size={17} aria-hidden="true"/>{tx("Bureaux actifs")} <small aria-hidden="true">{sites.filter(s=>s.active).length}</small>
    </button>
    <button type="button" className="btn secondary" aria-pressed={officeLane==='archived'} disabled={busy} onClick={()=>chooseOfficeLane('archived')}>
     <Archive size={17} aria-hidden="true"/>{tx("Bureaux archivés")} <small aria-hidden="true">{sites.filter(s=>!s.active).length}</small>
    </button>
   </div>
   <button type="button" className="btn text" disabled={busy} onClick={()=>perform(async()=>{
    setTeam(await cloudRPC('cp_admin_team'));chooseOfficeLane(officeLane);
   })}>{tx("Actualiser la liste des bureaux")}</button>
   {officeLane==='active'&&<>
   <form className="flow" onSubmit={addSite}>
    <h3>{tx("Ajouter un bureau")}</h3>
    <label className="field"><span>{tx("Nom du bureau")}</span><input value={siteLabel} onChange={e=>setSiteLabel(e.target.value)} required maxLength={100} placeholder={tx("Ville, pays")}/></label>
    <label className="field"><span>{tx("Type de bureau")}</span><select value={siteKind} onChange={e=>setSiteKind(e.target.value)}>
      <option value="agency">{tx("Départ")}</option><option value="depot">{tx("Arrivée")}</option><option value="both">{tx("Départ et arrivée")}</option>
    </select></label>
    <button className="btn primary cp-gest-action" disabled={busy||!siteLabel.trim()}><Building2 size={18} aria-hidden="true"/>{tx("Ajouter le bureau")}</button>
   </form>
   <h3>{tx("Bureaux actifs")}</h3>
   {!sites.some(s=>s.active)?<p>{tx("Aucun bureau actif.")}</p>:<ul className="records">
    {sites.filter(s=>s.active).map(s=><li className="record cp-account-record" key={s.id}>
     <span><strong>{s.name}</strong><br/><small>{tx(s.kind==='both'?'Départ et arrivée activés':kinds[s.kind])??s.kind}</small></span>
     <div className="cp-account-actions">
      <ActionIcon icon={Pencil} label={tx("Renommer le bureau")} disabled={busy} onClick={()=>beginRename(s)}>{tx("Renommer")}</ActionIcon>
      {s.kind!=='both'&&<ActionIcon icon={ArrowLeftRight} label={tx("Activer départ et arrivée")} disabled={busy} onClick={()=>{setRenaming(null);setOfficeAction(null);setOfficeError('');setDual(s);}}>{tx('Activer départ et arrivée')}</ActionIcon>}
      {(technical||s.id===originSiteId)&&<OfficeReservesAdmin site={s} busy={busy}/>}
      <ActionIcon icon={Archive} label={tx("Retirer le bureau")} disabled={busy} onClick={()=>chooseOfficeAction(s)}>{tx('Retirer le bureau')}</ActionIcon>
     </div>
     {officeRenameForm(s.id)}
    </li>)}
   </ul>}
   </>}
   {officeLane==='archived'&&<section className="flow cp-offices-archived" aria-label={tx("Bureaux archivés")}>
    <h3>{tx("Bureaux archivés")}</h3>
    <p>{tx("Les bureaux archivés ne sont plus proposés pour les nouveaux colis. Leur historique reste consultable.")}</p>
    {!sites.some(s=>!s.active)?<p>{tx("Aucun bureau archivé.")}</p>:<ul className="records">{sites.filter(s=>!s.active).map(s=><li className="record cp-account-record" key={s.id}>
     <span><strong>{s.name}</strong> · {tx(kinds[s.kind])??s.kind}</span>
     <div className="cp-account-actions">
      <ActionIcon icon={Archive} label={tx("Voir les rattachements")} disabled={busy} onClick={()=>{
       setRenaming(null);setOfficeAction(null);setDual(null);setOfficeError('');setArchiveDetails(s);
      }}>{tx("Voir les rattachements")}</ActionIcon>
      <ActionIcon icon={Pencil} label={tx("Renommer le bureau")} disabled={busy} onClick={()=>beginRename(s)}>{tx("Renommer")}</ActionIcon>
      <ActionIcon icon={ArchiveRestore} label={tx("Réactiver le bureau")} disabled={busy} onClick={()=>chooseOfficeAction(s)}>{tx("Réactiver le bureau")}</ActionIcon>
     </div>
     {officeRenameForm(s.id)}
     {archiveDetails?.id===s.id&&<ArchivedOfficeDetails key={s.id} site={archiveDetails} allowDelete={technical}
      onClose={()=>setArchiveDetails(null)} onDeleted={finishOfficeDelete} onMutation={setBusy}/>}
    </li>)}</ul>}
   </section>}
   {officeAction&&<section className="cp-setup flow" aria-label={tx(officeAction.active?"Confirmer le retrait du bureau":"Confirmer la réactivation du bureau")}>
    <h3 tabIndex={-1} ref={focusAccountHeading}>{officeAction.name}</h3>
    <p>{tx(officeAction.active?"Le bureau ne sera plus proposé pour les nouveaux colis ou comptes. L’historique reste consultable.":"Le bureau sera de nouveau disponible dans les sélections.")}</p>
    {officeAction.active&&(!officePreview||officePreview.loading)&&<p role="status">{tx("Vérification des rattachements…")}</p>}
    {officeAction.active&&officePreview?.failed&&<p role="alert">{tx("Impossible de vérifier les rattachements. Le bureau n’a pas été modifié.")}</p>}
    {officeAction.active&&officeBlockers&&officeBlocked&&<div className="cp-office-blockers" role="status">
     <strong>{tx("Ce bureau reste actif.")}</strong>
     {!!officeBlockers.parcels.length&&<>
      <p>{tx("Colis encore rattachés au bureau")}</p>
      <ul>{officeBlockers.parcels.flatMap(row=>[['departure','Départ'],['arrival','Arrivée'],['both','Départ et arrivée']].filter(([key])=>row[key]>0).map(([key,label])=>
       <li key={row.stage+'-'+key}>{row[key]} {tx("colis")} · {tx(statuses[row.status]||"Colis")} · {tx(label)}</li>))}</ul>
      <p>{tx("Terminez leur parcours. Si la destination est erronée, vérifiez quel autre dépôt actif peut réellement recevoir le colis avant de changer son affectation. Aucun transfert automatique.")}</p>
     </>}
     {!!officeBlockers.accounts&&<p>{officeBlockers.accounts} · {tx(siteBlockers.CP_SITE_HAS_ACTIVE_ACCOUNTS)}</p>}
     {!!officeBlockers.pending_invites&&<p>{officeBlockers.pending_invites} · {tx(siteBlockers.CP_SITE_HAS_PENDING_INVITES)}</p>}
     {!!officeBlockers.linked_transport&&<p>{officeBlockers.linked_transport} · {tx(siteBlockers.CP_SITE_HAS_LINKED_TRANSPORT)}</p>}
     <button type="button" className="btn secondary" onClick={()=>{setOfficePreview(null);setPreviewRetry(n=>n+1);}}>{tx("Vérifier à nouveau")}</button>
    </div>}
    {officeAction.active&&officePreview?.failed&&<button type="button" className="btn secondary" onClick={()=>{setOfficePreview(null);setPreviewRetry(n=>n+1);}}>{tx("Vérifier à nouveau")}</button>}
    {officeError&&<p role="alert">{tx(officeError)}</p>}
    <div className="cp-account-actions">
     <button type="button" className="btn secondary" disabled={busy} onClick={()=>{setOfficeAction(null);setOfficeError('');}}>{tx("Annuler")}</button>
     <button type="button" className={officeAction.active?"btn danger":"btn primary"} disabled={busy||(officeAction.active&&(!officeBlockers||officeBlocked))} onClick={setOfficeActive}>{tx(officeAction.active?"Confirmer le retrait du bureau":"Confirmer la réactivation du bureau")}</button>
    </div>
   </section>}
   {dual&&<div className="cp-setup flow" role="group" aria-label={tx("Confirmer les fonctions du bureau")}>
    <strong>{dual.name}{' '+tx("servira au départ et à l’arrivée.")}</strong>
    <p>{tx("Les comptes déjà rattachés gardent leur rôle actuel.")}</p>
    <div className="row"><button type="button" className="btn secondary" onClick={()=>setDual(null)} disabled={busy}>{tx("Annuler")}</button>
     <button type="button" className="btn primary" onClick={()=>enableDual(dual.id)} disabled={busy}>{tx("Confirmer départ et arrivée")}</button></div>
   </div>}
   </>}
   {(view==='carrier'||view==='people')&&<>
   <div className="cp-account-actions">
    <button className="btn primary cp-gest-action" type="button" aria-expanded={showInvite} aria-controls="cp-invite-form" onClick={()=>{if(showInvite)document.getElementById('cp-create-account')?.focus();else setShowInvite(true);}}><UserPlus size={18} aria-hidden="true"/>{tx('Ajouter un compte')}</button>
   </div>
   {showInvite&&<form id="cp-invite-form" className="flow cp-account-form" onSubmit={invite}>
    <h3 id="cp-create-account" tabIndex={-1} ref={focusAccountHeading}>{view==='carrier'?tx("Inviter un conducteur"):tx("Créer un accès utilisateur")}</h3>
    <TeamAccountSetupMode value={inviteSetup} onChange={setInviteSetup}/>
    <label className="field">{tx("Lien commun à toute l’équipe")}<input readOnly dir="ltr" value={teamLink} onFocus={e=>e.target.select()}/></label>
    <AccountName value={person} onChange={setPerson}/>
    <label className="field"><span>{tx("Adresse e-mail")}</span><input type="email" autoComplete="off" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>
    {alreadyAttached&&<p role="status">{tx("Cette adresse a déjà un compte d’équipe. Utilisez Modifier l’affectation sur sa fiche.")}</p>}
    {alreadyInvited&&<p role="status">{tx("Un accès attend déjà l’activation pour cette adresse. Retrouvez-le dans les invitations récentes.")}</p>}
    {view==='people'&&<AccountRole value={role} onChange={next=>{setRole(next);setSite('');}}/>}
    <label className="field"><span>{role==='carrier'?tx("Agence de rattachement"):tx('Bureau')}</span><select value={site} required onChange={e=>setSite(e.target.value)}>
      <option value="">{tx("Choisir un bureau")}</option>{activeSites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>
    {!activeSites.length&&<div className="flow"><p>{tx("Aucun bureau actif disponible pour cette fonction.")}</p><button className="btn secondary" type="button" onClick={()=>choose('sites')}>{tx("Gérer les bureaux")}</button></div>}
    <details><summary>{tx("Choisir un autre matricule (facultatif)")}</summary>
     <label className="field"><span>{tx("Numéro de matricule")+' '}{prefixes[role]}-</span><input value={number} onChange={e=>setNumber(e.target.value)} inputMode="numeric" pattern="[0-9]{4,8}" maxLength={8} placeholder={suggested}/></label>
    </details>
    <button className="btn primary" disabled={busy||!activeSites.length||alreadyAttached||alreadyInvited}>{tx("Préparer l’accès d’équipe")}</button>
   </form>}
   </>}
   {view==='security'&&technical&&<>
    <ExistingAdminInvite key={adminInviteTarget||'manual'} initialAccountId={adminInviteTarget} operators={team.operators??[]} invites={team.admin_invites??[]} busy={busy} onInvite={inviteExistingAdmin}/>
    <form className="flow" onSubmit={inviteAdmin}>
     <h3>{tx("Inviter sans compte d’équipe")}</h3>
     <p>{tx("Cette personne pourra gérer les bureaux et les opérateurs, mais ne pourra pas nommer de propriétaire ni vous retirer l’accès. Aucun e-mail n’est envoyé automatiquement.")}</p>
     <AccountName value={ownerName} onChange={setOwnerName}/>
     <label className="field"><span>{tx("Adresse e-mail du futur administrateur")}</span><input type="email" autoComplete="off" required maxLength={254} value={adminEmail} onChange={e=>setAdminEmail(e.target.value)}/></label>
     <button className="btn secondary" disabled={busy}>{tx("Créer l’invitation administrateur")}</button>
    </form>
    <ul className="records">
     {team.admins?.map(a=><li className="record" key={a.user_id}><span>{fullName(a)}{a.email} · {a.role==='dev_admin'?tx("Propriétaire"):'TATA GOLDEN'} · {tx(a.active?'Actif':'Inactif')}</span>
      {a.active&&a.role==='tata_admin'&&<button className="btn secondary" disabled={busy} onClick={()=>setConfirm({type:'admin',id:a.user_id,label:a.email})}>{tx("Retirer les droits admin")}</button>}
     </li>)}
     {team.admin_invites?.map(i=><li className="record" key={i.id}><span>{fullName(i)}{i.email}{' '+tx("· Invitation admin ·")+' '}{i.claimed_at?tx("Utilisée"):i.revoked_at?tx("Annulée"):new Date(i.expires_at)<=Date.now()?tx("Expirée"):tx("En attente")}</span>
      {!i.claimed_at&&!i.revoked_at&&new Date(i.expires_at)>Date.now()&&<button className="btn secondary" disabled={busy} onClick={()=>setConfirm({type:'adminInvite',id:i.id,label:i.email})}>{tx("Annuler l’invitation admin")}</button>}
     </li>)}
    </ul>
   </>}
   {(view==='carrier'||view==='people')&&<>
   <h3>{view==='carrier'?tx("Comptes conducteurs enregistrés"):tx("Comptes opérateurs")}</h3>
   {view==='carrier'&&activeInvites.some(i=>i.role==='carrier')&&<p>{tx("Invitation en attente : le conducteur doit se connecter avec son adresse confirmée avant de pouvoir être associé à une fiche pour les scans.")}</p>}
   <div className="cp-account-search">
    <label className="field">{tx('Rechercher un compte')}<input type="search" value={accountQuery} disabled={!!edit||busy}
     onChange={e=>setAccountQuery(e.target.value)} placeholder={tx('Nom, matricule ou courriel')}/></label>
    {view==='people'&&<label className="field">{tx('Filtrer les comptes')}<select aria-label={tx('Filtrer les comptes')} value={accountFilter} disabled={!!edit||busy} onChange={e=>setAccountFilter(e.target.value)}>
     <option value="">{tx('Tous les comptes')}</option>
     {Object.entries(roles).map(([id,label])=><option key={id} value={id}>{tx(label)}</option>)}
     <option value="admin">{tx('Administrateurs')}</option><option value="inactive">{tx('Comptes inactifs')}</option>
    </select></label>}
   </div>
   {!matchingAccounts.length?<p>{tx(accountQuery||accountFilter?'Aucun compte ne correspond à la recherche.':view==='carrier'?'Aucun compte conducteur enregistré.':'Aucun compte opérateur.')}</p>:<ul className="records">
    {matchingAccounts.map(a=><li className="record cp-account-record cp-person-card" key={a.user_id}>
     <div className="cp-person-line">
      <span className="cp-person-avatar" aria-hidden="true"><UserRound size={20}/></span>
      <span className="cp-person-copy"><strong dir="auto">{[a.first_name,a.last_name].filter(Boolean).join(' ')||a.operator_id}</strong>
       <small><bdi>{a.operator_id}</bdi> · {tx(roles[a.role])} · {siteName(a.site_id)}</small>
       {a.email&&<small dir="ltr">{a.email}</small>}
      </span>
      {a.protected&&<small className="cp-account-admin-badge">{tx('Droits administrateur')}</small>}
      <span className={'cp-person-state'+(a.active?' is-active':'')}>{tx(a.active?'Actif':'Inactif')}</span>
     </div>
      {!a.protected&&<div className="cp-account-actions">
      <ActionIcon icon={Pencil} label={tx("Modifier l’affectation")} disabled={busy} onClick={()=>setEdit({id:a.user_id,first_name:a.first_name,last_name:a.last_name,role:a.role,site:a.site_id,active:a.active,number:a.operator_id.split('-')[1]})}>{tx("Modifier l’affectation")}</ActionIcon>
      {a.active&&<ActionIcon icon={UserX} label={tx("Retirer l’accès")} disabled={busy} onClick={()=>setConfirm({type:'account',id:a.user_id,label:a.operator_id})}>{tx("Retirer l’accès")}</ActionIcon>}
      {edit?.id!==a.user_id&&technical&&canInviteExistingAdmin(a,team?.admin_invites)&&<ActionIcon icon={ShieldCheck} label={tx('Préparer l’invitation administrateur')} disabled={busy} onClick={()=>openAdminInvite(a)}>{tx('Droits administrateur')}</ActionIcon>}
      </div>}
   {a.protected&&technical&&a.user_id!==team.admins?.find(item=>item.role==='dev_admin')?.user_id&&
    <ActionIcon icon={ShieldCheck} label={tx('Gérer les droits administrateur')} disabled={busy} onClick={()=>choose('security')}>{tx('Gérer les droits administrateur')}</ActionIcon>}
   {edit?.id===a.user_id&&<form className="flow cp-account-form" onSubmit={e=>reviewOperator(e,a)}>
    <h4 tabIndex={-1} ref={focusAccountHeading}>{tx("Modifier l’affectation")}</h4>
    {technical&&canInviteExistingAdmin(a,team?.admin_invites)&&<div className="cp-person-permissions">
     <ActionIcon icon={ShieldCheck} label={tx('Préparer l’invitation administrateur')} disabled={busy||operatorEditChanged(a)} onClick={()=>openAdminInvite(a)}>{tx('Droits administrateur')}</ActionIcon>
     {operatorEditChanged(a)&&<small>{tx('Enregistrez ou annulez vos modifications pour ouvrir les droits admin.')}</small>}
    </div>}
    {a.active&&a.role==='agency'&&!a.protected&&!team.admins?.some(member=>member.user_id===a.user_id&&member.active)&&(technical||a.site_id===originSiteId)&&
     <ParcelContactGrant key={a.user_id+':'+a.site_id} account={a} disabled={busy||operatorEditChanged(a)}/>}
    {technical&&a.active&&a.role!=='agency'&&<small>{tx('Un conducteur ou un employé à l’arrivée doit d’abord passer au rôle de départ pour recevoir des droits administrateur.')}</small>}
    <AccountName value={edit} onChange={setEdit} required={Boolean(a.first_name||a.last_name||edit.first_name?.trim()||edit.last_name?.trim())}/>
    <AccountRole value={edit.role} onChange={changeExistingRole}/>
    <label className="field"><span>{tx("Bureau")}</span><select value={edit.site} required onChange={e=>setEdit({...edit,site:e.target.value})}>
      <option value="">{tx("Choisir un bureau")}</option>{sites.filter(s=>canUse(s,edit.role)).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>
    <label className="field"><span>{tx("Numéro de matricule")+' '}{prefixes[edit.role]}-</span><input value={edit.number} onChange={e=>setEdit({...edit,number:e.target.value})} required inputMode="numeric" pattern="[0-9]{4,8}" maxLength={8}/></label>
    <label><input type="checkbox" checked={edit.active} onChange={e=>setEdit({...edit,active:e.target.checked})}/>{' '+tx("Accès opérateur actif")}</label>
    <div className="cp-account-actions"><button type="button" className="btn secondary" onClick={()=>setEdit(null)}>{tx("Annuler")}</button><button className="btn primary" disabled={busy||!operatorEditChanged(a)}>{tx("Enregistrer")}</button></div>
   </form>}
    </li>)}
   </ul>}
   <h3>{tx("Invitations récentes")}</h3>
   {!(team.invites??[]).some(i=>view!=='carrier'||i.role==='carrier')?<p>{tx("Aucune invitation.")}</p>:<ul className="records">
    {team.invites.filter(i=>view!=='carrier'||i.role==='carrier').map(i=>{
     const status=i.claimed_at?'Utilisée':i.revoked_at?'Annulée':new Date(i.expires_at)<=Date.now()?'Expirée':'En attente';
     return <li className="record cp-account-record" key={i.id}><span>{fullName(i)}{i.email} · {i.operator_id} · {siteName(i.site_id)} · {tx(status)}</span>
      {status==='En attente'&&<button className="btn secondary" disabled={busy} onClick={()=>setConfirm({type:'invite',id:i.id,label:i.email})}>{tx("Annuler l’invitation")}</button>}
     </li>;
    })}
   </ul>}
   </>}
   {accessReview&&edit&&<OperatorAccessReview account={accessReview} edit={edit} roleLabel={roles} busy={busy}
    previousOffice={siteName(accessReview.site_id)} nextOffice={siteName(edit.site)}
    onCancel={()=>setAccessReview(null)} onConfirm={()=>void saveOperator(accessReview)}/>}
   {view==='security'&&<details>
    <summary>{tx("Historique administratif récent")}</summary>
    {team.audit?.length?<ul className="records">{team.audit.map(l=>{
     const adminUser=team.admins?.find(a=>a.user_id===l.actor_id);
     const op=team.operators?.find(a=>a.user_id===l.actor_id);
     const areas={actors:'Compte opérateur',sites:'Bureau',team_invites:'Invitation équipe',admin_invites:'Invitation administrateur',team_admins:'Compte administrateur',parcel_contact_grants:'Droits sur les colis'};
     return <li className="record" key={l.id}><span>{dateTime(l.at)} · {tx(areas[l.resource])??l.resource} · {tx(l.details?.revoked?'Annulation':l.details?.claimed?'Activation':l.action==='insert'?'Création':'Modification')} · {adminUser?.email??op?.operator_id??l.actor_id??tx("Configuration serveur")}</span></li>;
    })}</ul>:<p>{tx("Aucune modification enregistrée.")}</p>}
   </details>}
   {confirm&&<section aria-label={tx("Confirmation du retrait")} className="flow">
    <p>{['invite','adminInvite'].includes(confirm.type)?tx("Annuler l’invitation pour"):confirm.type==='admin'?tx("Retirer les droits administrateur de"):tx("Désactiver l’accès de")} <strong>{confirm.label}</strong> ?</p>
    {confirm.type==='account'&&<p>{tx("Cette personne ne pourra plus traiter les colis, y compris ceux déjà affectés. Les traces restent conservées.")}</p>}
    <div className="row"><button className="btn secondary" disabled={busy} onClick={()=>setConfirm(null)}>{tx("Retour")}</button><button className="btn danger" disabled={busy} onClick={revoke}>{tx("Confirmer le retrait")}</button></div>
   </section>}
  </>}
 </section>;
}
