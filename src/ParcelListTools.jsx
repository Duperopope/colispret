import {useId} from 'react';
import {ListChecks,MapPin,Printer,Search} from 'lucide-react';
import {useTeamText} from './TeamLanguage';
import {normalize} from './common.jsx';
import {managementSteps,managementStatusOf,managementLabel,ParcelStatusSummary} from './ParcelManagementStatus.jsx';
import './BatchPrint.css';

export const batchLimit=30;
export function storageSpot(parcel){
 if(parcel?.status!=='stored'||parcel.open_office_transfer?.state==='dispatched')return '';
 const spot=parcel.storage_location||(Array.isArray(parcel.events)?parcel.events.find(event=>event.status==='stored')?.location:null);
 return typeof spot==='string'?spot.trim().slice(0,80):'';
}
export function StorageSpot({parcel}){
 const tx=useTeamText(),spot=storageSpot(parcel);
 if(parcel?.open_office_transfer?.state==='dispatched')return <small className="cp-batch-storage">{tx('Transfert entre bureaux en cours')}</small>;
 return spot?<small className="cp-batch-storage"><MapPin size={14} aria-hidden="true"/><span>{tx('Réserve')} : <bdi>{spot}</bdi></span></small>:null;
}
const matches=(p,input)=>{
 const needle=normalize(input).trim();
 if(!needle)return true;
 const label=[p.data?.recipient?.city,p.data?.ref,p.tracking_number,storageSpot(p)].map(v=>normalize(v));
 const compact=needle.replace(/[\s-]/g,'');
 return label.some(v=>v.includes(needle))||(compact&&label[2].replace(/-/g,'').includes(compact));
};
export function visibleParcels(rows,query,order,language,statusFilter=''){
 const visible=rows.filter(p=>(!statusFilter||managementStatusOf(p)===statusFilter)&&matches(p,query));
 if(order==='recent')return visible;
 const collator=new Intl.Collator(language==='ary'?'ar-MA':'fr-FR',{sensitivity:'base',numeric:true});
 const city=p=>p.data?.recipient?.city?.trim()||'';
 const cityOrder=(a,b)=>{const first=city(a),second=city(b);return !first||!second?Number(!first)-Number(!second):collator.compare(first,second);};
 const position=p=>{const i=managementSteps.indexOf(managementStatusOf(p));return i===-1?managementSteps.length:i;};
 if(order==='storage')return visible.sort((a,b)=>{
  const left=storageSpot(a),right=storageSpot(b);
  return (!left||!right?Number(!left)-Number(!right):collator.compare(left,right))||cityOrder(a,b);
 });
 return visible.sort(order==='status'?(a,b)=>position(a)-position(b)||cityOrder(a,b):cityOrder);
}

export function ParcelListTools({query,onQuery,order,onOrder,statusFilter,onStatusFilter,opened,onToggle,partial,canBatch,batch,busy,onStart,onCancel,onPreview,hiddenCount}){
 const tx=useTeamText(), id=useId();
 return <div className="cp-list-tools">
  <div className="row cp-list-quick">
   <button type="button" className="btn secondary" aria-expanded={opened} aria-controls={id+'-filter'} disabled={busy} onClick={onToggle}><Search size={17} aria-hidden="true"/>{tx('Rechercher ou trier')}</button>
   {canBatch&&!batch&&<button type="button" className="btn secondary" disabled={busy} onClick={onStart}><ListChecks size={17} aria-hidden="true"/>{tx('Impression par lot')}</button>}
  </div>
  <div id={id+'-filter'} className="cp-list-filters" hidden={!opened}>
   <label className="field">{tx('Recherche dans les colis affichés')}<input type="search" disabled={busy} value={query} onChange={event=>onQuery(event.target.value)} placeholder={tx('Code, référence, ville ou réserve')} maxLength={70}/></label>
   <label className="field">{tx('Trier les colis affichés')}<select disabled={busy} value={order} onChange={event=>onOrder(event.target.value)}>
    <option value="recent">{tx('Plus récents')}</option>
    <option value="city">{tx('Ville de destination')}</option>
    <option value="status">{tx('Étape du colis')}</option>
    <option value="storage">{tx('Zone de stockage')}</option>
   </select></label>
   {onStatusFilter&&<label className="field">{tx('Filtrer par statut de gestion')}<select aria-label={tx('Filtrer par statut de gestion')}
    disabled={busy} value={statusFilter} onChange={event=>onStatusFilter(event.target.value)}>
    <option value="">{tx('Tous les statuts')}</option>
    {managementSteps.map(stage=><option key={stage} value={stage}>{managementLabel(stage,tx)}</option>)}
   </select></label>}
   {partial&&<p className="hint">{tx('La recherche ne couvre que les colis déjà chargés.')}</p>}
  </div>
  {batch&&<div className="cp-batch-bar">
   <p role="status"><strong>{batch.length} {tx('colis sélectionnés')}</strong>
    {hiddenCount>0&&<small>{hiddenCount} {tx('hors des résultats affichés')}</small>}
    {batch.length>=batchLimit&&<small>{tx('Limite de 30 colis atteinte')}</small>}
   </p>
   <div className="row">
    <button type="button" className="btn secondary" disabled={busy} onClick={onCancel}>{tx('Quitter la sélection')}</button>
    <button type="button" className="btn primary" disabled={!batch.length||busy} onClick={onPreview}><Printer size={17} aria-hidden="true"/>{tx('Aperçu du lot')}</button>
   </div>
  </div>}
 </div>;
}

export function BatchParcelRow({parcel,label,checked,disabled,onChange}){
 const tx=useTeamText(), ref=parcel.tracking_number;
 return <label className="record cp-parcel-row cp-batch-row">
  <input type="checkbox" checked={checked} disabled={disabled} onChange={onChange}
   aria-label={tx('Sélectionner le colis')+' '+label+(ref&&ref!==label?' · '+ref:'')}/>
  <span className="cp-parcel-copy"><strong dir="auto">{parcel.data.recipient?.city||tx('Colis')}</strong><bdi className="cp-parcel-reference">{label}</bdi><StorageSpot parcel={parcel}/></span>
  <ParcelStatusSummary parcel={parcel}/>
 </label>;
}
