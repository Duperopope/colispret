import {useEffect,useState} from 'react';
import {Archive,ArchiveRestore,ClipboardPen,History} from 'lucide-react';
import {cloudRPC} from './cloud.js';
import {useTeamText} from './TeamLanguage';
import './AdminParcelOperations.css';

const errors={
 CP_PARCEL_OPERATIONS_STALE:'Cette fiche a changé. Rechargez-la avant de réessayer.',
 CP_PARCEL_NOT_STORED:'Ce colis n’est plus à une étape modifiable. La modification n’a pas été faite.',
 P0002:'Ce colis n’est plus disponible pour ce bureau.',
 '42501':'Un accès administrateur vérifié est nécessaire.',
};
const valid=data=>Number.isSafeInteger(data?.revision)&&typeof data?.held==='boolean'&&typeof data?.note==='string'&&Array.isArray(data?.history);
export function AdminParcelOperations({parcelId,editable,operationalHold,onChanged,rpc=cloudRPC}){
 const tx=useTeamText();
 const [details,setDetails]=useState(null),[intent,setIntent]=useState(null),[note,setNote]=useState(''),[reason,setReason]=useState('');
 const [expanded,setExpanded]=useState(false),[reload,reloadRead]=useState(0),[saving,setSaving]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 const canEdit=Boolean(editable&&details);
 useEffect(()=>{
  if(!expanded)return;
  let alive=true;
  setDetails(null);setIntent(null);setError('');setNotice('');
  rpc('cp_admin_parcel_operations',{p_parcel_id:parcelId}).then(data=>{
   if(!valid(data))throw Error();
   if(alive)setDetails(data);
  }).catch(event=>{if(alive)setError(errors[event?.reason]||errors[event?.code]||'Les interventions n’ont pas pu être chargées.');});
  return()=>{alive=false};
 },[parcelId,expanded,reload,rpc]);
 function choose(value){setIntent(value);setNote(details.note);setReason('');setNotice('');setError('');}
 async function save(event){
  event.preventDefault();
  if(!canEdit||!intent||saving||reason.trim().length<3)return;
  const held=intent==='hold'?true:intent==='release'?false:details.held;
  setSaving(true);setError('');setNotice('');
  try{
   const next=await rpc('cp_admin_update_parcel_operations',{
    p_parcel_id:parcelId,p_expected_revision:details.revision,p_held:held,p_note:note.replace(/\s+/g,' ').trim(),p_reason:reason.replace(/\s+/g,' ').trim()
   });
   if(!valid(next))throw Error();
   setDetails(next);setIntent(null);
   setNotice(intent==='hold'?'Colis mis de côté. L’enlèvement est bloqué.':intent==='release'?'Colis remis dans le circuit.':'Consigne interne enregistrée.');
   try{await onChanged?.(next);}catch{/* The server confirmed the change. */}
  }catch(event){
   setError(errors[event?.reason]||errors[event?.code]||'Modification non confirmée. Rechargez la fiche avant de réessayer.');
   setIntent(null);setDetails(null);
  }finally{setSaving(false);}
 }
 return <section className="cp-admin-parcel-ops" aria-label={tx('Interventions administrateur')}>
  <button type="button" className="btn secondary cp-admin-parcel-ops-toggle" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)} disabled={saving}>
   <ClipboardPen size={17} aria-hidden="true"/>{tx('Interventions administrateur')}
  </button>
  {!expanded&&operationalHold&&<p role="status">{tx('Colis mis de côté. L’enlèvement est bloqué.')}</p>}
  {expanded&&<div className="cp-admin-parcel-ops-body">
   {error&&<><p role="alert">{tx(error)}</p><button className="btn secondary" type="button" onClick={()=>reloadRead(v=>v+1)}>{tx('Recharger les interventions')}</button></>}
   {notice&&<p role="status">{tx(notice)}</p>}
   {!details&&!error&&<p role="status">{tx('Communication avec le serveur…')}</p>}
   {details&&<>
    {details.held&&notice!=='Colis mis de côté. L’enlèvement est bloqué.'&&<p>{tx('Colis mis de côté. L’enlèvement est bloqué.')}</p>}
    {details.note&&<p><strong>{tx('Consigne interne')} :</strong> <bdi>{details.note}</bdi></p>}
    {canEdit&&!intent&&<div className="cp-admin-parcel-ops-actions">
     <button type="button" className="btn secondary" onClick={()=>choose('note')}><ClipboardPen size={17} aria-hidden="true"/>{tx('Modifier la consigne')}</button>
     <button type="button" className="btn secondary" onClick={()=>choose(details.held?'release':'hold')}>
      {details.held?<ArchiveRestore size={17} aria-hidden="true"/>:<Archive size={17} aria-hidden="true"/>}
      {tx(details.held?'Remettre dans le circuit':'Mettre de côté')}
     </button>
    </div>}
    {intent&&canEdit&&<form className="flow" onSubmit={save}>
     {intent==='hold'&&<p>{tx('Vérifiez que le colis est encore au bureau. Il reste traçable, mais l’enlèvement est bloqué jusqu’à sa remise en circuit.')}</p>}
     {intent==='release'&&<p>{tx('Le conducteur pourra de nouveau prendre ce colis en charge.')}</p>}
     {intent==='note'&&<label className="field">{tx('Consigne interne')}<textarea value={note} onChange={event=>setNote(event.target.value)} maxLength={240} rows={2} disabled={saving}/></label>}
     <label className="field">{tx('Motif de l’intervention')}<input value={reason} onChange={event=>setReason(event.target.value)} required minLength={3} maxLength={120} disabled={saving}/></label>
     <div className="cp-admin-parcel-ops-actions">
      <button type="button" className="btn secondary" disabled={saving} onClick={()=>setIntent(null)}>{tx('Annuler')}</button>
      <button className="btn primary" disabled={saving||reason.trim().length<3}>
       {tx(intent==='hold'?'Confirmer la mise de côté':intent==='release'?'Confirmer la remise en circuit':'Enregistrer la consigne')}
      </button>
     </div>
    </form>}
    {details.history.length>0&&<details><summary><History size={16} aria-hidden="true"/>{tx('Historique des interventions')}</summary>
     <ol>{details.history.map(event=><li key={event.revision}>
      <bdi>{event.operator_id}</bdi> · <bdi>{event.reason}</bdi> {event.at&&<time dateTime={event.at}>{new Date(event.at).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})}</time>}
     </li>)}</ol>
    </details>}
   </>}
  </div>}
 </section>;
}
