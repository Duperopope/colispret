import {useEffect,useRef,useState} from 'react';
import {cloudRPC} from './cloud.js';
import './ContactBook.css';

const labels={name:'Nom et prénom',address:'Numéro et rue',city:'Ville',postalCode:'Code postal',country:'Pays',phone:'Téléphone'};
const limits={name:64,address:64,city:40,postalCode:16,country:40,phone:32};
const kinds={sender:'Expéditeurs',recipient:'Destinataires'};
const first=kind=>({name:'',address:'',city:'',postalCode:'',country:kind==='sender'?'France':'Maroc',phone:''});
export const saveContact=(kind,address,id=null)=>cloudRPC('cp_save_contact',{p_kind:kind,p_address:Object.fromEntries(Object.keys(labels).filter(k=>String(address[k]??'').trim()).map(k=>[k,String(address[k]).trim()])),p_id:id});

function Results({kind,onContact,select=false,refresh=0}) {
 const [input,edit]=useState(''),[query,setQuery]=useState(''),[rows,setRows]=useState([]),[cursor,setCursor]=useState(null);
 const [busy,working]=useState(true),[error,fail]=useState(''),[retry,count]=useState(0);
 const request=useRef(0);
 async function load(q,after) {
  const turn=++request.current;
  fail('');working(true);
  try{
   const result=await cloudRPC('cp_search_contacts',{p_kind:kind,p_query:q,p_after:after,p_limit:20});
   if(turn===request.current){setRows(old=>after?[...old,...result.contacts]:result.contacts);setCursor(result.next);}
  }catch(e){if(turn===request.current)fail(e.message);}
  finally{if(turn===request.current)working(false);}
 }
 useEffect(()=>{setRows([]);setCursor(null);load(query,null);return()=>{request.current++};},[kind,query,refresh,retry]);
 function search() { const clean=input.trim();if(clean===query)count(n=>n+1);else setQuery(clean); }
 return <div className="cp-address-book flow">
  <div className="row cp-contact-search">
   <label className="field">{'Rechercher un '+(kind==='sender'?'expéditeur':'destinataire')}
    <input type="search" value={input} onChange={e=>edit(e.target.value)} maxLength={100} autoComplete="off"
     onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();search();}}}/>
   </label>
   <button className="btn secondary" type="button" onClick={search}>Rechercher</button>
  </div>
  {busy&&<p role="status">Recherche…</p>}
  {error&&<p role="alert">{error}</p>}
  {!busy&&!error&&!rows.length&&<p role="status">Aucune fiche trouvée.</p>}
  {!!rows.length&&<ul className="cp-contact-results">{rows.map(c=><li key={c.id}>
    <div><strong>{c.address.name}</strong><div>{[c.address.address,c.address.postalCode,c.address.city,c.address.country].filter(Boolean).join(' · ')}</div></div>
    <button className="btn secondary" type="button" aria-label={(select?'Choisir ':'Modifier ')+c.address.name} onClick={()=>onContact(c)}>{select?'Choisir':'Modifier'}</button>
   </li>)}</ul>}
  {cursor&&<button className="btn secondary" type="button" disabled={busy} onClick={()=>load(query,cursor)}>Afficher la suite</button>}
 </div>;
}

export function SelectContact({kind,onSelect}) {
 const [open,setOpen]=useState(false);
 const title=kind==='sender'?'Choisir un expéditeur dans le carnet':'Choisir un destinataire dans le carnet';
 return <div className="cp-contact-picker">
  <button type="button" className="btn secondary" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Masquer le carnet':title}</button>
  {open&&<Results kind={kind} select onContact={c=>{onSelect(c.address);setOpen(false);}}/>}
 </div>;
}

function ContactEditor({kind,contact,close}) {
 const [address,set]=useState(()=>({...first(kind),...contact?.address}));
 const [busy,wait]=useState(false),[error,fail]=useState(''),[remove,confirm]=useState(false);
 async function submit(e) {
  e.preventDefault();wait(true);fail('');
  try{await saveContact(kind,address,contact?.id);close('Fiche enregistrée.');}catch(x){fail(x.message);}finally{wait(false);}
 }
 async function deleteContact() {
  wait(true);fail('');
  try{await cloudRPC('cp_delete_contact',{p_kind:kind,p_id:contact.id});close('Fiche supprimée du carnet.');}catch(x){fail(x.message);}finally{wait(false);}
 }
 return <form className="flow" onSubmit={submit}>
  <h3>{contact?.id?'Modifier la fiche':'Nouvelle fiche'}</h3>
  <div className="grid">{Object.entries(labels).map(([field,label])=><label className="field" key={field}>{label}
   <input required={['name','address','city','country'].includes(field)} type={field==='phone'?'tel':'text'} maxLength={limits[field]}
    value={address[field]} onChange={e=>set(a=>({...a,[field]:e.target.value}))}/>
  </label>)}</div>
  {error&&<p role="alert">{error}</p>}
  <div className="row">
   <button className="btn primary" disabled={busy}>Enregistrer la fiche</button>
   <button className="btn secondary" type="button" disabled={busy} onClick={()=>close()}>Annuler</button>
   {contact?.id&&!remove&&<button className="btn danger" type="button" disabled={busy} onClick={()=>confirm(true)}>Supprimer la fiche</button>}
  </div>
  {remove&&<div className="flow"><p>Supprimer cette fiche du carnet de l’agence ? Les colis déjà enregistrés conservent leurs adresses.</p>
   <button className="btn danger" type="button" disabled={busy} onClick={deleteContact}>Confirmer la suppression</button>
   <button className="btn secondary" type="button" disabled={busy} onClick={()=>confirm(false)}>Garder la fiche</button>
  </div>}
 </form>;
}

export function ContactBook({onClose}) {
 const [kind,choose]=useState('sender'),[edit,setEdit]=useState(null),[notice,say]=useState(''),[refresh,count]=useState(0);
 function close(message) {if(message){say(message);count(x=>x+1);}setEdit(null);}
 return <section className="flow" aria-label="Carnet partagé">
  <div className="row">
   <h2>Carnet partagé</h2>
   {onClose&&<button type="button" className="btn secondary" onClick={onClose}>Retour aux colis</button>}
  </div>
  <p>Les fiches sont accessibles uniquement aux opérateurs de votre agence. Les adresses de l’ancien carnet local ne sont pas importées.</p>
  {notice&&<p role="status">{notice}</p>}
  {edit?<ContactEditor kind={kind} contact={edit} close={close}/>:<>
   <div className="row">{Object.entries(kinds).map(([key,title])=><button type="button" key={key} aria-pressed={kind===key}
    className={'btn '+(kind===key?'primary':'secondary')} onClick={()=>{choose(key);say('');}}>{title}</button>)}
    <button type="button" className="btn secondary" onClick={()=>setEdit({})}>Nouvelle fiche</button>
   </div>
   <Results kind={kind} key={kind} onContact={setEdit} refresh={refresh}/>
  </>}
 </section>;
}
