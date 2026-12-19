import {useState} from 'react';
import {Archive,Check,ClipboardCheck,FileText,PackageCheck,ScanLine,Truck} from 'lucide-react';
import {useTeamText} from './TeamLanguage';
import {cloudRPC} from './cloud.js';
import './ParcelJourney.css';

const route=[
 ['received','Dépôt au bureau',FileText],
 ['inspection','Vérification du contenu',ClipboardCheck],
 ['labelled','Vérifié et étiqueté',PackageCheck],
 ['stored','Stockage au bureau de départ',Archive],
 ['saturday','En attente du départ du samedi',Truck],
 ['collected','Pris en charge par le transporteur',ScanLine],
 ['transit','En route vers le bureau d’arrivée',Truck],
 ['depot','Réception au bureau d’arrivée',Archive],
 ['delivered','Retrait par le destinataire',PackageCheck]
];
const rank={draft:-1,received:0,labelled:2,stored:3,collected:5,transit:6,depot:7,delivered:8};
const reviewable=result=>['accepted','object_removed'].includes(result);
const date=(v,locale)=>{
 if(!/^\d{4}-\d{2}-\d{2}$/.test(v||''))return '';
 const d=new Date(v+'T12:00:00Z');
 return Number.isNaN(+d)?'':new Intl.DateTimeFormat(locale,{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'}).format(d);
};

export function WaitingForDeparture({parcel,lang}){
 const tx=useTeamText();
 if(parcel.status!=='stored'||parcel.operational_hold)return null;
 const saturday=date(parcel.saturday_departure,lang==='ary'?'ar-MA':'fr-FR');
 return <p className="cp-saturday-note"><Truck size={16} aria-hidden="true"/>
  <span>{saturday?tx("Départ indicatif :")+' '+saturday:tx("En attente du départ du samedi")}</span></p>;
}
export function ParcelJourney({parcel}){
 const tx=useTeamText();
 const r=rank[parcel.status];if(r===undefined)return null;
 return <details className="cp-journey">
  <summary>{tx("Parcours du colis")}</summary>
  <ol>{route.map(([key,label,Icon],i)=>{
   const done=(i<=r&&key!=='saturday'&&key!=='inspection')||(key==='inspection'&&reviewable(parcel.inspection?.outcome));
   const current=key==='saturday'&&parcel.status==='stored'&&!parcel.operational_hold||
    key==='inspection'&&parcel.status==='received'&&!reviewable(parcel.inspection?.outcome);
   return <li className={done?'done':current?'current':''} aria-current={current?'step':undefined} key={key}>
    {done?<Check size={16} aria-hidden="true"/>:<Icon size={16} aria-hidden="true"/>}
    <span>{tx(label)}</span>
   </li>;
  })}</ol>
 </details>;
}
export function ParcelInspection({parcel,onSaved,disabled,children}){
 const tx=useTeamText(),info=parcel.inspection;
 const [choice,choose]=useState(''),[note,setNote]=useState(''),[object,setObject]=useState(''),[quantity,setQuantity]=useState('1');
 const [busy,setBusy]=useState(false),[error,setError]=useState('');
 const ok=reviewable(info?.outcome);
 const state=info?.outcome==='held'?'Colis mis de côté pour vérification.':info?.outcome==='object_removed'?'Contenu accepté. L’objet retiré est au registre.':ok?'Contenu vérifié et accepté.':null;
 const blocked=Boolean(info?.outcome==='held'||info?.required&&!ok);
 if(parcel.status!=='received'||!info)return children;
 const saveable=choice==='accepted'||choice==='held'&&note.trim().length>=3||
  choice==='object_removed'&&object.trim().length>=1&&Number.isInteger(Number(quantity))&&Number(quantity)>=1&&Number(quantity)<=999;
 async function save(e){
  e.preventDefault();if(!saveable||disabled||busy)return;
  setBusy(true);setError('');
  try{
   const next=await cloudRPC('cp_record_parcel_inspection',{
    p_id:parcel.id,p_expected_revision:info.revision,p_expected_status_revision:parcel.status_revision||0,
    p_outcome:choice,p_reason:note.trim(),
    p_object_label:choice==='object_removed'?object.trim():null,p_quantity:choice==='object_removed'?Number(quantity):null
   });
   if(next?.id!==parcel.id||next.status!=='received'||next.inspection?.outcome!==choice||!Number.isInteger(next.inspection?.revision))
    throw Error('Vérification non confirmée. Rechargez la fiche avant de réessayer.');
   onSaved(next);choose('');setNote('');setObject('');setQuantity('1');
  }catch(e){setError(e.code==='40001'?'Cette vérification a changé. Rechargez la fiche avant de réessayer.':e.message);}
  finally{setBusy(false);}
 }
 return <div className="cp-inspection">
  {state&&<p role="status" className={blocked?'cp-inspection-held':''}>{tx(state)}{info.reason&&<small dir="auto">{info.reason}</small>}</p>}
  {choice?<form className="flow" onSubmit={save}>
   <fieldset disabled={disabled||busy}>
    {choice==='object_removed'&&<>
     <label className="field">{tx("Objet retiré")}<input value={object} onChange={e=>setObject(e.target.value)} required maxLength={80}/></label>
     <label className="field">{tx("Quantité retirée")}<input value={quantity} onChange={e=>setQuantity(e.target.value)} type="number" min="1" max="999" required/></label>
     <small>{tx("Cet objet sera ajouté au relevé hebdomadaire du bureau.")}</small>
    </>}
    <label className="field">{tx(choice==='held'?"Motif de la mise de côté":"Note de vérification (facultative)")}
     <input value={note} onChange={e=>setNote(e.target.value)} maxLength={120} minLength={choice==='held'?3:undefined} required={choice==='held'}/>
    </label>
   </fieldset>
   <div className="cp-edit-actions">
    <button className="btn secondary" type="button" disabled={busy} onClick={()=>{choose('');setError('');}}>{tx("Annuler")}</button>
    <button className="btn primary" disabled={!saveable||disabled||busy}>{tx("Enregistrer la vérification")}</button>
   </div>
  </form>:<div className="cp-inspection-actions">
   <button className={'btn '+(blocked?'primary':'secondary')} type="button" disabled={disabled||busy} onClick={()=>{setNote('');choose('accepted')}}><ClipboardCheck size={16} aria-hidden="true"/>{tx(ok?"Noter une vérification":"Vérifier et accepter")}</button>
   <button className="btn secondary" type="button" disabled={disabled||busy} onClick={()=>{setNote('');choose('held')}}>{tx("Mettre de côté")}</button>
   <button className="btn secondary" type="button" disabled={disabled||busy} onClick={()=>{setNote('');choose('object_removed')}}>{tx("Objet retiré, colis accepté")}</button>
  </div>}
  {error&&<p role="alert">{tx(error)}</p>}
  {!choice&&!blocked&&children}
 </div>;
}
