import {useEffect,useRef,useState} from 'react';
import {Archive,ArchiveRestore,MapPin,Plus} from 'lucide-react';
import {cloudRPC} from './cloud.js';
import {Dialog} from './common.jsx';
import {useTeamText} from './TeamLanguage.jsx';
import './OfficeReservesAdmin.css';

const validReserve=r=>r&&typeof r.id==='string'&&typeof r.name==='string'&&typeof r.active==='boolean';
const failed='Action non confirmée. Rechargez les réserves avant de réessayer.';
const msg=e=>e.code==='23505'?'Ce nom est déjà utilisé dans ce bureau. Vous pouvez réactiver une réserve retirée.':
 e.code==='40001'?'Cette réserve a changé. Rechargez la liste avant de réessayer.':failed;

export function OfficeReservesAdmin({site,busy,rpc=cloudRPC}){
 const tx=useTeamText(),sending=useRef(false);
 const [open,setOpen]=useState(false),[items,setItems]=useState(null),[name,setName]=useState('');
 const [saving,setSaving]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
 useEffect(()=>{
  if(!open)return;
  let live=true;
  rpc('cp_admin_office_reserves',{p_site_id:site.id}).then(result=>{
   if(!Array.isArray(result)||!result.every(validReserve))throw Error();
   if(live){setError('');setItems(result);}
  }).catch(()=>{if(live)setError('Impossible de charger les réserves de ce bureau.');});
  return()=>{live=false;};
 },[open,site.id,refresh,rpc]);
 async function perform(task,expected,item){
  if(!items||saving||sending.current)return;
  sending.current=true;setSaving(true);setError('');setMessage('');
  try{
   const next=await task();
   if(!validReserve(next)||next.active!==expected||(item&&(next.id!==item.id||next.name!==item.name))||
    (!item&&next.name!==name.trim()))throw Error();
   setItems(previous=>[...previous.filter(r=>r.id!==next.id),next].sort((a,b)=>Number(b.active)-Number(a.active)||a.name.localeCompare(b.name)));
   if(!item)setName('');
   setMessage(item?(next.active?'Réserve réactivée.':'Réserve retirée. Les emplacements déjà enregistrés sont conservés.'):'Réserve ajoutée.');
  }catch(e){if(e.code!=='23505')setItems(null);setError(msg(e));}
  finally{sending.current=false;setSaving(false);}
 }
 function close(){if(!saving){setOpen(false);setItems(null);setError('');setMessage('');setName('');}}
 return <>
  <button type="button" className="btn text" disabled={busy} onClick={()=>setOpen(true)}><MapPin size={17} aria-hidden="true"/>{tx('Gérer les réserves')}</button>
  {open&&<Dialog title={tx('Réserves du bureau')} close={close} className="cp-office-reserve-dialog">
   <div className="body flow">
    <strong dir="auto">{site.name}</strong>
    <p>{tx('Donnez un nom aux zones de stockage de ce bureau. Les noms déjà utilisés dans le suivi resteront visibles.')}</p>
    {!items&&!error&&<p role="status">{tx('Chargement des réserves…')}</p>}
    {error&&<p role="alert">{tx(error)}</p>}
    {message&&<p role="status">{tx(message)}</p>}
    {!items&&error&&<button type="button" className="btn secondary" onClick={()=>{setError('');setRefresh(n=>n+1);}}>{tx('Recharger les réserves')}</button>}
    {items&&<>
     {!items.length?<p>{tx('Aucune réserve configurée. Le texte libre reste disponible pour ce bureau.')}</p>:
      <ul className="cp-office-reserve-list">{items.map(r=><li key={r.id}>
       <strong dir="auto">{r.name}</strong>
       <small>{tx(r.active?'Active':'Retirée')}</small>
       <button type="button" className="btn secondary" disabled={saving} onClick={()=>perform(()=>rpc('cp_admin_set_reserve_active',{
        p_site_id:site.id,p_reserve_id:r.id,p_expected_active:r.active,p_active:!r.active
       }),!r.active,r)} aria-label={tx(r.active?'Retirer la réserve':'Réactiver la réserve')+' : '+r.name}>
        {r.active?<Archive size={16} aria-hidden="true"/>:<ArchiveRestore size={16} aria-hidden="true"/>}
        {tx(r.active?'Retirer la réserve':'Réactiver la réserve')}
       </button>
      </li>)}</ul>}
     <form className="flow" onSubmit={e=>{e.preventDefault();if(name.trim())void perform(()=>rpc('cp_admin_add_reserve',{p_site_id:site.id,p_name:name.trim()}),true);}}>
      <label className="field">{tx('Nom de la réserve')}<input value={name} onChange={e=>setName(e.target.value)} maxLength={80} required disabled={saving}/></label>
      <button type="submit" className="btn primary" disabled={saving||!name.trim()}><Plus size={16} aria-hidden="true"/>{tx('Ajouter la réserve')}</button>
     </form>
    </>}
    <button className="btn secondary" type="button" disabled={saving} onClick={close}>{tx('Fermer')}</button>
   </div>
  </Dialog>}
 </>;
}
