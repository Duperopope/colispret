import {useEffect,useState} from 'react';
import {MapPin} from 'lucide-react';
import {Dialog} from './common.jsx';
import {cloudRPC} from './cloud.js';
import {useTeamText} from './TeamLanguage';

const problems={
 grouped:'Les colis d’un même bon ne se réaffectent pas un par un.',
 already_handed_over:'Ce colis a déjà quitté le bureau de départ.',
 country_not_verified:'Le pays du bureau actuel ou du destinataire n’a pas pu être vérifié.',
 '40001':'La fiche a changé. Rechargez les bureaux avant de réessayer.',
 '55000':'Le colis n’est plus réaffectable.',
 '22023':'Ce bureau n’est pas compatible avec la destination du colis.',
};
function DestinationDialog({parcelId,onClose,onChanged,rpc}){
 const tx=useTeamText(),[options,setOptions]=useState(null),[version,reload]=useState(0);
 const [target,setTarget]=useState(''),[reason,setReason]=useState(''),[confirmed,confirm]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  let live=true;
  setOptions(null);setTarget('');confirm(false);setError('');
  rpc('cp_admin_parcel_destination_options',{p_parcel_id:parcelId}).then(result=>{
   if(!Array.isArray(result?.destinations)||!result.current_destination?.id||typeof result.status!=='string')throw Error();
   if(live)setOptions(result);
  }).catch(event=>{if(live)setError(problems[event?.code]||'Les bureaux d’arrivée n’ont pas pu être chargés.');});
  return()=>{live=false};
 },[parcelId,version,rpc]);
 async function save(event){
  event.preventDefault();
  if(!options?.eligible||busy||!target||!options.destinations.some(d=>d.id===target)||reason.trim().length<3||
      (options.custody_confirmation_required&&!confirmed))return;
  setBusy(true);setError('');
  try{
   const result=await rpc('cp_admin_reassign_parcel_destination',{
    p_parcel_id:parcelId,p_expected_destination:options.current_destination.id,p_new_destination:target,
    p_expected_status:options.status,p_reason:reason.replace(/\s+/g,' ').trim(),p_custody_confirmed:confirmed
   });
   if(result?.current_destination?.id!==target)throw Error();
   await onChanged(result.current_destination);
  }catch(event){
   setError(problems[event?.code]||'Changement non confirmé. Rechargez les bureaux avant de réessayer.');
   setOptions(null);
  }finally{setBusy(false);}
 }
 return <Dialog title={tx('Changer le bureau d’arrivée')} close={busy?()=>{}:onClose}>
  <div className="body flow">
   {!options&&!error&&<p role="status">{tx('Communication avec le serveur…')}</p>}
   {error&&<><p role="alert">{tx(error)}</p><button className="btn secondary" type="button" onClick={()=>reload(v=>v+1)}>{tx('Recharger les bureaux')}</button></>}
   {options&&<>
    <p>{tx('Bureau actuel')} : <strong dir="auto">{options.current_destination.name}</strong></p>
    {!options.eligible?<p role="status">{tx(problems[options.reason]||'Le colis n’est plus réaffectable.')}</p>:
     !options.destinations.length?<p role="status">{tx('Aucun autre bureau d’arrivée actif et compatible. Ajoutez d’abord un bureau dans le pays de destination. Le bureau actuel n’a pas changé.')}</p>:
     <form className="flow" onSubmit={save}>
      <label className="field">{tx('Nouveau bureau d’arrivée')}<select value={target} onChange={event=>setTarget(event.target.value)} required disabled={busy}>
       <option value="">{tx('Choisir un bureau')}</option>{options.destinations.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
      </select></label>
      <label className="field">{tx('Motif de l’intervention')}<input value={reason} onChange={event=>setReason(event.target.value)} maxLength={120} minLength={3} required disabled={busy}/></label>
      {options.custody_confirmation_required&&<label className="check"><input type="checkbox" checked={confirmed} onChange={event=>confirm(event.target.checked)} disabled={busy} required/>{tx('Je confirme que le colis est encore au bureau de départ.')}</label>}
      <p className="hint">{tx('Le QR, le suivi et les coordonnées du destinataire ne changent pas. Le changement de bureau est journalisé.')}</p>
      <button className="btn primary" disabled={busy||!target||reason.trim().length<3||options.custody_confirmation_required&&!confirmed}>{tx('Confirmer le nouveau bureau')}</button>
     </form>}
   </>}
  </div>
 </Dialog>;
}
export function ParcelDestination({parcelId,onChanged,rpc=cloudRPC}){
 const tx=useTeamText(),[open,setOpen]=useState(false),[notice,setNotice]=useState('');
 return <>
  <button className="btn secondary" type="button" onClick={()=>{setNotice('');setOpen(true);}}><MapPin size={17} aria-hidden="true"/>{tx('Changer le bureau d’arrivée')}</button>
  {notice&&<p role="status">{tx('Bureau d’arrivée modifié')} : <bdi>{notice}</bdi></p>}
  {open&&<DestinationDialog parcelId={parcelId} rpc={rpc} onClose={()=>setOpen(false)} onChanged={async destination=>{
   setOpen(false);setNotice(destination.name);try{await onChanged?.(destination);}catch{/* confirmed by server */}
  }}/>}
 </>;
}
