import {useEffect,useState} from 'react';
import {ClipboardPen} from 'lucide-react';
import {statusLabel,statuses} from './common.jsx';
import {useTeamText} from './TeamLanguage.jsx';

export const managementSteps=['draft','received','inspection','labelled','stored','saturday','collected','transit','depot','delivered'];
const labels={...statuses,inspection:'Vérification du contenu',saturday:'En attente du départ du samedi'};
export const managementStatusOf=parcel=>managementSteps.includes(parcel?.management_status)?parcel.management_status:parcel?.status;
export const managementLabel=(stage,tx)=>tx(labels[stage]||'Suivi par les scans');
const hasOverride=parcel=>managementSteps.includes(parcel?.management_status);
export function ParcelStatusSummary({parcel}){
 const tx=useTeamText();
 if(!hasOverride(parcel))return statusLabel(parcel.status,tx);
 return <span className="cp-status-summary">
  <span className="status cp-status-manual"><span>{managementLabel(parcel.management_status,tx)}</span><small>{tx('Gestion')}</small></span>
  <small>{tx('Suivi vérifié :')} {tx(statuses[parcel.status])}</small>
 </span>;
}
const readFailed='Impossible de charger le statut de gestion. Réessayez.';
const conflict='Le colis ou le statut de gestion a changé. Rechargez avant de réessayer.';
const writeFailed='Statut de gestion non confirmé. Rechargez avant de réessayer.';
const valid=data=>data&&('status' in data)&&(data.status===null||managementSteps.includes(data.status))&&
 Number.isInteger(data.revision)&&data.revision>=0&&Number.isInteger(data.verified_revision)&&data.verified_revision>=0&&
 Object.hasOwn(statuses,data.verified_status)&&Array.isArray(data.targets)&&Array.isArray(data.history);

export function ParcelManagementStatus({parcelId,onSaved,onBusy,rpc}){
 const tx=useTeamText();
 const [details,setDetails]=useState(null),[reload,recheck]=useState(0),[saving,setSaving]=useState(false);
 const [target,setTarget]=useState(''),[reason,setReason]=useState(''),[error,setError]=useState('');
 const targets=managementSteps.filter(t=>details?.targets.includes(t));
 const allowed=target===''||targets.includes(target);
 const changed=target!==(details?.status||'');
 useEffect(()=>{
  let alive=true;
  setDetails(null);setTarget('');setReason('');setError('');
  rpc('cp_parcel_management_status',{p_parcel_id:parcelId}).then(result=>{
   if(!valid(result))throw Error();
   if(alive){setDetails(result);setTarget(result.status||'');}
  }).catch(()=>{if(alive)setError(readFailed);});
  return()=>{alive=false};
 },[parcelId,reload,rpc]);
 async function save(e){
  e.preventDefault();
  if(!details||saving||!allowed||!changed||reason.trim().length<3)return;
  setSaving(true);onBusy(true);setError('');
  try{
   const next=await rpc('cp_set_parcel_management_status',{
    p_parcel_id:parcelId,p_expected_revision:details.revision,
    p_expected_verified_status:details.verified_status,p_expected_verified_revision:details.verified_revision,
    p_status:target||null,p_reason:reason.trim()
   });
   if(next?.id!==parcelId||next.status!==details.verified_status||next.management_revision!==details.revision+1||
    next.management_status!==(target||null))throw Error();
   onSaved(next);
  }catch(e){setDetails(null);setError(e.code==='40001'?conflict:writeFailed);}
  finally{setSaving(false);onBusy(false);}
 }
 if(!details)return error?<div className="flow"><p role="alert">{tx(error)}</p>
  <button className="btn secondary" type="button" onClick={()=>recheck(n=>n+1)}>{tx('Revérifier le statut')}</button>
 </div>:<p role="status">{tx('Communication avec le serveur…')}</p>;
 return <>
  <dl className="cp-status-compare">
   <div><dt>{tx('Statut de gestion actuel')}</dt><dd>{managementLabel(details.status,tx)}</dd></div>
   <div><dt>{tx('Suivi vérifié')}</dt><dd>{tx(statuses[details.verified_status])}</dd></div>
  </dl>
  <p>{tx('Ce statut est interne. Les scans et le suivi client restent inchangés.')}</p>
  <form className="flow" onSubmit={save}>
   <label className="field">{tx('Nouveau statut de gestion')}<select aria-label={tx('Nouveau statut de gestion')} value={target} disabled={saving} onChange={e=>setTarget(e.target.value)}>
    <option value="">{tx('Suivi par les scans')}</option>
    {targets.map(stage=><option key={stage} value={stage}>{managementLabel(stage,tx)}</option>)}
   </select></label>
   <label className="field">{tx('Motif de la correction')}<input maxLength={120} minLength={3} required value={reason} disabled={saving} onChange={e=>setReason(e.target.value)}/></label>
   <button className="btn primary" disabled={!allowed||!changed||saving||reason.trim().length<3}><ClipboardPen size={16} aria-hidden="true"/>
    {tx(saving?'Enregistrement…':'Enregistrer le statut de gestion')}</button>
  </form>
  {details.history.length>0&&<details>
   <summary>{tx('Historique du statut de gestion')}</summary>
   <ol>{details.history.map(event=><li key={event.revision}>
    <strong>{managementLabel(event.previous_status,tx)} → {managementLabel(event.chosen_status,tx)}</strong>
    <div><bdi>{event.operator_id}</bdi> · <time dateTime={event.at}>{new Date(event.at).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})}</time></div>
    <div>{tx('Suivi vérifié :')} {tx(statuses[event.verified_status])}</div><bdi>{event.reason}</bdi>
   </li>)}</ol>
  </details>}
 </>;
}
