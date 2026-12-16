import {useEffect,useState} from 'react';
import {cloudRPC} from './cloud.js';

const roles={agency:'Employé agence',carrier:'Transporteur',depot:'Employé dépôt'};
const prefixes={agency:'TG',carrier:'TR',depot:'DP'};
const teamError=e=>e?.code==='23505'?'Un bureau, une affectation ou une invitation existe déjà pour cette saisie.':e?.message||'Une erreur a empêché l’opération.';
const dateTime=value=>new Date(value).toLocaleString('fr-FR');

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

export function TeamAdmin({admin,onClose}){
 const [team,setTeam]=useState(null),[health,setHealth]=useState(null),[busy,setBusy]=useState(true);
 const [email,setEmail]=useState(''),[role,setRole]=useState('agency'),[site,setSite]=useState(''),[number,setNumber]=useState('');
 const [siteLabel,setSiteLabel]=useState(''),[siteKind,setSiteKind]=useState('agency');
 const [adminEmail,setAdminEmail]=useState(''),[edit,setEdit]=useState(null);
 const [secret,setSecret]=useState(null),[confirm,setConfirm]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const tata=admin?.role==='tata_admin', technical=admin?.role==='dev_admin';
 const allowed=tata||technical;
 const sites=team?.sites??[], activeSites=sites.filter(s=>s.active&&s.kind===(role==='depot'?'depot':'agency'));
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
   const result=await cloudRPC('cp_admin_invite',{p_email:email.trim(),p_operator_id:prefixes[role]+'-'+number.trim(),p_role:role,p_site_id:site});
   setSecret({...result,email:email.trim()});setEmail('');setNumber('');
   setTeam(await cloudRPC('cp_admin_team'));
  });
 }
 async function inviteAdmin(e){
  e.preventDefault();setSecret(null);
  await perform(async()=>{
   const address=adminEmail.trim();
   const result=await cloudRPC('cp_admin_invite_owner',{p_email:address});
   setSecret({...result,email:address});setAdminEmail('');
   setTeam(await cloudRPC('cp_admin_team'));
  });
 }
 async function saveOperator(e){
  e.preventDefault();
  await perform(async()=>{
   const ok=await cloudRPC('cp_admin_update_operator',{p_user_id:edit.id,p_operator_id:prefixes[edit.role]+'-'+edit.number.trim(),p_role:edit.role,p_site_id:edit.site,p_active:edit.active});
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
  <div className="row cp-connected-top"><h2>{tata?'Administration TATA GOLDEN':'Administration propriétaire'}</h2><button className="btn secondary" onClick={onClose}>Retour</button></div>
  {busy&&<p role="status">Communication avec le serveur…</p>}
  {notice&&<p role="status">{notice}</p>}
  {error&&<p role="alert">{error}</p>}
  {technical&&health&&<p>Service en ligne. Version de la base : {health.schema_version}. Ce rôle gère l’équipe, les bureaux et les accès. Les opérations sur les colis restent réservées aux comptes opérateurs affectés.</p>}
  {allowed&&team&&<>
   <form className="flow" onSubmit={addSite}>
    <h3>Ajouter un bureau</h3>
    <label className="field"><span>Nom du bureau</span><input value={siteLabel} onChange={e=>setSiteLabel(e.target.value)} required maxLength={100} placeholder="Ville, pays"/></label>
    <label className="field"><span>Type de bureau</span><select value={siteKind} onChange={e=>setSiteKind(e.target.value)}>
      <option value="agency">Agence de départ</option><option value="depot">Dépôt de réception</option>
    </select></label>
    <button className="btn secondary" disabled={busy||!siteLabel.trim()}>Ajouter le bureau</button>
   </form>
   <form className="flow" onSubmit={invite}>
    <h3>Inviter un membre de l’équipe</h3>
    <p>L’invitation n’envoie pas d’e-mail. Partagez le code une seule fois avec la personne concernée, qui choisit elle-même son mot de passe.</p>
    <label className="field"><span>Adresse e-mail</span><input type="email" autoComplete="off" required maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <label className="field"><span>Fonction</span><select value={role} onChange={e=>{setRole(e.target.value);setSite('');}}>
     {Object.entries(roles).map(([id,label])=><option key={id} value={id}>{label}</option>)}
    </select></label>
    <label className="field"><span>{role==='carrier'?'Agence de rattachement':'Bureau'}</span><select value={site} required onChange={e=>setSite(e.target.value)}>
      <option value="">Choisir un bureau</option>{activeSites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>
    {!activeSites.length&&<p>Aucun bureau actif disponible pour cette fonction.</p>}
    <label className="field"><span>Numéro de matricule {prefixes[role]}-</span><input value={number} onChange={e=>setNumber(e.target.value)} inputMode="numeric" pattern="[0-9]{4,8}" maxLength={8} required placeholder="0001"/></label>
    <button className="btn primary" disabled={busy||!activeSites.length}>Créer une invitation</button>
   </form>
   {technical&&<>
    <form className="flow" onSubmit={inviteAdmin}>
     <h3>Nommer un administrateur TATA GOLDEN</h3>
     <p>Cette personne pourra gérer les bureaux et les opérateurs, mais ne pourra pas nommer de propriétaire ni vous retirer l’accès. Aucun e-mail n’est envoyé automatiquement.</p>
     <label className="field"><span>Adresse e-mail du futur administrateur</span><input type="email" autoComplete="off" required maxLength={254} value={adminEmail} onChange={e=>setAdminEmail(e.target.value)}/></label>
     <button className="btn secondary" disabled={busy}>Créer l’invitation administrateur</button>
    </form>
    <ul className="records">
     {team.admins?.map(a=><li className="record" key={a.user_id}><span>{a.email} · {a.role==='dev_admin'?'Propriétaire':'TATA GOLDEN'} · {a.active?'Actif':'Inactif'}</span>
      {a.active&&a.role==='tata_admin'&&<button className="btn secondary" disabled={busy} onClick={()=>setConfirm({type:'admin',id:a.user_id,label:a.email})}>Retirer les droits admin</button>}
     </li>)}
     {team.admin_invites?.map(i=><li className="record" key={i.id}><span>{i.email} · Invitation admin · {i.claimed_at?'Utilisée':i.revoked_at?'Annulée':new Date(i.expires_at)<=Date.now()?'Expirée':'En attente'}</span>
      {!i.claimed_at&&!i.revoked_at&&new Date(i.expires_at)>Date.now()&&<button className="btn secondary" disabled={busy} onClick={()=>setConfirm({type:'adminInvite',id:i.id,label:i.email})}>Annuler l’invitation admin</button>}
     </li>)}
    </ul>
   </>}
   {secret&&<div className="flow">
    <strong>Code à transmettre uniquement à {secret.email}</strong>
    <p>Valable jusqu’au {dateTime(secret.expires_at)}. Le code ne sera plus visible après avoir quitté cet écran.</p>
    <label className="field"><span>Code d’invitation à copier</span><input readOnly value={secret.token} onFocus={e=>e.target.select()}/></label>
    <button className="btn secondary" type="button" onClick={()=>setSecret(null)}>Masquer le code</button>
   </div>}
   <h3>Comptes opérateurs</h3>
   {!team.operators?.length?<p>Aucun compte opérateur.</p>:<ul className="records">
    {team.operators.map(a=><li className="record" key={a.user_id}><span>{a.operator_id} · {roles[a.role]} · {siteName(a.site_id)} · {a.active?'Actif':'Inactif'}{a.email?' · '+a.email:''}</span>
      {!a.protected&&<button className="btn secondary" disabled={busy} onClick={()=>setEdit({id:a.user_id,role:a.role,site:a.site_id,active:a.active,number:a.operator_id.split('-')[1]})}>Modifier l’affectation</button>}
      {a.active&&!a.protected&&<button className="btn secondary" disabled={busy} onClick={()=>setConfirm({type:'account',id:a.user_id,label:a.operator_id})}>Retirer l’accès</button>}
    </li>)}
   </ul>}
   {edit&&<form className="flow" onSubmit={saveOperator}>
    <h3>Modifier l’affectation</h3>
    <label className="field"><span>Fonction</span><select value={edit.role} onChange={e=>setEdit({...edit,role:e.target.value,site:''})}>
     {Object.entries(roles).map(([id,label])=><option key={id} value={id}>{label}</option>)}
    </select></label>
    <label className="field"><span>Bureau</span><select value={edit.site} required onChange={e=>setEdit({...edit,site:e.target.value})}>
      <option value="">Choisir un bureau</option>{sites.filter(s=>s.active&&s.kind===(edit.role==='depot'?'depot':'agency')).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
    </select></label>
    <label className="field"><span>Numéro de matricule {prefixes[edit.role]}-</span><input value={edit.number} onChange={e=>setEdit({...edit,number:e.target.value})} required inputMode="numeric" pattern="[0-9]{4,8}" maxLength={8}/></label>
    <label><input type="checkbox" checked={edit.active} onChange={e=>setEdit({...edit,active:e.target.checked})}/> Accès opérateur actif</label>
    <div className="row"><button type="button" className="btn secondary" onClick={()=>setEdit(null)}>Annuler</button><button className="btn primary" disabled={busy}>Enregistrer</button></div>
   </form>}
   <h3>Invitations récentes</h3>
   {!team.invites?.length?<p>Aucune invitation.</p>:<ul className="records">
    {team.invites.map(i=>{
     const status=i.claimed_at?'Utilisée':i.revoked_at?'Annulée':new Date(i.expires_at)<=Date.now()?'Expirée':'En attente';
     return <li className="record" key={i.id}><span>{i.email} · {i.operator_id} · {siteName(i.site_id)} · {status}</span>
      {status==='En attente'&&<button className="btn secondary" disabled={busy} onClick={()=>setConfirm({type:'invite',id:i.id,label:i.email})}>Annuler l’invitation</button>}
     </li>;
    })}
   </ul>}
   <details>
    <summary>Historique administratif récent</summary>
    {team.audit?.length?<ul className="records">{team.audit.map(l=>{
     const adminUser=team.admins?.find(a=>a.user_id===l.actor_id);
     const op=team.operators?.find(a=>a.user_id===l.actor_id);
     const areas={actors:'Compte opérateur',sites:'Bureau',team_invites:'Invitation équipe',admin_invites:'Invitation administrateur',team_admins:'Compte administrateur'};
     return <li className="record" key={l.id}><span>{dateTime(l.at)} · {areas[l.resource]??l.resource} · {l.details?.revoked?'Annulation':l.details?.claimed?'Activation':l.action==='insert'?'Création':'Modification'} · {adminUser?.email??op?.operator_id??l.actor_id??'Configuration serveur'}</span></li>;
    })}</ul>:<p>Aucune modification enregistrée.</p>}
   </details>
   {confirm&&<section aria-label="Confirmation du retrait" className="flow">
    <p>{['invite','adminInvite'].includes(confirm.type)?'Annuler l’invitation pour':confirm.type==='admin'?'Retirer les droits administrateur de':'Désactiver l’accès de'} <strong>{confirm.label}</strong> ?</p>
    {confirm.type==='account'&&<p>Cette personne ne pourra plus traiter les colis, y compris ceux déjà affectés. Les traces restent conservées.</p>}
    <div className="row"><button className="btn secondary" disabled={busy} onClick={()=>setConfirm(null)}>Retour</button><button className="btn danger" disabled={busy} onClick={revoke}>Confirmer le retrait</button></div>
   </section>}
  </>}
 </section>;
}
