import {useEffect,useRef,useState} from 'react';
import {Archive,ArchiveRestore,ChevronRight,Trash2} from 'lucide-react';
import {beginParcelRemovalStepUp,cloudRPC} from './cloud.js';
import {Dialog,statuses} from './common.jsx';
import {useTeamText} from './TeamLanguage.jsx';
import './ParcelRemoval.css';

const names={archive:'Retirer / archiver',delete:'Supprimer le brouillon',restore:'Restaurer le colis',blocked:'Retirer / archiver'};
const messages={delete:'Le brouillon inutilisé sera supprimé définitivement. Cette action est irréversible.',
 archive:'Le colis sortira de la liste de travail. Le dossier, le suivi client et les preuves seront conservés.',
 restore:'Le colis reviendra dans la liste du bureau. Son statut et ses preuves ne changeront pas.'};
const blocked={active:'Ce colis est encore dans le circuit. Terminez son parcours ; un colis en cours ne peut pas être masqué.',
 grouped:'Ce brouillon fait partie d’un bon groupé. Il ne peut pas être retiré séparément.'};
const symbols={archive:Archive,delete:Trash2,restore:ArchiveRestore,blocked:Archive};
const expectedAction=parcel=>parcel.archived?'restore':parcel.status==='draft'&&!parcel.management_revision&&!parcel.deposit_receipt_id&&!parcel.events?.length?'delete':'archive';
const valid=p=>p&&Object.hasOwn(names,p.action)&&Object.hasOwn(statuses,p.status)&&Number.isInteger(p.revision)&&Number.isInteger(p.status_revision);
const loadError='Impossible de vérifier si ce colis peut être retiré.';
const changed='Le colis a changé entre-temps. Vérifiez la fiche avant de recommencer.';
const fresh='La confirmation a expiré ou a déjà servi. Ressaisissez votre mot de passe puis un nouveau code.';
const unconfirmed='Action non confirmée. Rechargez la liste avant de réessayer.';
const errorMessage=e=>e?.reason==='CP_REMOVAL_STEP_UP_REQUIRED'?fresh:e?.code==='40001'||e?.reason==='CP_REMOVAL_BLOCKED'?changed:unconfirmed;
export function ParcelRemoval({parcel,onChanged,busy=false,rpc=cloudRPC,stepup=beginParcelRemovalStepUp}){
 const tx=useTeamText();
 const [open,setOpen]=useState(false),[options,setOptions]=useState(null),[reload,recheck]=useState(0);
 const [factor,setFactor]=useState(''),[phase,setPhase]=useState('password'),[reason,setReason]=useState('');
 const [saving,setSaving]=useState(false),[error,setError]=useState('');
 const flow=useRef(null),generation=useRef(0),passwordRef=useRef(null),codeRef=useRef(null);
 const project=expectedAction(parcel),Icon=symbols[project];
 useEffect(()=>{
  if(!open)return;
  const g=++generation.current;
  setOptions(null);setError('');setReason('');setPhase('password');
  rpc('cp_admin_parcel_removal_options',{p_parcel_id:parcel.id}).then(result=>{
   if(!valid(result))throw Error();
   if(g===generation.current)setOptions(result);
  }).catch(()=>{if(g===generation.current)setError(loadError);});
  return()=>{generation.current++;if(flow.current)void flow.current.cancel();flow.current=null;};
 },[open,parcel.id,reload,rpc]);
 async function start(e){
  e.preventDefault();
  if(saving||!options||options.action==='blocked'||reason.trim().length<3||!passwordRef.current?.value)return;
  const g=generation.current,secret=passwordRef.current.value;passwordRef.current.value='';
  setSaving(true);setError('');
  try{
   const next=await stepup(secret);
   if(g!==generation.current){void next.cancel();return;}
   flow.current=next;setFactor(next.factors[0].id);setPhase('mfa');
   requestAnimationFrame(()=>codeRef.current?.focus());
  }catch(e){if(g===generation.current)setError(e.message);}
  finally{if(g===generation.current)setSaving(false);}
 }
 async function finish(e){
  e.preventDefault();
  if(saving||!flow.current||!factor||!/^\d{6}$/.test(codeRef.current?.value||''))return;
  const g=generation.current,code=codeRef.current.value;codeRef.current.value='';
  setSaving(true);setError('');
  try{
   await flow.current.verify(factor,code);
  }catch(e){if(g===generation.current){
   setError(e.status===401?fresh:e.message);
   if(e.status===401){void flow.current?.cancel();flow.current=null;setPhase('password');}
   setSaving(false);
  }return;}
  if(g!==generation.current)return;
  try{
   const next=await rpc('cp_admin_apply_parcel_removal',{p_parcel_id:parcel.id,p_action:options.action,
    p_expected_revision:options.revision,p_expected_status:options.status,p_expected_status_revision:options.status_revision,p_reason:reason.trim()});
   if(next?.id!==parcel.id||next.action!==options.action)throw Error();
   setOpen(false);onChanged(next.action);
  }catch(e){
   if(g===generation.current){flow.current=null;setPhase('password');setError(errorMessage(e));setOptions(null);}
  }finally{if(g===generation.current)setSaving(false);}
 }
 return <>
  <button type="button" className={'btn '+(project==='delete'?'danger':'secondary')} disabled={busy} onClick={()=>setOpen(true)}><Icon size={17} aria-hidden="true"/>{tx(names[project])}</button>
  {open&&<Dialog title={tx((options?.action||project)==='delete'?'Supprimer ce brouillon ?':options?names[options.action]:names[project])} close={()=>{if(!saving)setOpen(false)}} className="cp-removal-dialog">
   <div className="body flow">
    {!options&&!error&&<p role="status">{tx('Communication avec le serveur…')}</p>}
    {error&&<p role="alert">{tx(error)}</p>}
    {!options&&error&&<button type="button" className="btn secondary" onClick={()=>recheck(n=>n+1)}>{tx('Revérifier le colis')}</button>}
    {options?.action==='blocked'&&<p>{tx(blocked[options.blocked]||blocked.active)}</p>}
    {options&&options.action!=='blocked'&&<>
     <p>{tx(messages[options.action])}</p>
     {phase==='password'?<form className="flow" autoComplete="off" onSubmit={start}>
      <label className="field">{tx('Motif de la modification')}<input value={reason} onChange={e=>setReason(e.target.value)} maxLength={120} minLength={3} disabled={saving} required/></label>
      <label className="field">{tx('Votre mot de passe administrateur')}<input type="password" autoComplete="current-password" ref={passwordRef} required disabled={saving}/></label>
      <p className="hint">{tx('L’application vous demandera ensuite le code de votre application d’authentification.')}</p>
      <button className="btn primary" disabled={saving||reason.trim().length<3}>{tx('Vérifier mon mot de passe')}</button>
     </form>:<form className="flow" autoComplete="off" onSubmit={finish}>
      {flow.current?.factors.length>1&&<label className="field">{tx('Application enregistrée')}<select value={factor} onChange={e=>setFactor(e.target.value)} disabled={saving}>
       {flow.current.factors.map((f,i)=><option key={f.id} value={f.id}>{f.friendly_name||i+1}</option>)}
      </select></label>}
      <label className="field">{tx('Code à 6 chiffres de l’application')}<input ref={codeRef} type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} dir="ltr" required disabled={saving}/></label>
      <button className={'btn '+(options.action==='delete'?'danger':'primary')} disabled={saving}>{tx(saving?'Vérification…':options.action==='delete'?'Confirmer la suppression':options.action==='archive'?'Confirmer l’archivage':'Confirmer la restauration')}</button>
     </form>}
    </>}
    <button type="button" className="btn secondary" disabled={saving} onClick={()=>setOpen(false)}>{tx('Annuler')}</button>
   </div>
  </Dialog>}
 </>;
}

export function ArchivedParcels({onOpen,rpc=cloudRPC}){
 const tx=useTeamText();
 const [open,setOpen]=useState(false),[rows,setRows]=useState([]),[cursor,setCursor]=useState(null);
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  if(!open)return;
  let active=true;setRows([]);setError('');setBusy(true);
  rpc('cp_admin_archived_parcels').then(result=>{
   if(!Array.isArray(result?.parcels))throw Error();
   if(active){setRows(result.parcels);setCursor(result.next_cursor??null);}
  }).catch(()=>{if(active)setError('Archives indisponibles. Fermez puis réouvrez la liste.');}).finally(()=>{if(active)setBusy(false);});
  return()=>{active=false};
 },[open,rpc]);
 async function more(){
  if(!cursor||busy)return;
  setBusy(true);setError('');
  try{
   const r=await rpc('cp_admin_archived_parcels',{p_before_created_at:cursor.created_at,p_before_id:cursor.id});
   if(!Array.isArray(r?.parcels))throw Error();
   setRows(list=>[...list,...r.parcels.filter(item=>!list.some(old=>old.id===item.id))]);setCursor(r.next_cursor||null);
  }catch{setError('Archives indisponibles. Fermez puis réouvrez la liste.');}finally{setBusy(false);}
 }
 return <div className="cp-archived-list">
  <button type="button" className="btn secondary" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><Archive size={16} aria-hidden="true"/>{tx('Colis archivés')}</button>
  {open&&<section aria-label={tx('Colis archivés')} className="flow">
   {error&&<p role="alert">{tx(error)}</p>}{busy&&<p role="status">{tx('Communication avec le serveur…')}</p>}
   {!error&&!busy&&!rows.length&&<p>{tx('Aucun colis archivé.')}</p>}
   {rows.length>0&&<ul className="records">{rows.map(parcel=><li key={parcel.id}>
    <button type="button" className="record cp-parcel-row" onClick={()=>onOpen(parcel)}>
     <span className="cp-parcel-copy"><strong dir="auto">{parcel.data?.ref||parcel.tracking_number}</strong>
      <small>{tx(statuses[parcel.status])}</small></span><ChevronRight size={17} aria-hidden="true"/>
    </button>
   </li>)}</ul>}
   {cursor&&<button type="button" className="btn secondary" disabled={busy} onClick={more}>{tx('Charger les colis suivants')}</button>}
  </section>}
 </div>;
}
