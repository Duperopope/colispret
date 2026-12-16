import {useEffect,useState} from 'react';
import {cloudRPC} from './cloud.js';
import './OfficeProfiles.css';

const fields=[
 ['address','Numéro et rue',140,'text'],['postal_code','Code postal',16,'text'],
 ['city','Ville',64,'text'],['country','Pays',64,'text'],
 ['phone','Téléphone professionnel',32,'tel'],['email','E-mail professionnel',254,'email'],
];
const kind={agency:'Agence',depot:'Point de dépôt'};

export function OfficeProfiles({admin=false,onClose}) {
 const [offices,setOffices]=useState([]),[site,setSite]=useState(''),[editing,setEditing]=useState(null);
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState(''),[attempt,retry]=useState(0);
 useEffect(()=>{
  let live=true;
  setLoading(true);setError('');setEditing(null);setOffices([]);
  cloudRPC('cp_office_profiles').then(rows=>{
   if(live){setOffices(rows);setSite(rows?.[0]?.id||'');}
  }).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false);});
  return()=>{live=false};
 },[admin,attempt]);
 const office=offices.find(o=>o.id===site);
 async function submit(event) {
  event.preventDefault();
  if(!admin||!office||!editing||saving)return;
  setSaving(true);setError('');setNotice('');
  try{
   const updated=await cloudRPC('cp_set_office_profile',{
    p_site_id:office.id,
    ...Object.fromEntries(fields.map(([key])=>['p_'+key,editing[key].trim()]))
   });
   setOffices(list=>list.map(o=>o.id===updated.id?updated:o));
   setEditing(null);setNotice('Coordonnées du bureau enregistrées.');
  }catch(e){setError(e.message);}
  finally{setSaving(false);}
 }
 return <section className="cp-office-profiles flow" aria-label="Coordonnées des bureaux">
  <div className="row">
   <h2>{admin?'Coordonnées des bureaux':'Coordonnées de votre bureau'}</h2>
   {onClose&&<button type="button" className="btn secondary" onClick={onClose}>Fermer les coordonnées</button>}
  </div>
  {loading&&<p role="status">Chargement des bureaux…</p>}
  {notice&&<p role="status">{notice}</p>}
  {error&&<p role="alert">{error}</p>}
  {!loading&&error&&!office&&<button type="button" className="btn secondary" onClick={()=>retry(x=>x+1)}>Réessayer</button>}
  {!loading&&!error&&!office&&<p>Aucun bureau actif associé à ce compte.</p>}
  {admin&&offices.length>1&&<label className="field">Bureau
    <select value={site} disabled={!!editing} onChange={e=>{setSite(e.target.value);setNotice('');setError('');}}>
     {offices.map(o=><option key={o.id} value={o.id}>{o.name} · {kind[o.kind]}</option>)}
    </select>
   </label>}
  {office&&<div className="flow">
   <h3>{office.name}</h3>
   {editing?<form className="flow" onSubmit={submit}>
    <p>Indiquez uniquement les coordonnées professionnelles du bureau. Les mentions légales des bons de dépôt ne changent pas.</p>
    <div className="grid">{fields.map(([id,label,max,type])=><label key={id} className="field">{label}
     <input type={type} maxLength={max} autoComplete="off" disabled={saving} value={editing[id]}
      onChange={e=>setEditing({...editing,[id]:e.target.value})}/>
    </label>)}</div>
    <div className="row">
     <button className="btn primary" disabled={saving}>Enregistrer les coordonnées</button>
     <button type="button" className="btn secondary" disabled={saving} onClick={()=>{setEditing(null);setError('');}}>Annuler</button>
    </div>
   </form>:<>
    {fields.some(([id])=>office[id])?<address className="cp-office-address">
     {office.address&&<div>{office.address}</div>}
     {(office.postal_code||office.city)&&<div>{[office.postal_code,office.city].filter(Boolean).join(' ')}</div>}
     {office.country&&<div>{office.country}</div>}
     {office.phone&&<div>Tél. {office.phone}</div>}
     {office.email&&<div>{office.email}</div>}
    </address>:<p>Coordonnées professionnelles non renseignées.</p>}
    {admin&&<button type="button" className="btn secondary" onClick={()=>{setEditing(office);setNotice('');}}>Modifier les coordonnées</button>}
   </>}
  </div>}
 </section>;
}
