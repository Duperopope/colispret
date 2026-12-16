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
 const [secret,setSecret]=useState(null),[confirm,setConfirm]=useState(null),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const tata=admin?.role==='tata_admin', technical=admin?.role==='dev_admin';
 const sites=team?.sites??[], activeSites=sites.filter(s=>s.active&&s.kind===(role==='depot'?'depot':'agency'));
 const siteName=id=>sites.find(s=>s.id===id)?.name??'Bureau inconnu';
 useEffect(()=>{
  let changed=false;
  setTeam(null);setHealth(null);setBusy(true);setSecret(null);setConfirm(null);setError('');
  async function load(){
   try{
    if(tata){const next=await cloudRPC('cp_admin_team');if(!changed)setTeam(next);}
    if(technical){const next=await cloudRPC('cp_admin_health');if(!changed)setHealth(next);}
   }catch(e){if(!changed)setError(teamError(e));}
   finally{if(!changed)setBusy(false);}
  }
  load();
  return ()=>{changed=true;};
 },[tata,technical]);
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
   const ok=await cloudRPC('cp_admin_revoke',target.type==='invite'?{p_invite_id:target.id}:{p_user_id:target.id});
   setConfirm(null);
   if(target.type==='invite'&&secret?.id===target.id)setSecret(null);
   setNotice(ok?'Accès retiré.':'Cet accès est déjà inactif.');
   setTeam(await cloudRPC('cp_admin_team'));
  });
 }
 return <section className="flow" aria-label="Administration de l’équipe">
  <div className="row cp-connected-top"><h2>{tata?'Administration TATA GOLDEN':'Administration technique'}</h2><button className="btn secondary" onClick={onClose}>Retour</button></div>
  {busy&&<p role="status">Communication avec le serveur…</p>}
  {notice&&<p role="status">{notice}</p>}
  {error&&<p role="alert">{error}</p>}
  {technical&&health&&<p>Service en ligne. Version de la base : {health.schema_version}. Le rôle technique seul ne permet pas de consulter les colis ni de gérer l’équipe.</p>}
  {tata&&team&&<>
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
   {secret&&<div className="flow">
    <strong>Code à transmettre uniquement à {secret.email}</strong>
    <p>Valable jusqu’au {dateTime(secret.expires_at)}. Le code ne sera plus visible après avoir quitté cet écran.</p>
    <label className="field"><span>Code d’invitation à copier</span><input readOnly value={secret.token} onFocus={e=>e.target.select()}/></label>
    <button className="btn secondary" type="button" onClick={()=>setSecret(null)}>Masquer le code</button>
   </div>}
   <h3>Comptes opérateurs</h3>
   {!team.operators?.length?<p>Aucun compte opérateur.</p>:<ul className="records">
    {team.operators.map(a=><li className="record" key={a.user_id}><span>{a.operator_id} · {roles[a.role]} · {siteName(a.site_id)} · {a.active?'Actif':'Inactif'}</span>
      {a.active&&<button className="btn secondary" disabled={busy} onClick={()=>setConfirm({type:'account',id:a.user_id,label:a.operator_id})}>Retirer l’accès</button>}
    </li>)}
   </ul>}
   <h3>Invitations récentes</h3>
   {!team.invites?.length?<p>Aucune invitation.</p>:<ul className="records">
    {team.invites.map(i=>{
     const status=i.claimed_at?'Utilisée':i.revoked_at?'Annulée':new Date(i.expires_at)<=Date.now()?'Expirée':'En attente';
     return <li className="record" key={i.id}><span>{i.email} · {i.operator_id} · {siteName(i.site_id)} · {status}</span>
      {status==='En attente'&&<button className="btn secondary" disabled={busy} onClick={()=>setConfirm({type:'invite',id:i.id,label:i.email})}>Annuler l’invitation</button>}
     </li>;
    })}
   </ul>}
   {confirm&&<section aria-label="Confirmation du retrait" className="flow">
    <p>{confirm.type==='invite'?'Annuler l’invitation pour':'Désactiver l’accès de'} <strong>{confirm.label}</strong> ?</p>
    {confirm.type==='account'&&<p>Cette personne ne pourra plus traiter les colis, y compris ceux déjà affectés. Les traces restent conservées.</p>}
    <div className="row"><button className="btn secondary" disabled={busy} onClick={()=>setConfirm(null)}>Retour</button><button className="btn danger" disabled={busy} onClick={revoke}>Confirmer le retrait</button></div>
   </section>}
  </>}
 </section>;
}
