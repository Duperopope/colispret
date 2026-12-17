import {KangarooBackdrop} from './KangarooBackdrop';
import {useEffect,useRef,useState} from 'react';
import {ArrowRight,ArrowUpRight,Box,Check,Clock3,LockKeyhole,MapPin,Search,Truck} from 'lucide-react';
import {trackPublic} from './cloud';
import {InstallAction} from './WebInstall';
import {LandingPresentation} from './LandingPresentation';
import './landing.css';

const base=import.meta.env.BASE_URL;
const stages={
 draft:'Enregistrement',ready:'En préparation',received:'Colis déposé',labelled:'Colis étiqueté',stored:'En attente d’enlèvement',
 collected:'Pris en charge',sent:'En cours de transport',transit:'En cours de transport',
 depot:'Arrivé au point de retrait',delivered:'Remis au destinataire',returned:'Retourné'
};
const steps=[['Le dépôt','Votre colis est enregistré par TATA GOLDEN.',Box],
 ['Le transport','Il est pris en charge en direction de sa destination.',Truck],
 ['La remise','Le colis arrive au point de retrait avant d’être remis.',MapPin]];
function clean(value,max){return typeof value==='string'?value.trim().slice(0,max):'';}
function stage(value){const key=clean(value,60);return Object.hasOwn(stages,key)?stages[key]:key||'En cours';}
function time(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return '';
 const date=new Date(value+'T12:00:00Z');
 return Number.isNaN(date.valueOf())?'':new Intl.DateTimeFormat('fr-FR',{dateStyle:'long',timeZone:'Europe/Paris'}).format(date);
}
export function PublicBrand(){
 return <a className="tg-brand" href={base} aria-label="TATA GOLDEN, accueil">
  <img src={base+'logo.svg'} width="48" height="48" alt=""/>
  <span><strong>TATA GOLDEN</strong><small>France → Maroc</small></span>
 </a>;
}
function Result({data}){
 const updated=time(data.updated_at);
 const history=Array.isArray(data.history)?data.history.slice(0,20).filter(x=>x&&typeof x.status==='string'):[];
 return <div className="tg-result">
  <strong><Check size={18} aria-hidden="true"/>{stage(data.status)}</strong>
  {updated&&<p><Clock3 size={16} aria-hidden="true"/>Mis à jour le {updated}</p>}
  {history.length>0&&<details><summary>Voir les étapes enregistrées</summary><ol>
   {history.map((event,i)=><li key={i}>{stage(event.status)}{time(event.updated_at||event.at)?' · '+time(event.updated_at||event.at):''}</li>)}
  </ol></details>}
 </div>;
}
export function Landing({installation}){
 const [number,setNumber]=useState(''),[view,setView]=useState(null),[waiting,setWaiting]=useState(false);
 const serial=useRef(0);
 useEffect(()=>()=>{serial.current++},[]);
 async function submit(event){
  event.preventDefault();
  if(waiting)return;
  const compact=number.toUpperCase().replace(/[\s-]/g,'');
  if(!/^TG[A-F0-9]{20}$/.test(compact)){
   setView({message:'Saisissez le numéro indiqué sur votre bon de dépôt.'});return;
  }
  const code='TG-'+compact.slice(2).match(/.{4}/g).join('-');
  const ticket=++serial.current;
  setView(null);setWaiting(true);
  try{
   const data=await trackPublic(code);
   if(ticket===serial.current)setView(data&&typeof data.status==='string'?
    {data}:{message:'Aucun colis trouvé. Vérifiez le numéro indiqué sur votre bon de dépôt.'});
  }catch(error){
   if(ticket===serial.current)setView({message:error.status===429?'Trop de tentatives. Réessayez dans quelques minutes.':'Le suivi est momentanément indisponible. Réessayez dans quelques minutes.'});
  }finally{if(ticket===serial.current)setWaiting(false);}
 }
 return <div className="tg-site">
  <a className="skip" href="#suivi">Aller au suivi</a>
  <header className="tg-header"><div className="tg-inner tg-header-line">
   <PublicBrand/>
   <a className="tg-login" href="#equipe"><LockKeyhole size={17} aria-hidden="true"/>Connexion<ArrowUpRight size={16} aria-hidden="true"/></a>
  </div></header>
  <main>
   <div className="tg-hero">
    <KangarooBackdrop/>
    <div className="tg-inner tg-hero-grid">
     <div className="tg-intro">
      <p className="tg-kicker"><span aria-hidden="true"/> TRANSPORT DE COLIS</p>
      <h1>De la France <br className="tg-title-break"/>au Maroc<span>.</span></h1>
      <p className="tg-lead">Du dépôt à la remise, suivez votre colis avec le numéro de votre bon.</p>
      <div className="tg-route" aria-label="Trajet France vers Maroc"><span><MapPin size={16} aria-hidden="true"/> France</span><i aria-hidden="true"/><Truck size={20} aria-hidden="true"/><i aria-hidden="true"/><span><MapPin size={16} aria-hidden="true"/> Maroc</span></div>
     </div>
     <section className="tg-card" id="suivi" tabIndex={-1} aria-labelledby="tg-track-title">
      <div className="tg-card-icon"><Box size={25} aria-hidden="true"/></div>
      <h2 id="tg-track-title">Suivre mon colis</h2>
      <p>Consultez la dernière étape enregistrée.</p>
      <form onSubmit={submit}>
       <label htmlFor="tg-number">Numéro de suivi</label>
       <input id="tg-number" value={number} maxLength={64} required readOnly={waiting} placeholder="TG-…" autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-describedby="tg-number-tip" onChange={event=>{setView(null);setNumber(event.target.value);}}/>
       <small id="tg-number-tip">Il figure sur votre bon de dépôt.</small>
       <button type="submit" disabled={waiting}><Search size={19} aria-hidden="true"/>{waiting?'Recherche en cours…':'Rechercher mon colis'}<ArrowRight size={18} aria-hidden="true"/></button>
      </form>
      <div className="tg-live" aria-live="polite" aria-atomic="true">{waiting&&<span className="sr-only">Recherche en cours…</span>}
       {view?.data?<Result data={view.data}/>:view?.message&&<p className="tg-message">{view.message}</p>}
      </div>
     </section>
    </div>
   </div>
   <section className="tg-download" aria-label="Installer ColisPrêt">
    <div className="tg-inner tg-download-row">
     <div><strong>ColisPrêt sur votre appareil</strong><p>Installez la version web pour retrouver le suivi depuis votre écran d’accueil.</p></div>
     <InstallAction installation={installation}/>
    </div>
   </section>
   <LandingPresentation/>
   <section className="tg-journey tg-inner" aria-labelledby="tg-journey">
    <div className="tg-journey-title"><p>LE PARCOURS</p><h2 id="tg-journey">Du dépôt à la remise</h2></div>
    <ol>{steps.map(([title,description,Icon],index)=><li key={title}>
     <div><Icon size={22} aria-hidden="true"/><span>0{index+1}</span></div><h3>{title}</h3><p>{description}</p>
    </li>)}</ol>
   </section>
  </main>
  <footer className="tg-footer"><div className="tg-inner"><strong>TATA GOLDEN</strong><span>Transport de colis · France–Maroc</span><a href="#equipe">Espace équipe</a></div></footer>
 </div>;
}
