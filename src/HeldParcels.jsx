import {useEffect,useState} from 'react';
import {Archive,ChevronRight,Search} from 'lucide-react';
import {cloudRPC} from './cloud.js';
import {useTeamText} from './TeamLanguage';

export function exactHeldTracking(raw){
 const value=String(raw).toUpperCase().replace(/[-\s]/g,'');
 return /^TG[A-F0-9]{20}$/.test(value)?'TG-'+value.slice(2).match(/.{4}/g).join('-'):null;
}
export function HeldParcels({onOpen,rpc=cloudRPC}){
 const tx=useTeamText();
 const [open,setOpen]=useState(false),[raw,setRaw]=useState(''),[query,setQuery]=useState(''),[next,setNext]=useState(null),[rows,setRows]=useState([]);
 const [error,setError]=useState(''),[busy,setBusy]=useState(false),[version,reload]=useState(0);
 useEffect(()=>{
  if(!open)return;
  let alive=true;
  setBusy(true);setError('');setRows([]);setNext(null);
  rpc('cp_admin_held_parcels',query?{p_tracking_number:query}:{}).then(result=>{
   if(!Array.isArray(result?.parcels))throw Error();
   if(alive){setRows(result.parcels);setNext(result.next_cursor??null);}
  }).catch(()=>{if(alive)setError('Les colis mis de côté n’ont pas pu être chargés.');})
   .finally(()=>{if(alive)setBusy(false);});
  return()=>{alive=false};
 },[open,query,rpc,version]);
 async function more(){
  if(!next||busy)return;
  setBusy(true);setError('');
  try{
   const result=await rpc('cp_admin_held_parcels',{p_before_created_at:next.created_at,p_before_id:next.id});
   if(!Array.isArray(result?.parcels))throw Error();
   setRows(previous=>[...previous,...result.parcels.filter(item=>!previous.some(old=>old.id===item.id))]);
   setNext(result.next_cursor??null);
  }catch{setError('Les colis mis de côté n’ont pas pu être chargés.');}
  finally{setBusy(false);}
 }
 function search(event){
  event.preventDefault();
  const code=exactHeldTracking(raw);
  if(raw.trim()&&!code){setError('Saisissez le numéro de suivi complet.');return;}
  if((code??'')===query)reload(value=>value+1);else setQuery(code??'');
 }
 return <section className="cp-admin-parcel-ops" aria-label={tx('Colis mis de côté')}>
  <button type="button" className="btn secondary cp-admin-parcel-ops-toggle" aria-expanded={open} disabled={busy} onClick={()=>setOpen(!open)}>
   <Archive size={17} aria-hidden="true"/>{tx('Colis mis de côté')}
  </button>
  {open&&<div className="cp-admin-parcel-ops-body">
   <form onSubmit={search} className="flow">
    <label className="field">{tx('Recherche par numéro de suivi')}<input dir="ltr" type="search" value={raw} onChange={event=>setRaw(event.target.value)} maxLength={70} disabled={busy}/></label>
    <div className="row"><button className="btn secondary" disabled={busy}><Search size={16} aria-hidden="true"/>{tx('Rechercher')}</button>
    {!!query&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>{setRaw('');setQuery('');}}>{tx('Voir tous les colis mis de côté')}</button>}</div>
   </form>
   {error&&<p role="alert">{tx(error)}</p>}
   {busy&&<p role="status">{tx('Communication avec le serveur…')}</p>}
   {!busy&&!error&&!rows.length&&<p role="status">{tx('Aucun colis mis de côté pour cette recherche.')}</p>}
   {!!rows.length&&<ul className="records">{rows.map(parcel=><li key={parcel.id}>
    <button type="button" className="record cp-parcel-row" disabled={busy} onClick={()=>onOpen(parcel)}>
     <span className="cp-parcel-copy"><strong dir="auto">{parcel.data?.ref||parcel.data?.recipient?.city||tx('Colis')}</strong><bdi>{parcel.tracking_number}</bdi></span>
     <ChevronRight size={17} aria-hidden="true"/>
    </button>
   </li>)}</ul>}
   {!query&&next&&<button type="button" className="btn secondary" disabled={busy} onClick={more}>{tx('Charger les colis suivants')}</button>}
  </div>}
 </section>;
}
