import {KangarooBackdrop} from './KangarooBackdrop';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeftRight,ArrowRight,ArrowUpRight,Box,CalendarDays,Check,Clock3,LockKeyhole,MapPin,Search,Truck,X} from 'lucide-react';
import {trackPublic} from './cloud';
import {InstallAction} from './WebInstall';
import {LandingPresentation} from './LandingPresentation';
import {CountryFlag} from './CountryFlag';
import {LanguageSwitch,usePublicLanguage} from './PublicLanguage';
import {dateLocale} from './public-language.js';
import './landing.css';
import './landing-vitrine.css';

const base=import.meta.env.BASE_URL;
const steps=[['deposit',Box],['transit',Truck],['handover',MapPin]];
function clean(value,max){return typeof value==='string'?value.trim().slice(0,max):'';}
function stage(value,t){const key=clean(value,60);return Object.hasOwn(t.stages,key)?t.stages[key]:t.progress;}
function time(value,language){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return '';
 const date=new Date(value+'T12:00:00Z');
 return Number.isNaN(date.valueOf())?'':new Intl.DateTimeFormat(dateLocale(language),{dateStyle:'long',timeZone:'Europe/Paris'}).format(date);
}
export function PublicBrand({onNavigate}={}){
 const {t}=usePublicLanguage();
 return <a className="tg-brand" href={base} onClick={onNavigate} aria-label={t.home}>
  <img src={base+'logo.svg'} width="48" height="48" alt=""/>
  <span><strong dir="ltr">TATA GOLDEN</strong><small>{t.route}</small></span>
 </a>;
}
function Result({data}){
 const {language,t}=usePublicLanguage();
 const updated=time(data.updated_at,language);
 const history=Array.isArray(data.history)?data.history.slice(0,20).filter(x=>x&&typeof x.status==='string'):[];
 return <div className="tg-result">
  <strong><Check size={18} aria-hidden="true"/>{stage(data.status,t)}</strong>
  {updated&&<p><Clock3 size={16} aria-hidden="true"/>{t.updated} {updated}</p>}
  {history.length>0&&<details><summary>{t.history}</summary><ol>
   {history.map((event,i)=><li key={i}>{stage(event.status,t)}{time(event.updated_at||event.at,language)?' · '+time(event.updated_at||event.at,language):''}</li>)}
  </ol></details>}
 </div>;
}
export function Landing({installation,openTeam,goHome,teamAvailable=false}){
 const {t,dir}=usePublicLanguage();
 const [number,setNumber]=useState(''),[view,setView]=useState(null),[waiting,setWaiting]=useState(false);
 const serial=useRef(0), dialog=useRef(null), trigger=useRef(null), openedHere=useRef(false);
 useEffect(()=>{
  const sync=()=>{
   const element=dialog.current;
   if(!element)return;
   if(location.hash==='#suivi'&&!element.open)element.showModal();
   else if(location.hash!=='#suivi'&&element.open)element.close();
  };
  sync();window.addEventListener('hashchange',sync);window.addEventListener('popstate',sync);
  return ()=>{window.removeEventListener('hashchange',sync);window.removeEventListener('popstate',sync);};
 },[]);
 function openTracking(){
  if(dialog.current.open)return;
  history.pushState({...history.state,cpPublicTracking:true},'',location.pathname+location.search+'#suivi');
  openedHere.current=true;
  dialog.current.showModal();
 }
 function closeTracking(){
  if(!dialog.current?.open)return;
  dialog.current.close();
  if(location.hash==='#suivi'){
   if(openedHere.current&&history.state?.cpPublicTracking)history.back();
   else{
    const next={...history.state};delete next.cpPublicTracking;
    history.replaceState(next,'',location.pathname+location.search);
   }
  }
 }
 function afterTracking(){if(!dialog.current?.open)trigger.current?.focus({preventScroll:true});}
 useEffect(()=>()=>{serial.current++},[]);
 async function submit(event){
  event.preventDefault();
  if(waiting)return;
  const compact=number.toUpperCase().replace(/[\s-]/g,'');
  if(!/^TG[A-F0-9]{20}$/.test(compact)){
   setView({message:'invalid'});return;
  }
  const code='TG-'+compact.slice(2).match(/.{4}/g).join('-');
  const ticket=++serial.current;
  setView(null);setWaiting(true);
  try{
   const data=await trackPublic(code);
   if(ticket===serial.current)setView(data&&typeof data.status==='string'?
    {data}:{message:'missing'});
  }catch(error){
   if(ticket===serial.current)setView({message:error.status===429?'rate':'offline'});
  }finally{if(ticket===serial.current)setWaiting(false);}
 }
 return <div className="tg-site tg-vitrine" dir={dir}>
  <a className="skip" href="#contenu">{t.skipContent}</a>
  <header className="tg-header"><div className="tg-inner tg-header-line">
   <PublicBrand onNavigate={goHome}/>
   <div className="tg-header-actions"><LanguageSwitch/>
   <a className="tg-login" href="#equipe" onClick={openTeam}><LockKeyhole size={17} aria-hidden="true"/>{teamAvailable?t.team:t.login}<ArrowUpRight size={16} aria-hidden="true"/></a></div>
  </div></header>
  <main id="contenu">
   <div className="tg-hero">
    <div className="tg-inner tg-hero-grid">
     <div className="tg-intro">
      <p className="tg-kicker"><span aria-hidden="true"/>{t.kicker}</p>
      <h1 aria-label={t.route}><span className="tg-title-place">{t.france}</span><ArrowLeftRight className="tg-title-arrow" aria-hidden="true"/><span className="tg-title-place">{t.morocco}</span></h1>
      <p className="tg-lead">{t.homeLead}</p>
      <p className="tg-departure"><CalendarDays size={18} aria-hidden="true"/><strong>{t.saturday}</strong></p>
      <button ref={trigger} className="tg-track-trigger" type="button" onClick={openTracking} aria-haspopup="dialog"><Search size={16} aria-hidden="true"/>{t.track}</button>
     </div>
     <div className="tg-route-art">
      <KangarooBackdrop/>
      <div className="tg-art-route" aria-hidden="true"><CountryFlag country="FR"/><span>{t.france}</span><ArrowLeftRight size={17} aria-hidden="true"/><CountryFlag country="MA"/><span>{t.morocco}</span></div>
     </div>
    </div>
   </div>
   <LandingPresentation/>
   <section className="tg-journey tg-inner" aria-labelledby="tg-journey-title">
    <div className="tg-journey-title"><p>{t.journey}</p><h2 id="tg-journey-title">{t.journeyTitle}</h2></div>
    <ol>{steps.map(([key,Icon],index)=><li key={key}>
     <div><Icon size={20} aria-hidden="true"/><span>0{index+1}</span></div><h3>{t[key]}</h3><p>{t[key+'Text']}</p>
    </li>)}</ol>
    <p className="tg-practical-note">{t.lead}</p>
   </section>
  </main>
  <dialog ref={dialog} className="tg-card tg-tracking-dialog" id="suivi" aria-labelledby="tg-track-title"
   onCancel={event=>{event.preventDefault();closeTracking();}} onClose={afterTracking}>
      <button className="tg-track-close" type="button" aria-label={t.closeTracking} onClick={closeTracking}><X size={21} aria-hidden="true"/></button>
      <h2 id="tg-track-title">{t.track}</h2>
      <p>{t.last}</p>
      <form onSubmit={submit}>
       <label htmlFor="tg-number">{t.number}</label>
       <input id="tg-number" dir="ltr" value={number} maxLength={64} required readOnly={waiting} placeholder="TG-…" autoComplete="off" autoCapitalize="characters" spellCheck={false} aria-describedby="tg-number-tip" onChange={event=>{setView(null);setNumber(event.target.value);}}/>
       <small id="tg-number-tip">{t.tip}</small>
       <button type="submit" disabled={waiting}><Search size={19} aria-hidden="true"/>{waiting?t.waiting:t.search}<ArrowRight size={18} aria-hidden="true"/></button>
      </form>
      <div className="tg-live" aria-live="polite" aria-atomic="true">{waiting&&<span className="sr-only">{t.waiting}</span>}
       {view?.data?<Result data={view.data}/>:view?.message&&<p className="tg-message">{t[view.message]}</p>}
      </div>
  </dialog>
  <footer className="tg-footer"><div className="tg-inner">
   <span><strong dir="ltr">TATA GOLDEN</strong><small>{t.footer} · {t.route}</small></span>
   <div className="tg-footer-actions">
    <InstallAction installation={installation}/>
    <a href="#equipe" onClick={openTeam}>{t.team}</a>
   </div>
  </div></footer>
 </div>;
}
