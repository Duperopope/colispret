import {useEffect,useState} from 'react';
import {Pencil,RotateCcw} from 'lucide-react';
import {Dialog,statuses} from './common.jsx';
import {cloudRPC} from './cloud.js';
import {managementStatusOf,managementLabel,ParcelManagementStatus,ParcelStatusSummary} from './ParcelManagementStatus.jsx';
import {useTeamText} from './TeamLanguage.jsx';
import './ParcelStatusCorrection.css';

const reversible=new Set(['labelled','stored']);
const blockedMessage={
 stage_locked:'Après l’enlèvement, les étapes de remise ne peuvent pas être annulées ici.',
 no_reversible_stage:'Aucune étape réversible n’a encore été enregistrée.',
 hold_active:'Ce colis est mis de côté. Remettez-le dans le circuit avant de corriger son statut.',
 event_missing:'Aucune étape vérifiable ne peut être annulée.',
 not_own_recent:'Seul un administrateur peut corriger cette étape. Un agent peut annuler sa propre action pendant cinq minutes.'
};
const readFailed='Impossible de vérifier le statut. Réessayez.';
const conflict='Le colis a changé entre-temps. Vérifiez le statut avant de réessayer.';
const writeFailed='Correction non confirmée. Revérifiez le statut avant de réessayer.';
const stageRank={received:1,labelled:2,stored:3};
const eligibleTargets=data=>!data?.eligible?[]:Array.isArray(data.targets)?
 [...new Set(data.targets)].filter(t=>t==='received'||t==='labelled'):
 (data.target==='received'||data.target==='labelled'?[data.target]:[]);
const valid=data=>Object.hasOwn(statuses,data?.status??'')&&Number.isInteger(data.revision)&&data.revision>=0
 &&typeof data.eligible==='boolean'&&Array.isArray(data.history)&&(!data.eligible||eligibleTargets(data).length>0);

export function ParcelStatusBadge({parcel,agency=false,admin=false,busy=false,onChanged,rpc=cloudRPC}){
 const tx=useTeamText();
 const [open,setOpen]=useState(false),[reload,recheck]=useState(0),[details,setDetails]=useState(null);
 const [saving,setSaving]=useState(false),[reason,setReason]=useState(''),[confirmed,setConfirmed]=useState(false);
 const [mode,setMode]=useState('verified');
 const [target,setTarget]=useState('');
 const [error,setError]=useState(''),[notice,setNotice]=useState('');
 const current=parcel.status, displayed=managementStatusOf(parcel),manual=Boolean(parcel.management_status);
 const manages=agency&&admin;
 const targets=eligibleTargets(details);
 useEffect(()=>{
  if(!open||mode!=='verified')return;
  let alive=true;
  setDetails(null);setError('');setReason('');setConfirmed(false);setTarget('');
  rpc('cp_parcel_status_correction',{p_parcel_id:parcel.id}).then(result=>{
   if(!valid(result))throw Error();
   if(alive){setDetails(result);setTarget(eligibleTargets(result)[0]||'');}
  }).catch(()=>{if(alive)setError(readFailed);});
  return()=>{alive=false};
 },[open,mode,parcel.id,reload,rpc]);
 function openEditor(){setNotice('');setMode(manages?'management':'verified');setOpen(true);}
 async function save(e){
  e.preventDefault();
  if(!details?.eligible||!targets.includes(target)||saving||!confirmed||reason.trim().length<3)return;
  setSaving(true);setError('');
  try{
   const next=await rpc('cp_correct_parcel_status',{p_parcel_id:parcel.id,p_expected_status:details.status,
    p_expected_revision:details.revision,p_reason:reason.trim(),p_confirmed_in_office:true,
    ...(Array.isArray(details.targets)?{p_target_status:target}:{})});
   const reverted=stageRank[details.status]-stageRank[target];
   if(next?.id!==parcel.id||next.status!==target||next.status_revision!==details.revision+reverted)throw Error();
   onChanged?.(next);
   setOpen(false);setNotice('Statut corrigé. Les scans précédents restent dans l’historique.');
  }catch(e){setDetails(null);setConfirmed(false);setError(e.code==='40001'?conflict:writeFailed);}
  finally{setSaving(false);}
 }
 return <>
  {agency&&(admin||reversible.has(current))?
   <button type="button" className={'status cp-status-edit '+(manual?'cp-status-manual':current)} disabled={busy}
    aria-label={tx('Corriger le statut')+' : '+managementLabel(displayed,tx)} onClick={openEditor}>
    <span>{managementLabel(displayed,tx)}{manual&&<small>{tx('Gestion')}</small>}</span><Pencil size={14} aria-hidden="true"/>
   </button>:<ParcelStatusSummary parcel={parcel}/>}
  {manual&&agency&&(admin||reversible.has(current))&&<p className="cp-status-notice">{tx('Suivi vérifié :')} <strong>{tx(statuses[current])}</strong></p>}
  {notice&&<p className="cp-status-notice" role="status">{tx(notice)}</p>}
  {open&&<Dialog title={tx('Statut du colis')} close={()=>{if(!saving)setOpen(false)}} className="cp-status-dialog">
   <div className="body flow">
    {manages&&<div className="cp-status-modes" role="group" aria-label={tx('Mode de correction')}>
     <button className="btn secondary" type="button" aria-pressed={mode==='management'} disabled={saving} onClick={()=>setMode('management')}>{tx('Statut de gestion')}</button>
     <button className="btn secondary" type="button" aria-pressed={mode==='verified'} disabled={saving} onClick={()=>setMode('verified')}>{tx('Annuler une étape')}</button>
    </div>}
    {mode==='management'?<ParcelManagementStatus parcelId={parcel.id} rpc={rpc} onBusy={setSaving} onSaved={next=>{
     onChanged?.(next);setOpen(false);setNotice('Statut de gestion enregistré. Aucun scan ni suivi client n’a été modifié.');
    }}/>:<>
    {!details&&!error&&<p role="status">{tx('Communication avec le serveur…')}</p>}
    {error&&<div className="flow"><p role="alert">{tx(error)}</p>
     <button type="button" className="btn secondary" onClick={()=>recheck(n=>n+1)}>{tx('Revérifier le statut')}</button>
    </div>}
    {details&&<>
     <p>{tx('Statut actuel :')} <strong>{tx(statuses[details.status])}</strong></p>
     {!details.eligible&&<p>{tx(blockedMessage[details.blocked]||'Aucune étape vérifiable ne peut être annulée.')}</p>}
     {details.eligible&&<form className="flow" onSubmit={save}>
      {targets.length>1?<label className="field">{tx('Revenir à :')}<select aria-label={tx("Revenir à :")} value={target} disabled={saving}
       onChange={e=>{setTarget(e.target.value);setConfirmed(false)}}>
       {targets.map(stage=><option key={stage} value={stage}>{tx(statuses[stage])}</option>)}
      </select></label>:<p className="cp-status-target"><RotateCcw size={17} aria-hidden="true"/><span>{tx('Revenir à :')} <strong>{tx(statuses[target])}</strong></span></p>}
      {details.status==='stored'&&target==='received'&&<small>{tx('Le stockage et l’étiquetage seront à refaire. Le bon de dépôt reste valide.')}</small>}
      <label className="field">{tx('Motif de la correction')}<input maxLength={120} minLength={3} required value={reason} disabled={saving} onChange={e=>setReason(e.target.value)}/></label>
      <label className="check"><input type="checkbox" checked={confirmed} required disabled={saving} onChange={e=>setConfirmed(e.target.checked)}/>{tx('Je confirme que le colis est toujours au bureau.')}</label>
      <button className="btn primary" disabled={saving||!target||!confirmed||reason.trim().length<3}>{tx(saving?'Enregistrement…':'Confirmer la correction')}</button>
     </form>}
     {details.history.length>0&&<details>
      <summary>{tx('Historique des corrections de statut')}</summary>
      <ol>{details.history.map(event=><li key={event.revision}>
       <strong>{tx(event.stage===3?'Stockage annulé':'Étiquetage annulé')}</strong>
       <div><bdi>{event.operator_id}</bdi> · <time dateTime={event.at}>{new Date(event.at).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})}</time></div>
       <bdi>{event.reason}</bdi>
       {event.original_at&&<div>{tx('Étape d’origine :')} <bdi>{event.original_operator}</bdi> · <time dateTime={event.original_at}>{new Date(event.original_at).toLocaleString('fr-FR',{dateStyle:'short',timeStyle:'short'})}</time>{event.original_location&&<> · <bdi>{event.original_location}</bdi></>}</div>}
      </li>)}</ol>
     </details>}
    </>}
    </>}
   </div>
  </Dialog>}
 </>;
}
