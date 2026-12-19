import {useEffect,useState} from 'react';
import {History,MapPin,Pencil} from 'lucide-react';
import {Dialog} from './common.jsx';
import {cloudRPC} from './cloud.js';
import {useTeamText} from './TeamLanguage.jsx';

const failure='Mise à jour non confirmée. Revérifiez l’emplacement avant de réessayer.';
const changes='L’emplacement ou le statut a changé. Revérifiez avant de réessayer.';
const loadError='Impossible de vérifier l’emplacement actuel.';
const unavailable='L’emplacement ne peut plus être modifié après l’enlèvement.';
const valid=v=>v&&Number.isInteger(v.revision)&&Number.isInteger(v.status_revision)&&typeof v.eligible==='boolean'&&
 Array.isArray(v.history)&&(v.reserve_catalogue===undefined||typeof v.reserve_catalogue?.configured==='boolean'&&
 Array.isArray(v.reserve_catalogue.reserves)&&v.reserve_catalogue.reserves.every(r=>typeof r?.id==='string'&&typeof r.name==='string'))&&(!v.eligible||typeof v.location==='string'&&v.location.trim().length>0);

export function ParcelStorageEdit({parcel,busy,onChanged,rpc=cloudRPC}){
 const tx=useTeamText();
 const [open,setOpen]=useState(false),[reload,recheck]=useState(0),[details,setDetails]=useState(null);
 const [location,setLocation]=useState(''),[reserveId,setReserveId]=useState(''),[reason,setReason]=useState(''),[confirmed,setConfirmed]=useState(false);
 const [error,setError]=useState(''),[saving,setSaving]=useState(false),[notice,setNotice]=useState(false);
 const canEdit=parcel.status==='stored'&&!parcel.archived;
 const label=canEdit?'Modifier l’emplacement':'Historique des emplacements';
 useEffect(()=>{
  if(!open)return;
  let active=true;
  setDetails(null);setError('');setReason('');setConfirmed(false);setLocation('');setReserveId('');
  rpc('cp_admin_parcel_storage_options',{p_parcel_id:parcel.id}).then(result=>{
   if(!valid(result))throw Error();
   if(active){setDetails(result);setLocation(result.location||'');}
  }).catch(()=>{if(active)setError(loadError);});
  return()=>{active=false;};
 },[open,reload,parcel.id,rpc]);
 const named=details?.reserve_catalogue?.configured===true;
 const choices=details?.reserve_catalogue?.reserves?.filter(r=>r.name!==details.location)??[];
 const target=named?choices.find(r=>r.id===reserveId)?.name:location.trim();
 const saveable=details?.eligible&&canEdit&&target&&target!==details.location&&reason.trim().length>=3&&confirmed;
 async function save(e){
  e.preventDefault();
  if(!saveable||saving)return;
  setSaving(true);setError('');
  try{
   const next=await rpc(named?'cp_admin_move_parcel_to_reserve':'cp_admin_move_parcel_storage',{
    p_parcel_id:parcel.id,p_expected_status_revision:details.status_revision,p_expected_revision:details.revision,
    ...(named?{p_reserve_id:reserveId}:{p_location:target}),p_reason:reason.trim(),p_confirmed_in_office:true});
   if(next?.id!==parcel.id||next.status!=='stored'||next.storage_location!==target||
     next.storage_revision!==details.revision+1)throw Error();
   onChanged(next);
   setOpen(false);setNotice(true);
  }catch(e){setDetails(null);setError(e.code==='40001'?changes:e.code==='55000'?unavailable:failure);}
  finally{setSaving(false);}
 }
 return <>
  <button type="button" className="btn text cp-storage-edit" disabled={busy} onClick={()=>{setNotice(false);setOpen(true);}}>
   {canEdit?<Pencil size={16} aria-hidden="true"/>:<History size={16} aria-hidden="true"/>}{tx(label)}
  </button>
  {notice&&<p role="status">{tx('Emplacement mis à jour.')}</p>}
  {open&&<Dialog title={tx(label)} close={()=>{if(!saving)setOpen(false)}} className="cp-storage-dialog">
   <div className="body flow">
    {!details&&!error&&<p role="status">{tx('Communication avec le serveur…')}</p>}
    {error&&<><p role="alert">{tx(error)}</p>
     <button type="button" className="btn secondary" onClick={()=>recheck(v=>v+1)}>{tx('Revérifier l’emplacement')}</button></>}
    {details&&(details.eligible&&canEdit?<form className="flow" onSubmit={save}>
     <p><MapPin size={16} aria-hidden="true"/> {tx('Réserve')} : <bdi>{details.location}</bdi></p>
     <p>{tx('Ce changement concerne la réserve du même bureau. Il ne change pas le bureau d’arrivée.')}</p>
     {named?(choices.length?<label className="field">{tx('Nouvelle réserve')}<select value={reserveId}
      onChange={e=>{setReserveId(e.target.value);setConfirmed(false);}} required disabled={saving}>
      <option value="">{tx('Choisir une réserve')}</option>{choices.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
     </select></label>:<p>{tx('Aucune autre réserve active dans ce bureau. Gérez les réserves depuis Bureaux.')}</p>):
     <label className="field">{tx('Nouvel emplacement')}<input value={location} onChange={e=>{setLocation(e.target.value);setConfirmed(false);}} maxLength={80} required disabled={saving}/></label>}
     <label className="field">{tx('Motif du changement d’emplacement')}<input value={reason} onChange={e=>setReason(e.target.value)} maxLength={120} minLength={3} required disabled={saving}/></label>
     <label className="check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} required disabled={saving}/>{tx('Je confirme que le colis se trouve à cet emplacement dans ce bureau.')}</label>
     <button type="submit" className="btn primary" disabled={!saveable||saving}>{tx(saving?'Enregistrement…':'Enregistrer l’emplacement')}</button>
    </form>:<p>{tx(unavailable)}</p>)}
    {details?.history.length>0&&<details open={!canEdit}>
     <summary>{tx('Historique des déplacements en réserve')}</summary>
     <ol>{details.history.map(event=><li key={event.status_revision+':'+event.revision}>
      <strong><bdi>{event.previous_location}</bdi> → <bdi>{event.location}</bdi></strong>
      <div><bdi>{event.operator_id}</bdi> · <time dateTime={event.at}>{new Date(event.at).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})}</time></div>
      <bdi>{event.reason}</bdi>
     </li>)}</ol>
    </details>}
    <button className="btn secondary" type="button" disabled={saving} onClick={()=>setOpen(false)}>{tx('Fermer')}</button>
   </div>
  </Dialog>}
 </>;
}
