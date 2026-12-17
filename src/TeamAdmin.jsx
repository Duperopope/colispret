import {useEffect,useState} from 'react';
import {cloudRPC} from './cloud.js';

const teamLink='https://duperopope.github.io/colispret/#equipe';
const roles={agency:'Employé au départ',carrier:'Conducteur (compte de scan)',depot:'Employé à l’arrivée'};
const kinds={agency:'Départ',depot:'Arrivée',both:'Départ et arrivée'};
const canUse=(site,role)=>site.active&&(site.kind==='both'||site.kind===(role==='depot'?'depot':'agency'));
const prefixes={agency:'TG',carrier:'TR',depot:'DP'};
const teamError=e=>e?.code==='23505'?'Un bureau, une affectation ou une invitation existe déjà pour cette saisie.':e?.message||'Une erreur a empêché l’opération.';
const dateTime=value=>new Date(value).toLocaleString('fr-FR');

function AccountName({value={},onChange}){
 return <div className="cp-name-pair">
  {['last_name','first_name'].map(field=><label key={field} className="field">{field==='last_name'?'Nom':'Prénom'}
   <input autoComplete="off" maxLength={64} required pattern=".*\S.*" value={value[field]??''} onChange={e=>onChange({...value,[field]:e.target.value})}/>
  </label>)}
 </div>;
}
const nameArgs=v=>({p_first_name:v.first_name.trim(),p_last_name:v.last_name.trim()});
const fullName=v=>v.first_name&&v.last_name?v.first_name+' '+v.last_name+' · ':'';

export function ClaimTeamInvite({onClaim}){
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
  <h2>Activer une invitation équipe</h2>
  <p>Connectez-vous avec l’adresse e-mail exacte indiquée par TATA GOLDEN, après l’avoir confirmée. Collez ensuite le code reçu.</p>
  <label className="field"><span>Code d’invitation</span><input value={token} onChange={e=>setToken(e.target.value)} type="password" autoComplete="off" spellCheck={false} required maxLength={70}/></label>
  {error&&<p role="alert">{error}</p>}
  <button className="btn primary" disabled={busy||!token.trim()}>Activer mon accès</button>
 </form>;
}

export function TeamAdmin({admin,onClose,initialView=null,originSiteId}){
 const [person,setPerson]=useState({}),[ownerName,setOwnerName]=useState({});
 const [view,setView]=useState(initialView||'overview');
 const [team,setTeam]=useState(null),[health,setHealth]=useState(null),[busy,setBusy]=useState(true);
 const [email,setEmail]=useState(''),[role,setRole]=useState(initialView==='carrier'?'carrier':'agency'),[site,setSite]=useState(initialView==='carrier'?(originSiteId||''):''),[number,setNumber]=useState('');
 const [siteLabel,setSiteLabel]=useState(''),[siteKind,setSiteKind]=useState(initialView==='sites'?'depot':'both');
 const [adminEmail,setAdminEmail]=useState(''),[edit,setEdit]=useState(null),[dual,setDual]=useState(null);
 const [secret,setSecret]=useState(null),[confirm,setConfirm]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const tata=admin?.role==='tata_admin', technical=admin?.role==='dev_admin';
 const allowed=tata||technical;
 const sites=team?.sites??[], activeSites=sites.filter(s=>canUse(s,role));
 const activeInvites=(team?.invites??[]).filter(i=>!i.claimed_at&&!i.revoked_at&&new Date(i.expires_at)>Date.now());
 const used=new Set([...(team?.operators??[]),...activeInvites].map(x=>x.operator_id));
 let nextNumber=1;
 while(used.has(prefixes[role]+'-'+String(nextNumber).padStart(4,'0')))nextNumber++;
 const suggested=String(nextNumber).padStart(4,'0');
 function choose(next){
  setView(next);setNotice('');setPerson({});setEmail('');setAdminEmail('');setOwnerName({});setError('');setConfirm(null);setEdit(null);setDual(null);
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
  e.preventDefault();setSecret(null);
  await perform(async()=>{
   const result=await cloudRPC('cp_admin_invite_named',{...nameArgs(person),p_email:email.trim(),p_operator_id:prefixes[role]+'-'+(number.trim()||suggested),p_role:role,p_site_id:site});
   setSecret({...result,email:email.trim(),staff:true});setEmail('');setNumber('');setPerson({});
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
 async function saveOperator(e){
  e.preventDefault();
  await perform(async()=>{
   const ok=await cloudRPC('cp_admin_update_operator_named',{...nameArgs(edit),p_user_id:edit.id,p_operator_id:prefixes[edit.role]+'-'+edit.number.trim(),p_role:edit.role,p_site_id:edit.site,p_active:edit.active});
   if(!ok)throw new Error('Ce compte n’existe plus.');
   setEdit(null);setNotice('Affectation du compte enregistrée.');
   setTeam(await cloudRPC('cp_admin_team'));
  });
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
 return <section className="flow" aria-label="Administration de l’équipe">
  <div className="cp-admin-intro">
   <div><h2>{({sites:'Bureaux',carrier:'Comptes conducteurs',people:'Équipe et invitations',security:'Droits administrateur',overview:'Administration'})[view]}</h2>
    <p>Préparez vos bureaux et les accès de l’équipe.</p></div>
   <button className="btn secondary" onClick={onClose} disabled={busy}>{initialView==='carrier'?'Retour au transport':initialView?'Retour au nouveau colis':'Retour aux colis'}</button>
  </div>
  {busy&&<p role="status">Communication avec le serveur…</p>}
  {notice&&<p role="status">{notice}</p>}
  {error&&<p role="alert">{error}</p>}
  {allowed&&team&&<>
   <div className="cp-admin-nav" role="group" aria-label="Sections d’administration">
     {Object.entries({overview:'Vue d’ensemble',sites:'Bureaux',carrier:'Comptes conducteurs',people:'Équipe',...(technical?{security:'Droits admin'}:{})}).map(([id,label])=><button type="button" className="btn secondary" aria-pressed={view===id} key={id} onClick={()=>choose(id)}>{label}</button>)}
   </div>
   {secret&&<div className="cp-setup flow" role="status">
    {secret.staff?<>
     <strong>Accès préparé pour {secret.email}</strong>
     <p>La personne doit se connecter avec cette adresse confirmée avant le {dateTime(secret.expires_at)}. Si elle est déjà connectée, elle peut choisir « Vérifier mon accès ». Aucun code à transmettre ni e-mail d’invitation à attendre.</p>
    </>:<>
     <strong>Code à transmettre uniquement à {secret.email}</strong>
     <p>Valable jusqu’au {dateTime(secret.expires_at)}. Aucun e-mail n’a été envoyé. Le code ne sera plus visible après avoir quitté cet écran.</p>
    </>}
    <details key={secret.id} open={!secret.staff}>
     <summary>{secret.staff?'Code de secours à usage unique':'Code administrateur'}</summary>
     {secret.staff&&<p>En cas de besoin uniquement, communiquez ce code à la personne invitée. Il ne sera plus visible après avoir quitté cet écran.</p>}
     <label className="field"><span>Code d’invitation à copier</span><input readOnly value={secret.token} onFocus={e=>e.target.select()}/></label>
    </details>
    <button className="btn secondary" type="button" onClick={()=>setSecret(null)}>{secret.staff?'Fermer':'Masquer le code'}</button>
   </div>}
   {view==='overview'&&<div className="cp-admin-home">
    <button type="button" className="cp-admin-tile" onClick={()=>choose('sites')}><strong>Bureaux</strong><span>Créer et consulter les points de départ et d’arrivée.</span></button>
    <button type="button" className="cp-admin-tile" onClick={()=>choose('carrier')}><strong>Comptes conducteurs</strong><span>Donner l’accès au scan à un conducteur. Les fiches et les véhicules se gèrent dans Transport.</span></button>
    <button type="button" className="cp-admin-tile" onClick={()=>choose('people')}><strong>Équipe</strong><span>Donner des accès aux employés et gérer les invitations.</span></button>
   </div>}
   {view==='sites'&&<>
   <form className="flow" onSubmit={addSite}>
    <h3>Ajouter un bureau</h3>
    <label className="field"><span>Nom du bureau</span><input value={siteLabel} onChange={e=>setSiteLabel(e.target.value)} required maxLength={100} placeholder="Ville, pays"/></label>
    <label className="field"><span>Type de bureau</span><select value={siteKind} onChange={e=>setSiteKind(e.target.value)}>
      <option value="agency">Départ</option><option value="depot">Arrivée</option><option value="both">Départ et arrivée</option>
    </select></label>
    <button className="btn secondary" disabled={busy||!siteLabel.trim()}>Ajouter le bureau</button>
   </form>
   <h3>Bureaux existants</h3>
   {!sites.length?<p>Aucun bureau.</p>:<ul className="records">{sites.map(s=><li className="record" key={s.id}>
    <span><strong>{s.name}</strong> · {kinds[s.kind]??s.kind}{!s.active?' · Inactif':''}</span>
    {s.active&&s.kind!=='both'&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>setDual(s)}>Activer départ et arrivée</button>}
   </li>)}</ul>}
   {dual&&<div className="cp-setup flow" role="group" aria-label="Confirmer les fonctions du bureau">
    <strong>{dual.name} servira au départ et à l’arrivée.</strong>
    <p>Les comptes déjà rattachés gardent leur rôle actuel.</p>
    <div className="row"><button type="button" className="btn secondary" onClick={()=>setDual(null)} disabled={busy}>Annuler</button>
     <button type="button" className="btn primary" onClick={()=>enableDual(dual.id)} disabled={busy}>Confirmer départ et arrivée</button></div>
   </div>}
   </>}
   {(view==='carrier'||view==='people')&&<><form className="flow" onSubmit={invite}>
    <h3>{view==='carrier'?'Inviter un conducteur':'Inviter un membre de l’équipe'}</h3>
    <p>Vérifiez bien l’adresse : son titulaire pourra accéder au bureau choisi dès sa connexion. L’invitation n’envoie pas d’e-mail. Seuls les nouveaux inscrits doivent confirmer leur adresse.</p>
    <label className="field">Lien commun à toute l’équipe<input readOnly value={teamLink} onFocus={e=>e.target.select()}/></label>
    <AccountName value={person} onChange={setPerson}/>
    <label className="field"><span>Adresse e-mail</span><input type="email" autoComplete="off" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>
    {view==='people'&&<label className="field"><span>Fonction</span><select value={role} onChange={e=>{setRole(e.target.value);setSite('');}}>
     {Object.entries(roles).map(([id,label])=><option key={id} value={id}>{label}</option>)}
    </select></label>}
    <label className="field"><span>{role==='carrier'?'Agence de rattachement':'Bureau'}</span><select value={site} required onChange={e=>setSite(e.target.value)}>
      <option value="">Choisir un bureau</option>{activeSites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>
    {!activeSites.length&&<p>Aucun bureau actif disponible pour cette fonction.</p>}
    <details><summary>Choisir un autre matricule (facultatif)</summary>
     <label className="field"><span>Numéro de matricule {prefixes[role]}-</span><input value={number} onChange={e=>setNumber(e.target.value)} inputMode="numeric" pattern="[0-9]{4,8}" maxLength={8} placeholder={suggested}/></label>
    </details>
    <button className="btn primary" disabled={busy||!activeSites.length}>Créer l’invitation</button>
   </form>
   </>}
   {view==='security'&&technical&&<>
    <form className="flow" onSubmit={inviteAdmin}>
     <h3>Nommer un administrateur TATA GOLDEN</h3>
     <p>Cette personne pourra gérer les bureaux et les opérateurs, mais ne pourra pas nommer de propriétaire ni vous retirer l’accès. Aucun e-mail n’est envoyé automatiquement.</p>
     <AccountName value={ownerName} onChange={setOwnerName}/>
     <label className="field"><span>Adresse e-mail du futur administrateur</span><input type="email" autoComplete="off" required maxLength={254} value={adminEmail} onChange={e=>setAdminEmail(e.target.value)}/></label>
     <button className="btn secondary" disabled={busy}>Créer l’invitation administrateur</button>
    </form>
    <ul className="records">
     {team.admins?.map(a=><li className="record" key={a.user_id}><span>{fullName(a)}{a.email} · {a.role==='dev_admin'?'Propriétaire':'TATA GOLDEN'} · {a.active?'Actif':'Inactif'}</span>
      {a.active&&a.role==='tata_admin'&&<button className="btn secondary" disabled={busy} onClick={()=>setConfirm({type:'admin',id:a.user_id,label:a.email})}>Retirer les droits admin</button>}
     </li>)}
     {team.admin_invites?.map(i=><li className="record" key={i.id}><span>{fullName(i)}{i.email} · Invitation admin · {i.claimed_at?'Utilisée':i.revoked_at?'Annulée':new Date(i.expires_at)<=Date.now()?'Expirée':'En attente'}</span>
      {!i.claimed_at&&!i.revoked_at&&new Date(i.expires_at)>Date.now()&&<button className="btn secondary" disabled={busy} onClick={()=>setConfirm({type:'adminInvite',id:i.id,label:i.email})}>Annuler l’invitation admin</button>}
     </li>)}
    </ul>
   </>}
   {(view==='carrier'||view==='people')&&<>
   <h3>{view==='carrier'?'Comptes conducteurs enregistrés':'Comptes opérateurs'}</h3>
   {view==='carrier'&&activeInvites.some(i=>i.role==='carrier')&&<p>Invitation en attente : le conducteur doit se connecter avec son adresse confirmée avant de pouvoir être associé à une fiche pour les scans.</p>}
   {!(team.operators??[]).some(a=>view!=='carrier'||a.role==='carrier')?<p>{view==='carrier'?'Aucun compte conducteur enregistré.':'Aucun compte opérateur.'}</p>:<ul className="records">
    {team.operators.filter(a=>view!=='carrier'||a.role==='carrier').map(a=><li className="record" key={a.user_id}><span>{fullName(a)}{a.operator_id} · {roles[a.role]} · {siteName(a.site_id)} · {a.active?'Actif':'Inactif'}{a.email?' · '+a.email:''}</span>
      {!a.protected&&<button className="btn secondary" disabled={busy} onClick={()=>setEdit({id:a.user_id,first_name:a.first_name,last_name:a.last_name,role:a.role,site:a.site_id,active:a.active,number:a.operator_id.split('-')[1]})}>Modifier l’affectation</button>}
      {a.active&&!a.protected&&<button className="btn secondary" disabled={busy} onClick={()=>setConfirm({type:'account',id:a.user_id,label:a.operator_id})}>Retirer l’accès</button>}
    </li>)}
   </ul>}
   {edit&&<form className="flow" onSubmit={saveOperator}>
    <h3>Modifier l’affectation</h3>
    <AccountName value={edit} onChange={setEdit}/>
    <label className="field"><span>Fonction</span><select value={edit.role} onChange={e=>setEdit({...edit,role:e.target.value,site:''})}>
     {Object.entries(roles).map(([id,label])=><option key={id} value={id}>{label}</option>)}
    </select></label>
    <label className="field"><span>Bureau</span><select value={edit.site} required onChange={e=>setEdit({...edit,site:e.target.value})}>
      <option value="">Choisir un bureau</option>{sites.filter(s=>canUse(s,edit.role)).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>
    <label className="field"><span>Numéro de matricule {prefixes[edit.role]}-</span><input value={edit.number} onChange={e=>setEdit({...edit,number:e.target.value})} required inputMode="numeric" pattern="[0-9]{4,8}" maxLength={8}/></label>
    <label><input type="checkbox" checked={edit.active} onChange={e=>setEdit({...edit,active:e.target.checked})}/> Accès opérateur actif</label>
    <div className="row"><button type="button" className="btn secondary" onClick={()=>setEdit(null)}>Annuler</button><button className="btn primary" disabled={busy}>Enregistrer</button></div>
   </form>}
   <h3>Invitations récentes</h3>
   {!(team.invites??[]).some(i=>view!=='carrier'||i.role==='carrier')?<p>Aucune invitation.</p>:<ul className="records">
    {team.invites.filter(i=>view!=='carrier'||i.role==='carrier').map(i=>{
     const status=i.claimed_at?'Utilisée':i.revoked_at?'Annulée':new Date(i.expires_at)<=Date.now()?'Expirée':'En attente';
     return <li className="record" key={i.id}><span>{fullName(i)}{i.email} · {i.operator_id} · {siteName(i.site_id)} · {status}</span>
      {status==='En attente'&&<button className="btn secondary" disabled={busy} onClick={()=>setConfirm({type:'invite',id:i.id,label:i.email})}>Annuler l’invitation</button>}
     </li>;
    })}
   </ul>}
   </>}
   {view==='security'&&<details>
    <summary>Historique administratif récent</summary>
    {team.audit?.length?<ul className="records">{team.audit.map(l=>{
     const adminUser=team.admins?.find(a=>a.user_id===l.actor_id);
     const op=team.operators?.find(a=>a.user_id===l.actor_id);
     const areas={actors:'Compte opérateur',sites:'Bureau',team_invites:'Invitation équipe',admin_invites:'Invitation administrateur',team_admins:'Compte administrateur'};
     return <li className="record" key={l.id}><span>{dateTime(l.at)} · {areas[l.resource]??l.resource} · {l.details?.revoked?'Annulation':l.details?.claimed?'Activation':l.action==='insert'?'Création':'Modification'} · {adminUser?.email??op?.operator_id??l.actor_id??'Configuration serveur'}</span></li>;
    })}</ul>:<p>Aucune modification enregistrée.</p>}
   </details>}
   {confirm&&<section aria-label="Confirmation du retrait" className="flow">
    <p>{['invite','adminInvite'].includes(confirm.type)?'Annuler l’invitation pour':confirm.type==='admin'?'Retirer les droits administrateur de':'Désactiver l’accès de'} <strong>{confirm.label}</strong> ?</p>
    {confirm.type==='account'&&<p>Cette personne ne pourra plus traiter les colis, y compris ceux déjà affectés. Les traces restent conservées.</p>}
    <div className="row"><button className="btn secondary" disabled={busy} onClick={()=>setConfirm(null)}>Retour</button><button className="btn danger" disabled={busy} onClick={revoke}>Confirmer le retrait</button></div>
   </section>}
  </>}
 </section>;
}
