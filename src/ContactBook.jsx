import {ArrowLeft,Check,Pencil,Search,UserPlus} from 'lucide-react';
import {useTeamText} from './TeamLanguage';
import {useEffect,useRef,useState} from 'react';
import {cloudRPC} from './cloud.js';
import {ClientNameFields} from './ClientNameFields.jsx';
import {clientName} from './client-names.js';
import './ContactBook.css';

const labels={address:'Numéro et rue',city:'Ville',postalCode:'Code postal',country:'Pays',phone:'Téléphone'};
const limits={address:64,city:40,postalCode:16,country:40,phone:32};
const first=()=>({name:'',address:'',city:'',postalCode:'',country:'France',phone:''});
export const saveContact=(address,id=null)=>cloudRPC('cp_save_contact',{p_kind:'customer',p_address:{...clientName(address),...Object.fromEntries(Object.keys(labels).filter(k=>String(address[k]??'').trim()).map(k=>[k,String(address[k]).trim()]))},p_id:id});

function Results({onContact,select=false,refresh=0}) {
 const tx=useTeamText();
 const [input,edit]=useState(''),[query,setQuery]=useState(''),[rows,setRows]=useState([]),[cursor,setCursor]=useState(null);
 const [busy,working]=useState(true),[error,fail]=useState(''),[retry,count]=useState(0);
 const request=useRef(0);
 async function load(q,after) {
  const turn=++request.current;
  fail('');working(true);
  try{
   const result=await cloudRPC('cp_search_contacts',{p_kind:'customer',p_query:q,p_after:after,p_limit:20});
   if(turn===request.current){setRows(old=>after?[...old,...result.contacts]:result.contacts);setCursor(result.next);}
  }catch(e){if(turn===request.current)fail(e.message);}
  finally{if(turn===request.current)working(false);}
 }
 useEffect(()=>{setRows([]);setCursor(null);load(query,null);return()=>{request.current++};},[query,refresh,retry]);
 function search() { const clean=input.trim();if(clean===query)count(n=>n+1);else setQuery(clean); }
 return <div className="cp-address-book flow">
  <div className="row cp-contact-search">
   <label className="field">{tx("Rechercher un client")}<input type="search" value={input} onChange={e=>edit(e.target.value)} maxLength={100} autoComplete="off"
     onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();search();}}}/>
   </label>
   <button className="btn secondary cp-op-icon" type="button" aria-label={tx("Rechercher")} title={tx("Rechercher")} onClick={search}><Search size={18} aria-hidden="true"/></button>
  </div>
  {busy&&<p role="status">{tx("Recherche…")}</p>}
  {error&&<p role="alert">{tx(error)}</p>}
  {!busy&&!error&&!rows.length&&<p role="status">{tx("Aucune fiche trouvée.")}</p>}
  {!!rows.length&&<ul className="cp-contact-results">{rows.map(c=><li key={c.id}>
    <div><strong>{c.address.name}</strong><div>{[c.address.address,c.address.postalCode,c.address.city,c.address.country].filter(Boolean).join(' · ')}</div></div>
    <button className="btn secondary cp-op-icon" type="button" aria-label={tx(select?"Choisir":"Modifier")+' '+c.address.name} title={tx(select?"Choisir":"Modifier")} onClick={()=>onContact(c)}>{select?<Check size={18} aria-hidden="true"/>:<Pencil size={18} aria-hidden="true"/>}</button>
   </li>)}</ul>}
  {cursor&&<button className="btn secondary" type="button" disabled={busy} onClick={()=>load(query,cursor)}>{tx("Afficher la suite")}</button>}
 </div>;
}

export function SelectContact({kind,onSelect}) {
 const tx=useTeamText();
 const [open,setOpen]=useState(false);
 const title=kind==='sender'?'Choisir un expéditeur dans le carnet':'Choisir un destinataire dans le carnet';
 return <div className="cp-contact-picker">
  <button type="button" className="btn secondary" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?tx("Masquer le carnet"):title}</button>
  {open&&<Results select onContact={c=>{onSelect(c.address);setOpen(false);}}/>}
 </div>;
}

function ContactEditor({contact,close}) {
 const tx=useTeamText();
 const [address,set]=useState(()=>({...first(),...contact?.address}));
 const [busy,wait]=useState(false),[error,fail]=useState(''),[remove,confirm]=useState(false);
 async function submit(e) {
  e.preventDefault();wait(true);fail('');
  try{await saveContact(address,contact?.id);close('Fiche enregistrée.');}catch(x){fail(x.code==='23505'?'Une autre fiche contient exactement ces coordonnées. Elle a été conservée.':x.message);}finally{wait(false);}
 }
 async function deleteContact() {
  wait(true);fail('');
  try{await cloudRPC('cp_delete_contact',{p_kind:'customer',p_id:contact.id});close('Fiche supprimée du carnet.');}catch(x){fail(x.message);}finally{wait(false);}
 }
 return <form className="flow" onSubmit={submit}>
  <h3>{contact?.id?tx("Modifier la fiche"):tx("Nouvelle fiche")}</h3>
  <div className="grid"><ClientNameFields value={address} onChange={set}/>{Object.entries(labels).map(([field,label])=><label className="field" key={field}>{tx(label)}
   <input required={['address','city','country'].includes(field)} type={field==='phone'?'tel':'text'} maxLength={limits[field]}
    value={address[field]} onChange={e=>set(a=>({...a,[field]:e.target.value}))}/>
  </label>)}</div>
  {error&&<p role="alert">{tx(error)}</p>}
  <div className="row">
   <button className="btn primary" disabled={busy}>{tx("Enregistrer la fiche")}</button>
   <button className="btn secondary" type="button" disabled={busy} onClick={()=>close()}>{tx("Annuler")}</button>
   {contact?.id&&!remove&&<button className="btn danger" type="button" disabled={busy} onClick={()=>confirm(true)}>{tx("Supprimer la fiche")}</button>}
  </div>
  {remove&&<div className="flow"><p>{tx("Supprimer cette fiche du carnet de l’agence ? Les colis déjà enregistrés conservent leurs adresses.")}</p>
   <button className="btn danger" type="button" disabled={busy} onClick={deleteContact}>{tx("Confirmer la suppression")}</button>
   <button className="btn secondary" type="button" disabled={busy} onClick={()=>confirm(false)}>{tx("Garder la fiche")}</button>
  </div>}
 </form>;
}

export function ContactBook({onClose}) {
 const tx=useTeamText();
 const [edit,setEdit]=useState(null),[notice,say]=useState(''),[refresh,count]=useState(0);
 function close(message) {if(message){say(message);count(x=>x+1);}setEdit(null);}
 return <section className="flow" aria-label={tx("Carnet clients")}>
  <div className="row cp-op-heading">
   {onClose&&<button type="button" className="btn secondary cp-op-icon" aria-label={tx("Retour aux colis")} title={tx("Retour aux colis")} onClick={onClose}><ArrowLeft size={18} aria-hidden="true" className="cp-op-back"/></button>}
   <h2>{tx("Carnet clients")}</h2>
   {!edit&&<button type="button" className="btn primary" onClick={()=>setEdit({})}><UserPlus size={18} aria-hidden="true"/>{tx("Nouvelle fiche")}</button>}
  </div>
  {notice&&<p role="status">{tx(notice)}</p>}
  {edit?<ContactEditor contact={edit} close={close}/>:<>
   <Results onContact={setEdit} refresh={refresh}/>
   <details className="cp-op-disclosure"><summary>{tx("À propos du carnet")}</summary><p>{tx("Une fiche peut servir d’expéditeur ou de destinataire. Ce carnet est réservé aux opérateurs de votre agence.")}</p></details>
  </>}
 </section>;
}
