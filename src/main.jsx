import './team-polish.css';
import {useCallback,useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ArrowLeft} from 'lucide-react';
import {Connected} from './Connected';
import {Landing,PublicBrand} from './Landing';
import {useWebInstall} from './WebInstall';
import {LanguageSwitch,PublicLanguage,usePublicLanguage} from './PublicLanguage';
import {syncAppHistory,idleRemaining} from './tab-session.js';
import {getCloudSession,restoreCloudSession} from './cloud.js';
import {parcelIdFromFragment} from './parcel-qr.js';
import './style.css';

const APP=import.meta.env.BASE_URL;
// Email confirmation may redirect here with a PKCE code. Never treat a
// query string as proof, exchange it for a session, or retain it in history.
if(new URLSearchParams(location.search).has('code')){
 history.replaceState(history.state,'',location.pathname+'#equipe');
}
function App(){
 const {t,dir,language}=usePublicLanguage();
 const installation=useWebInstall();
 const [team,setTeam]=useState(()=>location.hash==='#equipe');
 const teamNavigation=useRef(null);
 const qrTurn=useRef(0);
 const [externalParcel,setExternalParcel]=useState(null);
 const onExternalParcelConsumed=useCallback(request=>{
  setExternalParcel(current=>current===request?null:current);
 },[]);
 const [mobileDock,setMobileDock]=useState(null);
 const [teamAvailable,setTeamAvailable]=useState(false);
 useEffect(()=>{
  if(team)return;
  let timer;
  const check=()=>{
   clearTimeout(timer);
   const idle=idleRemaining(), session=getCloudSession();
   setTeamAvailable(Boolean(idle&&session&&!session.mfaFactors?.length));
   if(idle)timer=setTimeout(check,idle+10);
  };
  check();window.addEventListener('pageshow',check);
  return ()=>{clearTimeout(timer);window.removeEventListener('pageshow',check);};
 },[team]);

 const sync=useCallback(()=>{
  syncAppHistory();
  const turn=++qrTurn.current;
  const parcelId=parcelIdFromFragment(location.hash);
  if(parcelId){
   const path=location.pathname+location.search;
   const alreadyOpen=Boolean(idleRemaining()&&getCloudSession());
   const entry={...history.state};delete entry.cpTeamInterior;delete entry.cpPublicTracking;
   // Replace the deep link with the normal shell URL. Neither the parcel ID
   // nor a scan authorization is written into browser/session storage here.
   history.replaceState(entry,'',path+(alreadyOpen?'#equipe':''));
   setExternalParcel({id:parcelId});
   setTeam(alreadyOpen);
   if(alreadyOpen)return;
   // A recoverable same-tab session is allowed; a guest remains on home.
   // restoreCloudSession does no network work if no tab credential exists.
   void restoreCloudSession().then(session=>{
    if(!session||!idleRemaining()||turn!==qrTurn.current||location.pathname+location.search!==path||location.hash)return;
    history.replaceState(history.state,'',path+'#equipe');
    setTeam(true);
   }).catch(()=>{});
   return;
  }
  const showTeam=location.hash==='#equipe';
  setTeam(showTeam);
  if(showTeam)document.getElementById('contenu')?.scrollTo(0,0);
  if(showTeam||!location.hash)window.scrollTo(0,0);
 },[]);
 const navigate=(screen,event)=>{
  if(event&&(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey))return;
  event?.preventDefault();
  const go=()=>{
   if(screen==='public')setExternalParcel(null);
   if(location.hash!==(screen==='team'?'#equipe':'')){
    syncAppHistory();
    const next={...history.state};
    delete next.cpTeamInterior;delete next.cpPublicTracking;
    history.pushState(next,'',location.pathname+location.search+(screen==='team'?'#equipe':''));
   }
   sync();
   if(screen==='public')window.scrollTo(0,0);
  };
  if(screen==='public'&&team&&teamNavigation.current)teamNavigation.current.leave(go);else go();
 };
 const openTeam=event=>navigate('team',event), goHome=event=>navigate('public',event);
 useEffect(()=>{
  if(parcelIdFromFragment(location.hash))sync();
  addEventListener('hashchange',sync);
  function closeDialog(event){
   const dialog=document.querySelector('dialog[open]');
   if(dialog){event.preventDefault();dialog.dispatchEvent(new Event('cancel',{cancelable:true}));}
   else if(document.body.classList.contains('cp-preview-active')){
    event.preventDefault();
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',cancelable:true}));
   }else if(location.hash==='#equipe'){
    event.preventDefault();
    if(teamNavigation.current?.back())return;
    syncAppHistory();
    const next={...history.state};delete next.cpTeamInterior;delete next.cpPublicTracking;
    setExternalParcel(null);history.pushState(next,'',location.pathname+location.search);sync();
   }
  }
  addEventListener('colispret-native-back',closeDialog);
  if(import.meta.env.PROD&&location.hostname!=='appassets.androidplatform.net'&&'serviceWorker' in navigator)
   navigator.serviceWorker.register(APP+'sw.js',{scope:APP,updateViaCache:'none'}).catch(()=>{});
  return ()=>{removeEventListener('hashchange',sync);removeEventListener('colispret-native-back',closeDialog);};
 },[sync]);
 useEffect(()=>{document.title=(team?t.team:t.footer+' · '+t.route)+' · TATA GOLDEN';},[team,t]);
 if(!team)return <Landing installation={installation} openTeam={openTeam} goHome={goHome} teamAvailable={teamAvailable}/>;
 return <>
  <header className="tg-header tg-team-header" dir={dir}><div className="tg-inner tg-header-line">
   <PublicBrand onNavigate={goHome}/>
   <div className="tg-header-actions"><LanguageSwitch/>
   <a className="tg-login" href={APP} onClick={goHome} aria-label={t.back} title={t.back}><ArrowLeft size={18} aria-hidden="true"/><span>{t.back}</span></a></div>
  </div></header>
  <main className="main tg-team" id="contenu" lang={language==='ary'?'ary-MA':'fr'} dir={dir}><Connected navigationRef={teamNavigation} mobileDock={mobileDock} externalParcel={externalParcel} onExternalParcelConsumed={onExternalParcelConsumed}/></main>
  <div ref={setMobileDock} className="cp-mobile-dock" dir={dir} lang={language==='ary'?'ary-MA':'fr'}/>
 </>;
}
createRoot(document.getElementById('root')).render(<PublicLanguage><App/></PublicLanguage>);
