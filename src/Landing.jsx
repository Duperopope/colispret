import {useEffect} from 'react';
import {ArrowLeftRight} from 'lucide-react';
import {InstallAction} from './WebInstall';
import {LandingPresentation} from './LandingPresentation';
import {LanguageSwitch,usePublicLanguage} from './PublicLanguage';
import './landing.css';
import './landing-vitrine.css';
import './landing-hero-promo.css';
import './landing-two-shores.css';

const base=import.meta.env.BASE_URL;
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
export function Landing({installation,openTeam,goHome,teamAvailable=false}){
 const {t,dir}=usePublicLanguage();
 useEffect(()=>{
  const clearLegacyLink=()=>{
   if(location.hash!=='#suivi')return;
   const state={...history.state};delete state.cpPublicTracking;
   history.replaceState(state,'',location.pathname+location.search);
  };
  clearLegacyLink();
  window.addEventListener('hashchange',clearLegacyLink);
  return ()=>window.removeEventListener('hashchange',clearLegacyLink);
 },[]);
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
      <h1 id="tg-route-title" aria-label={t.route}><span className="tg-title-place">{t.france}</span><ArrowLeftRight className="tg-title-arrow" aria-hidden="true"/><span className="tg-title-place">{t.morocco}</span></h1>
      <p className="tg-hero-lead"><ParcelTrail/><span>{t.heroParcelLead}</span></p>
      <p className="tg-departure"><strong>{t.saturday}</strong></p>
     </div>
     <LandingPresentation/>
    </div>
   </section>
  </main>
  <div className="tg-home-install">
   <InstallAction installation={installation}/>
  </div>
 </div>;
}
