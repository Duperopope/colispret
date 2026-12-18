import {useEffect,useRef,useState} from 'react';
import {ArrowLeftRight,ArrowRight,Check,Clock3,Search,X} from 'lucide-react';
import {trackPublic} from './cloud';
import {InstallAction} from './WebInstall';
import {LandingPresentation} from './LandingPresentation';
import {CountryFlag} from './CountryFlag';
import {LanguageSwitch,usePublicLanguage} from './PublicLanguage';
import {dateLocale} from './public-language.js';
import './landing.css';
import './landing-vitrine.css';
import './landing-hero-promo.css';

const base=import.meta.env.BASE_URL;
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
  <img className="tg-mascot-mark" src={base+'logo-mascotte.svg'} width="48" height="48" alt=""/>
  <span><strong dir="ltr">TATA GOLDEN</strong><small>{t.route}</small></span>
 </a>;
}
function ParcelTrail(){
 return <svg className="tg-parcel-trail" width="36" height="22" viewBox="0 0 36 22" fill="none" aria-hidden="true" focusable="false">
  <path d="M2.5 16.5h8c2.4 0 3.5-1.6 3.5-3.5s1.3-3.5 4-3.5h1.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeDasharray="1 3"/>
  <path d="m27 3-7 3.8v7.8l7 3.8 7-3.8V6.8L27 3Zm-7 3.8 7 3.8 7-3.8m-7 3.8v7.8m-3.5-13.5 7 3.8" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round"/>
 </svg>;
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
 return <div className="tg-site tg-vitrine tg-visual" dir={dir}>
  <a className="skip" href="#contenu">{t.skipContent}</a>
  <header className="tg-header"><div className="tg-inner tg-header-line">
   <PublicBrand onNavigate={goHome}/>
   <div className="tg-header-actions"><LanguageSwitch compact/>
   <a className="tg-login" href="#equipe" onClick={openTeam}>{teamAvailable?t.team:t.login}</a></div>
  </div></header>
  <main id="contenu">
   <section className="tg-hero tg-visual-hero" aria-labelledby="tg-route-title">
    <div className="tg-inner tg-hero-grid">
     <div className="tg-intro">
      <h1 id="tg-route-title" aria-label={t.route}><span className="tg-title-place"><CountryFlag country="FR"/>{t.france}</span><ArrowLeftRight className="tg-title-arrow" aria-hidden="true"/><span className="tg-title-place"><CountryFlag country="MA"/>{t.morocco}</span></h1>
      <p className="tg-hero-lead"><ParcelTrail/><span>{t.heroParcelLead}</span></p>
      <p className="tg-departure"><strong>{t.saturday}</strong></p>
      <button ref={trigger} className="tg-track-trigger" type="button" onClick={openTracking} aria-haspopup="dialog">{t.track}<ArrowRight size={15} aria-hidden="true"/></button>
     </div>
     <LandingPresentation/>
    </div>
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
  <div className="tg-home-install">
   <InstallAction installation={installation}/>
  </div>
 </div>;
}
