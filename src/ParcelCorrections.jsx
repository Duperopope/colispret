import {useEffect,useState} from 'react';
import {ArrowRightLeft,Pencil} from 'lucide-react';
import {Dialog} from './common.jsx';
import {ClientNameFields} from './ClientNameFields.jsx';
import {cloudRPC} from './cloud.js';
import {useTeamText} from './TeamLanguage';
import {clientName} from './client-names.js';

const stages=['draft','received','labelled','stored'];
const reasonLabel='Motif de la correction';
const errorText=e=>e.code==='40001'?'Ce colis a changé. Fermez puis rechargez la fiche avant de réessayer.':
 e.code==='42501'?'Ce compte n’a plus le droit de corriger ce colis.':
 e.code==='55000'?'Ce colis ne peut plus être corrigé ici.':
 e.status===0?'Correction non confirmée. Rechargez la fiche avant de réessayer.':e.message;

export function ParcelContactButtons({parcel,actor,admin,busy,onOpen}){
 const tx=useTeamText(),[granted,setGranted]=useState(false);
 const onDraft=actor.role==='agency'&&parcel.source_site_id===actor.site_id&&parcel.status==='draft'&&!parcel.deposit_receipt_id;
 useEffect(()=>{
  let active=true;setGranted(false);
  if(onDraft&&!admin)cloudRPC('cp_my_parcel_permissions').then(r=>{if(active)setGranted(r?.correct_contacts===true)}).catch(()=>{});
  return()=>{active=false;};
 },[onDraft,admin,actor.user_id,parcel.id]);
 if(actor.role!=='agency'||parcel.source_site_id!==actor.site_id||parcel.deposit_receipt_id||!(admin&&stages.includes(parcel.status)||onDraft&&granted))return null;
 return <div className="cp-edit-actions">
  <button type="button" className="btn text" disabled={busy} onClick={()=>onOpen('sender')}><Pencil size={16} aria-hidden="true"/>{tx("Modifier l’expéditeur")}</button>
  <button type="button" className="btn text" disabled={busy} onClick={()=>onOpen('recipient')}><Pencil size={16} aria-hidden="true"/>{tx("Modifier le destinataire")}</button>
 </div>;
}

export function ParcelDispatchButton({parcel,actor,admin,busy,onOpen}){
 const tx=useTeamText();
 return admin&&actor.role==='agency'&&parcel.source_site_id===actor.site_id&&stages.includes(parcel.status)&&
  <button type="button" className="btn secondary cp-edit-dispatch" disabled={busy} onClick={onOpen}><ArrowRightLeft size={17} aria-hidden="true"/>{tx("Modifier l’affectation du transport")}</button>;
}

const fields=[
 ['address','Numéro et rue',64,true],['city','Ville',40,true],['postalCode','Code postal',16,false],['phone','Téléphone (facultatif)',32,false],
];
const dispatchOf=p=>({profile_id:p.transport?.profile_id||null,vehicle_id:p.transport?.vehicle_id||null,carrier_id:p.carrier_user_id||null});
const fleetName=p=>[p?.company,[p?.first_name,p?.last_name].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
const optionText=p=>[p.identifier,p.label].filter(Boolean).join(' · ');

export function ParcelCorrectionDialog({kind,parcel,onClose,onChanged}){
 const tx=useTeamText(),dispatch=kind==='dispatch';
 const from=parcel.data[kind]||{};
 const [values,setValues]=useState({...from}),[reason,setReason]=useState('');
 const expected=dispatchOf(parcel);
 const [profile,setProfile]=useState(expected.profile_id||''),[vehicle,setVehicle]=useState(expected.vehicle_id||''),[carrier,setCarrier]=useState(expected.carrier_id||'');
 const [choices,setChoices]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[blocked,setBlocked]=useState(false);
 useEffect(()=>{
  let active=true;
  if(dispatch)cloudRPC('cp_dispatch_options').then(r=>{
   if(!Array.isArray(r?.profiles)||!Array.isArray(r?.carriers))throw Error();
   if(active)setChoices(r);
  }).catch(()=>{if(active)setError('Impossible de charger les transporteurs. Réessayez.')});
  return()=>{active=false;};
 },[dispatch]);
 const selected=choices?.profiles.find(x=>x.id===profile),allowedCarrier=choices?.carriers.find(x=>x.user_id===selected?.carrier_user_id);
 const vehicles=selected?.vehicles||[];
 const currentContact=clientName(values);
 const target={profile_id:profile||null,vehicle_id:vehicle||null,carrier_id:carrier||null};
 const valid=dispatch?selected&&(!vehicle||vehicles.some(x=>x.id===vehicle))&&(!carrier||allowedCarrier?.user_id===carrier)&&
   (target.profile_id!==expected.profile_id||target.carrier_id!==expected.carrier_id||target.vehicle_id!==expected.vehicle_id):
  !!(currentContact.name&&values.address?.trim()&&values.city?.trim()&&values.country?.trim());
 const canSave=Boolean(valid&&reason.trim().length>=3&&!busy&&!blocked);
 async function save(e){
  e.preventDefault();if(!canSave)return;
  setBusy(true);setError('');
  try{
   const base={p_parcel_id:parcel.id,p_expected_status:parcel.status,p_reason:reason.trim()};
   let result;
   if(dispatch){
    result=await cloudRPC('cp_correct_parcel_dispatch',{...base,p_expected:expected,p_profile_id:profile,p_vehicle_id:vehicle||null,p_carrier_id:carrier||null});
    const seen=dispatchOf(result||{});
    if(seen.profile_id!==target.profile_id||seen.vehicle_id!==target.vehicle_id||seen.carrier_id!==target.carrier_id)throw Error('Correction non confirmée. Rechargez la fiche avant de réessayer.');
   }else{
    const address=Object.fromEntries(Object.entries({...values,...currentContact}).filter(([k,v])=>['name','firstName','lastName','address','city','postalCode','country','phone'].includes(k)&&typeof v==='string'&&v.trim()).map(([k,v])=>[k,v.trim()]));
    result=await cloudRPC('cp_correct_parcel_contact',{...base,p_party:kind,p_expected_contact:from,p_contact:address});
    if(!result?.data?.[kind]||Object.entries(address).some(([k,v])=>result.data[kind][k]!==v))throw Error('Correction non confirmée. Rechargez la fiche avant de réessayer.');
   }
   if(result?.id!==parcel.id)throw Error('Correction non confirmée. Rechargez la fiche avant de réessayer.');
   onChanged(result,dispatch?'Affectation du transport mise à jour.':'Coordonnées du colis mises à jour.');
  }catch(e){if([0,401,403,409,55000].includes(e.status)||['40001','42501','55000'].includes(e.code))setBlocked(true);setError(errorText(e));}
  finally{setBusy(false);}
 }
 function changeProfile(e){setProfile(e.target.value);setCarrier('');setVehicle('');}
 return <Dialog wide title={tx(dispatch?'Modifier l’affectation du transport':kind==='sender'?'Modifier l’expéditeur':'Modifier le destinataire')} close={()=>{if(!busy)onClose()}} className="cp-edit-dialog">
  <form className="body flow cp-edit-form" onSubmit={save} aria-busy={busy}>
   <fieldset disabled={busy||blocked}>
    {dispatch?<>{!choices&&!error&&<p role="status">{tx("Chargement des fiches…")}</p>}
     {choices&&<div className="cp-edit-grid">
      <label className="field">{tx("Fiche transporteur")}<select aria-label={tx("Fiche transporteur")} required value={profile} onChange={changeProfile}>
       <option value="">{tx("Choisir un transporteur")}</option>
       {choices.profiles.map(p=><option key={p.id} value={p.id}>{fleetName(p)}</option>)}
      </select></label>
      <label className="field">{tx("Véhicule")}<select aria-label={tx("Véhicule")} value={vehicle} onChange={e=>setVehicle(e.target.value)} disabled={!selected}>
       <option value="">{tx("Aucun véhicule pour le moment")}</option>
       {vehicle&&!vehicles.some(v=>v.id===vehicle)&&<option value={vehicle} disabled>{tx("Véhicule indisponible")}</option>}
       {vehicles.map(v=><option key={v.id} value={v.id}>{optionText(v)}</option>)}
      </select></label>
      <label className="field">{tx("Compte du conducteur")}<select aria-label={tx("Compte du conducteur")} value={carrier} onChange={e=>setCarrier(e.target.value)} disabled={!selected}>
       <option value="">{tx("Aucun compte")}</option>
       {carrier&&carrier!==allowedCarrier?.user_id&&<option value={carrier} disabled>{tx("Compte indisponible")}</option>}
       {allowedCarrier&&<option value={allowedCarrier.user_id}>{allowedCarrier.operator_id}</option>}
      </select></label>
      {selected&&!allowedCarrier&&<small>{tx("Aucun compte lié. Le conducteur a besoin d’un compte pour scanner les colis.")}</small>}
     </div>}
    </>:<>
     <ClientNameFields prefix={kind} value={values} onChange={setValues}/>
     <div className="cp-edit-grid">
      {fields.map(([name,label,max,required])=><label key={name} className="field">{tx(label)}
       <input value={values[name]??''} required={required||name==='postalCode'&&values.country?.toLowerCase()==='france'} maxLength={max}
        pattern={name==='postalCode'&&values.country?.toLowerCase()==='france'?'[0-9]{5}':undefined} type={name==='phone'?'tel':'text'}
        onChange={e=>setValues(prev=>({...prev,[name]:e.target.value}))}/>
      </label>)}
      <label className="field">{tx('Pays')}<input value={values.country??''} maxLength={40} required readOnly={Boolean(from.country)}
       onChange={e=>setValues(prev=>({...prev,country:e.target.value}))}/></label>
     </div>
     <small>{tx("La modification concerne ce colis, pas le carnet clients. Si tu as déjà imprimé ses documents, réimprime-les.")}</small>
    </>}
    <label className="field">{tx(reasonLabel)}<input value={reason} onChange={e=>setReason(e.target.value)} minLength={3} maxLength={120} required/></label>
   </fieldset>
   {error&&<p role="alert">{tx(error)}</p>}
   <div className="cp-edit-actions">
    <button className="btn secondary" type="button" disabled={busy} onClick={onClose}>{tx("Annuler")}</button>
    <button className="btn primary" type="submit" disabled={!canSave}>{tx(busy?'Enregistrement…':'Enregistrer la correction')}</button>
   </div>
  </form>
 </Dialog>;
}
