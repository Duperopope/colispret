import {Archive,ArchiveRestore,ChevronRight,Pencil,Plus,Trash2} from 'lucide-react';
import {useTeamText} from './TeamLanguage';
import {useEffect,useRef,useState} from 'react';
import {cloudRPC} from './cloud.js';
import {Dialog} from './common.jsx';
import './TransportProfiles.css';

const lifecycleCopy={
 archive:{title:'Archiver le transporteur',detail:'La fiche disparaîtra des nouveaux envois. Le compte du conducteur et l’historique sont conservés.',done:'Fiche transporteur archivée.'},
 restore:{title:'Réactiver le transporteur',detail:'La fiche sera de nouveau disponible dans les nouveaux envois.',done:'Fiche transporteur réactivée.'},
 delete_unused:{title:'Supprimer la fiche inutilisée',detail:'La fiche et ses véhicules seront supprimés définitivement si aucun colis ni compte n’y est rattaché.',done:'Fiche transporteur supprimée.'}
};
const errors={
 CP_TRANSPORT_IN_USE:'Des colis sont encore en cours avec ce transporteur. La fiche reste active.',
 CP_TRANSPORT_LINKED:'La fiche a un historique de colis ou un compte lié. Elle ne peut pas être effacée. Archivez-la pour la retirer des nouveaux envois.',
 CP_TRANSPORT_STALE:'La fiche a changé. Actualisez la liste avant de réessayer.',
 site_unavailable:'Ce bureau n’est plus disponible. Rouvrez les fiches transporteurs.',
 transport_invalid:'Vérifiez les champs de la fiche.',
 profile_unavailable:'Cette fiche n’est plus disponible. Actualisez la liste.',
 vehicle_unavailable:'Ce véhicule n’est plus disponible. Actualisez la liste.',
 vehicle_duplicate:'Cet identifiant existe déjà dans ce bureau. Recherchez-le dans la liste des transporteurs.',
 carrier_unavailable:'Ce compte n’est plus disponible dans ce bureau.',
 carrier_linked:'Ce compte est déjà lié à un autre transporteur.',
};
const fullName=p=>[p.first_name,p.last_name].join(' ');
const normalize=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
const vehicleList=p=>p.vehicles??[];

export function TransportProfiles({canEdit=false,originSiteId,onManageAccounts,onChanged,onClose,returnToParcel=false,returnToExisting=false,initialProfileId='',initialMode=''}){
 const tx=useTeamText();
 const [sites,setSites]=useState(null),[site,setSite]=useState(originSiteId||'');
 const [data,setData]=useState(null),[attempt,retry]=useState(0);
 const [selected,select]=useState(initialProfileId),[query,search]=useState('');
 const [mode,setMode]=useState(canEdit&&['profile','account'].includes(initialMode)?initialMode:''),[vehicle,setVehicle]=useState(null),[account,setAccount]=useState('');
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const [lifecycle,setLifecycle]=useState(null),[lifecycleError,setLifecycleError]=useState('');
 const heading=useRef(null);
 useEffect(()=>{
  let live=true;
  async function load(){
   if(canEdit&&!sites){
    const team=await cloudRPC('cp_admin_team');
    if(!live)return;
    const offices=team.sites.filter(s=>s.active&&['agency','both'].includes(s.kind));
    setSites(offices);
    if(!offices.some(s=>s.id===site))setSite(returnToParcel?'':offices[0]?.id||'');
    return;
   }
   if(canEdit&&!site)return;
   const result=canEdit?await cloudRPC('cp_transport_directory',{p_site_id:site}):await cloudRPC('cp_dispatch_options');
   if(!Array.isArray(result?.profiles)||!Array.isArray(result?.carriers))throw new Error('Données indisponibles.');
   if(live){
    if(initialMode==='account'&&selected===initialProfileId){
     const current=result.profiles.find(p=>p.id===selected);
     const used=new Set([...result.profiles,...(result.archived_profiles||[])].filter(p=>p.id!==selected).map(p=>p.carrier_user_id));
     if(!current||!result.carriers.some(c=>!used.has(c.user_id)))setMode('');
     if(current?.carrier_user_id)setAccount(current.carrier_user_id);
    }
    setData(result);
   }
  }
  load().catch(e=>{if(live)setError(e.status===401?e.message:'Impossible de charger les transporteurs. Vérifiez votre connexion ou vos droits.');});
  return()=>{live=false};
 },[canEdit,sites,site,attempt,returnToParcel]);
 const profiles=data?.profiles??[],archived=data?.archived_profiles??[],profile=[...profiles,...archived].find(p=>p.id===selected);
 const carriers=data?.carriers??[],linked=carriers.find(c=>c.user_id===profile?.carrier_user_id);
 const used=new Set([...profiles,...archived].filter(p=>p!==profile).map(p=>p.carrier_user_id));
 const available=carriers.filter(c=>!used.has(c.user_id));
 const term=normalize(query);
 const filtered=term?profiles.filter(p=>normalize([fullName(p),p.last_name,p.first_name,p.company,p.phone,...vehicleList(p).flatMap(v=>[v.identifier,v.label])].join(' ')).includes(term)):profiles;
 function show(id='',next='',v=null){
  select(id);setMode(next);setVehicle(v);setAccount(next==='account'?profile?.carrier_user_id||'':'');setError('');setNotice('');
  heading.current?.focus();
 }
 function reload(){setData(null);setError('');retry(n=>n+1);}
 async function save(event){
  event.preventDefault();
  if(!canEdit||busy||!site)return;
  const fields=new FormData(event.currentTarget),read=name=>String(fields.get(name)||'').trim();
  setBusy(true);setError('');setNotice('');
  try{
   let id=selected;
   if(mode==='profile'){
    const result=await cloudRPC('cp_save_transport_profile',{p_site_id:site,p_id:profile?.id||null,p_first_name:read('first_name'),p_last_name:read('last_name'),p_company:read('company'),p_phone:read('phone')});
    id=result.id;
   }else if(mode==='vehicle'){
    const saved=await cloudRPC('cp_save_transport_vehicle',{p_profile_id:profile.id,p_id:vehicle?.id||null,p_identifier:read('identifier'),p_label:read('label')});
    if(!saved?.id||(vehicle?.id&&saved.id!==vehicle.id))throw Error('Enregistrement non confirmé. Vérifiez la liste avant de réessayer.');
   }else if(mode==='account'){
    await cloudRPC('cp_link_transport_account',{p_profile_id:profile.id,p_carrier_user_id:account||null});
   }
   show(id);search('');
   setNotice(mode==='vehicle'?'Véhicule enregistré.':mode==='account'?(account?'Compte lié.':'Compte dissocié.'):'Fiche enregistrée.');
   reload();
   onChanged?.();
  }catch(e){
   setError(errors[e.reason]||errors[e.code]||(e.code==='23505'&&mode==='vehicle'?errors.vehicle_duplicate:e.status===0?'Enregistrement non confirmé. Vérifiez la liste avant de réessayer.':e.message));
  }finally{setBusy(false);}
 }
 function askLifecycle(action){if(!canEdit||busy||!profile)return;setLifecycleError('');setLifecycle({action,id:profile.id,name:fullName(profile),active:profile.active!==false});}
 async function changeLifecycle(){
  if(!canEdit||busy||!site||!lifecycle)return;
  setBusy(true);setLifecycleError('');
  const target=lifecycle;
  try{
   const result=await cloudRPC('cp_admin_transport_profile_lifecycle',{p_site_id:site,p_profile_id:target.id,p_action:target.action,p_expected_active:target.active});
   if(result?.id!==target.id||result?.action!==target.action)throw Error('Changement non confirmé. Actualisez avant de réessayer.');
   setLifecycle(null);show();search('');reload();
   setNotice(lifecycleCopy[target.action].done);
   onChanged?.();
  }catch(e){setLifecycleError(errors[e.reason]||errors[e.code]||(e.status===0?'Changement non confirmé. Actualisez avant de réessayer.':e.message));}
  finally{setBusy(false);}
 }
 const title=mode==='profile'?(profile?'Modifier la fiche':'Nouveau transporteur'):mode==='vehicle'?(vehicle?'Modifier le véhicule':'Ajouter un véhicule'):mode==='account'?'Compte de connexion':profile?fullName(profile):'Transporteurs';
 const noSite=canEdit&&sites&&!site;
 return <section className="cp-fleet" aria-label={tx("Fiches transporteurs")}>
  <div className="cp-fleet-head">
   <div><h2 ref={heading} tabIndex={-1}>{tx(title)}</h2>
    {mode&&profile?<p>{fullName(profile)}</p>:profile&&(profile.company||profile.phone)?<p>{[profile.company,profile.phone].filter(Boolean).join(' · ')}</p>:null}
   </div>
   {!mode&&profile&&<button type="button" className="btn secondary" onClick={()=>show()}>{tx("Tous les transporteurs")}</button>}
   {canEdit&&data&&!mode&&!profile&&<button type="button" className="btn primary" onClick={()=>show('','profile')}><Plus size={18} aria-hidden="true"/>{tx("Créer une fiche transporteur")}</button>}
  </div>
  {canEdit&&site&&sites&&(!mode&&!profile&&sites.length>1&&!returnToParcel?
   <label className="field">{tx("Bureau de départ")}<select value={site} onChange={e=>{show();search('');setSite(e.target.value);reload();}}>{sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>:
   <small>{tx("Bureau :")+' '}{sites.find(s=>s.id===site)?.name}</small>)}
  {notice&&<p role="status">{tx(notice)}</p>}
  {noSite?<p>{tx("Ajoutez d’abord un bureau de départ actif dans la rubrique Bureaux.")}</p>:!data?
   error?<div className="cp-fleet-actions"><p role="alert">{tx(error)}</p><button className="btn secondary" type="button" onClick={reload}>{tx("Réessayer")}</button></div>:<p>{tx("Chargement des fiches…")}</p>:
   mode&&canEdit?<form key={mode} className="cp-fleet-card" autoComplete="off" onSubmit={save}>
    {mode==='profile'&&<div className="cp-fleet-grid">
     <label className="field">{tx("Prénom")}<input name="first_name" required pattern=".*\S.*" maxLength={80} defaultValue={profile?.first_name}/></label>
     <label className="field">{tx("Nom")}<input name="last_name" required pattern=".*\S.*" maxLength={80} defaultValue={profile?.last_name}/></label>
     <label className="field">{tx("Téléphone (facultatif)")}<input type="tel" name="phone" maxLength={32} defaultValue={profile?.phone}/></label>
     <label className="field">{tx("Entreprise (facultatif)")}<input name="company" maxLength={120} defaultValue={profile?.company}/></label>
    </div>}
    {mode==='vehicle'&&<><p>{tx("Cette modification met à jour la fiche. Pour un colis non enlevé, ouvre Modifier le véhicule pour reprendre ces informations.")}</p><div className="cp-fleet-grid">
     <label className="field">{tx("Identifiant du véhicule")}<input name="identifier" required pattern=".*\S.*" placeholder={tx("Immatriculation ou n° de parc")} maxLength={40} defaultValue={vehicle?.identifier}/></label>
     <label className="field">{tx("Description (facultatif)")}<input name="label" placeholder={tx("Ex. Fourgon blanc")} maxLength={80} defaultValue={vehicle?.label}/></label>
    </div></>}
    {mode==='account'&&<>
     <p>{tx("Choisissez le compte du conducteur qui effectuera les scans. Ce changement ne concerne que les prochains envois.")}</p>
     <label className="field">{tx("Compte du conducteur")}<select value={account} onChange={e=>setAccount(e.target.value)}>
      <option value="">{tx("Aucun compte")}</option>
      {profile.carrier_user_id&&!linked&&<option value={profile.carrier_user_id} disabled>{tx("Compte indisponible")}</option>}
      {available.map(c=><option value={c.user_id} key={c.user_id}>{c.operator_id}</option>)}
     </select></label>
    </>}
    {error&&<p role="alert">{tx(error)}</p>}
    <div className="cp-fleet-actions cp-fleet-form-actions">
     <button type="button" className="btn secondary" disabled={busy} onClick={()=>show(selected)}>{tx("Annuler")}</button>
     <button type="submit" className="btn primary" disabled={busy||(mode==='account'&&account===(profile.carrier_user_id||''))}>{busy?tx("Enregistrement…"):mode==='account'?(account?'Confirmer le lien':'Dissocier le compte'):tx("Enregistrer")}</button>
    </div>
   </form>:profile?<div className="cp-fleet-grid">
    <div className="cp-fleet-card">
     <h3>{tx("Véhicules")}</h3>
     {!vehicleList(profile).length&&<p>{tx("Aucun véhicule enregistré.")}</p>}
     {vehicleList(profile).map(v=><div key={v.id} className="cp-fleet-line">
      <div><strong className="cp-fleet-plate">{v.identifier}</strong>{v.label&&<small>{v.label}</small>}</div>
      {canEdit&&profile.active!==false&&<button type="button" className="btn secondary cp-op-icon" aria-label={tx("Modifier le véhicule")+' '+v.identifier} title={tx("Modifier le véhicule")} onClick={()=>show(selected,'vehicle',v)}><Pencil size={18} aria-hidden="true"/></button>}
     </div>)}
     {canEdit&&profile.active!==false&&<button type="button" className="btn primary" onClick={()=>show(selected,'vehicle')}><Plus size={18} aria-hidden="true"/>{tx("Ajouter un véhicule")}</button>}
    </div>
    {canEdit&&<div className="cp-fleet-card">
     <h3>{tx("Compte de connexion")}</h3>
     <p>{linked?'Compte lié : '+linked.operator_id:profile.carrier_user_id?tx("Compte indisponible."):tx("Aucun compte lié. Le conducteur a besoin d’un compte pour scanner les colis.")}</p>
     {profile.active!==false&&(available.length>0||profile.carrier_user_id)&&<button type="button" className="btn secondary" onClick={()=>show(selected,'account')}>{profile.carrier_user_id?tx("Gérer le lien"):tx("Lier un compte existant")}</button>}
     {onManageAccounts&&<button type="button" className="btn text" onClick={()=>onManageAccounts(site)}>{tx("Gérer les comptes conducteurs")}</button>}
    </div>}
    {canEdit&&<div className="cp-fleet-card">
     <h3>{tx("Administration de la fiche")}</h3>
     {profile.active===false&&<p>{tx("Fiche archivée : elle n’est plus proposée pour les nouveaux envois.")}</p>}
     <div className="cp-fleet-actions">
      {profile.active!==false&&<button type="button" className="btn secondary" onClick={()=>show(selected,'profile')}><Pencil size={18} aria-hidden="true"/>{tx("Modifier les coordonnées")}</button>}
      <button type="button" className="btn secondary" onClick={()=>askLifecycle(profile.active===false?'restore':'archive')}>
       {profile.active===false?<ArchiveRestore size={18} aria-hidden="true"/>:<Archive size={18} aria-hidden="true"/>}
       {tx(lifecycleCopy[profile.active===false?'restore':'archive'].title)}
      </button>
      <button type="button" className="btn secondary" onClick={()=>askLifecycle('delete_unused')}><Trash2 size={18} aria-hidden="true"/>{tx(lifecycleCopy.delete_unused.title)}</button>
     </div>
    </div>}
   </div>:profiles.length?<div className="cp-fleet-list">
    <label className="field">{tx("Rechercher un transporteur")}<input type="search" value={query} placeholder={canEdit?tx("Nom, téléphone, véhicule…"):tx("Nom, entreprise, véhicule…")} onChange={e=>search(e.target.value)}/></label>
    {!filtered.length&&<p>{tx("Aucune fiche ne correspond à la recherche.")}</p>}
    {filtered.map(p=><button type="button" className="cp-fleet-item" key={p.id} onClick={()=>show(p.id)}>
     <span dir="auto"><strong>{fullName(p)}</strong>{(p.company||p.phone)&&<small>{[p.company,p.phone].filter(Boolean).join(' · ')}</small>}
      <small>{vehicleList(p).map(v=>v.identifier).join(' · ')||tx("Aucun véhicule")}</small></span><ChevronRight size={18} aria-hidden="true" className="cp-op-chevron"/>
    </button>)}
   </div>:<p>{canEdit?tx("Aucune fiche dans ce bureau. Créez la première, puis ajoutez un véhicule."):tx("Aucune fiche dans ce bureau. Un administrateur peut en créer une.")}</p>}
  {!mode&&!profile&&canEdit&&archived.length>0&&<details className="cp-fleet-list"><summary>{tx("Transporteurs archivés")}</summary>
   {archived.map(p=><button type="button" className="cp-fleet-item" key={p.id} onClick={()=>show(p.id)}>
    <span dir="auto"><strong>{fullName(p)}</strong></span><ChevronRight size={18} aria-hidden="true" className="cp-op-chevron"/>
   </button>)}
  </details>}
  {lifecycle&&<Dialog title={tx(lifecycleCopy[lifecycle.action].title)} close={()=>{if(!busy)setLifecycle(null);}}>
   <div className="body flow">
    <strong dir="auto">{lifecycle.name}</strong><p>{tx(lifecycleCopy[lifecycle.action].detail)}</p>
    {lifecycleError&&<p role="alert">{tx(lifecycleError)}</p>}
    <div className="cp-fleet-actions">
     <button type="button" className={lifecycle.action==='delete_unused'?'btn danger':'btn primary'} disabled={busy} onClick={changeLifecycle}>{tx("Confirmer")}</button>
     <button type="button" className="btn secondary" disabled={busy} onClick={()=>setLifecycle(null)}>{tx("Annuler")}</button>
    </div>
   </div>
  </Dialog>}
  {!mode&&!profile&&<details className="cp-op-disclosure"><summary>{tx("Fiche et compte")}</summary><p>{tx("La fiche décrit le transporteur et ses véhicules. Elle ne crée aucun accès à l’application.")}</p></details>}
  {!mode&&onClose&&<div className="cp-fleet-actions"><button type="button" className="btn secondary" onClick={onClose}>{returnToExisting?tx("Retour au colis"):returnToParcel?tx("Retour au nouveau colis"):tx("Fermer")}</button></div>}
 </section>;
}
