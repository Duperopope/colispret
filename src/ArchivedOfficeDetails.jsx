import {useEffect,useRef,useState} from 'react';
import {Archive,Trash2} from 'lucide-react';
import {cloudRPC} from './cloud.js';
import {useTeamText} from './TeamLanguage';

const labels={
 'cp_private.parcels':'Colis', 'cp_private.events':'Scans et passages', 'cp_private.parcel_event_replays':'Scans corrigés', 'cp_private.actors':'Comptes rattachés',
 'cp_private.team_invites':'Invitations', 'cp_private.agency_invitations':'Anciennes invitations',
 'cp_private.office_profiles':'Coordonnées du bureau', 'cp_private.contacts':'Clients',
 'cp_private.transport_profiles':'Fiches transporteurs', 'cp_private.parcel_declarations':'Objets signalés',
 'cp_private.deposit_receipts':'Bons de dépôt', 'cp_private.pickup_clearances':'Autorisations d’enlèvement',
 'cp_private.tariff_rules':'Tarifs', 'cp_private.parcel_status_corrections':'Corrections de statut',
 'cp_private.parcel_contact_grants':'Droits sur les colis', operational_audit:'Journal des opérations'
};
const problems={
 CP_SITE_ARCHIVE_LINKED:'Des rattachements existent maintenant. Aucun bureau n’a été supprimé.',
 CP_SITE_ARCHIVE_STALE:'Ce bureau a changé entre-temps. Actualisez avant de réessayer.',
 CP_SITE_NOT_FOUND:'Ce bureau n’est plus disponible. Actualisez la liste.',
 CP_SITE_RETRY:'Le bureau est en cours de modification. Vérifiez à nouveau.'
};
const isPreview=(data,site)=>data?.site_id===site.id&&typeof data.name==='string'&&
 ['agency','depot','both'].includes(data.kind)&&/^\d+$/.test(data.revision||'')&&
 typeof data.can_delete==='boolean'&&data.dependencies&&typeof data.dependencies==='object'&&
 !Array.isArray(data.dependencies)&&Object.values(data.dependencies).every(n=>Number.isSafeInteger(n)&&n>0);

export function ArchivedOfficeDetails({site,allowDelete,onClose,onDeleted,onMutation}){
 const tx=useTeamText(),focus=useRef(null),inFlight=useRef(false);
 const [data,setData]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState(false),[reload,recheck]=useState(0);
 useEffect(()=>{
  let attached=true;
  focus.current?.focus();
  cloudRPC('cp_admin_site_archive_preview',{p_site_id:site.id}).then(result=>{
   if(!isPreview(result,site))throw Error();
   if(attached)setData(result);
  }).catch(e=>{if(attached)setError(problems[e?.reason]||'Impossible de vérifier les rattachements. Aucun bureau n’a été supprimé.');});
  return()=>{attached=false;};
 },[site.id,reload]);
 function retry(){setConfirm(false);setError('');setData(null);recheck(n=>n+1);}
 async function remove(){
  if(!data?.can_delete||!allowDelete||Object.keys(data.dependencies).length!==0||!confirm||inFlight.current||busy||error)return;
  inFlight.current=true;setBusy(true);onMutation?.(true);
  try{
   const result=await cloudRPC('cp_admin_delete_unused_site',{p_site_id:data.site_id,p_expected_revision:data.revision,p_expected_name:data.name});
   if(result?.id!==data.site_id||result.deleted!==true)throw Error();
   await onDeleted(result.id);
  }catch(e){
   setConfirm(false);
   setError(problems[e?.reason]||(e?.status===403?'Seul le super-administrateur peut supprimer un bureau.':'Suppression non confirmée. Actualisez la liste avant de réessayer.'));
  }finally{inFlight.current=false;setBusy(false);onMutation?.(false);}
 }
 const entries=Object.entries(data?.dependencies||{}),known=entries.filter(([key])=>Object.hasOwn(labels,key)),other=entries.filter(([key])=>!Object.hasOwn(labels,key)).reduce((acc,[,n])=>acc+n,0);
 return <section className="cp-setup flow cp-office-archive-details" aria-label={tx('Détail du bureau archivé')} aria-busy={busy}>
  <h3 ref={focus} tabIndex={-1}><Archive size={19} aria-hidden="true"/> {data?.name||site.name}</h3>
  {!data&&!error&&<p role="status">{tx('Vérification des rattachements…')}</p>}
  {data&&!error&&(entries.length?<div className="cp-office-blockers">
   <strong>{tx('Ce bureau doit rester dans les archives.')}</strong>
   <ul>{known.map(([key,n])=><li key={key}>{tx(labels[key])} : {n}</li>)}{other>0&&<li>{tx('Autres rattachements')} : {other}</li>}</ul>
  </div>:<p>{tx('Aucun rattachement trouvé pour ce bureau archivé.')}</p>)}
  {error&&<p role="alert">{tx(error)}</p>}
  {confirm&&!error&&<div className="cp-office-blockers" role="group" aria-label={tx('Confirmer la suppression du bureau')}>
   <strong>{data.name}</strong>
   <p>{tx('Cette suppression est définitive. Le journal d’administration est conservé.')}</p>
   <button type="button" className="btn danger" disabled={busy} onClick={remove}>{tx('Confirmer la suppression définitive')}</button>
  </div>}
  <div className="cp-account-actions">
   {data?.can_delete&&allowDelete&&!entries.length&&!confirm&&!error&&<button type="button" className="btn danger" disabled={busy} onClick={()=>setConfirm(true)}><Trash2 size={17} aria-hidden="true"/>{tx('Supprimer ce bureau inutilisé')}</button>}
   {error&&<button type="button" className="btn secondary" disabled={busy} onClick={retry}>{tx('Vérifier à nouveau')}</button>}
   <button type="button" className="btn secondary" disabled={busy} onClick={confirm?()=>setConfirm(false):onClose}>{tx(confirm?'Annuler':'Fermer')}</button>
  </div>
 </section>;
}
