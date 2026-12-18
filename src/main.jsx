import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {ArrowLeft} from 'lucide-react';
import {Connected} from './Connected';
import {Landing,PublicBrand} from './Landing';
import {useWebInstall} from './WebInstall';
import {LanguageSwitch,PublicLanguage,usePublicLanguage} from './PublicLanguage';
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
 useEffect(()=>{
  function sync(){
   const showTeam=location.hash==='#equipe';
   setTeam(showTeam);
   if(showTeam||!location.hash)window.scrollTo(0,0);
  }
  addEventListener('hashchange',sync);
  function closeDialog(event){
   const dialog=document.querySelector('dialog[open]');
   if(dialog){event.preventDefault();dialog.dispatchEvent(new Event('cancel',{cancelable:true}));}
   else if(document.body.classList.contains('cp-preview-active')){
    event.preventDefault();
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',cancelable:true}));
   }
  }
  addEventListener('colispret-native-back',closeDialog);
  if(import.meta.env.PROD&&location.hostname!=='appassets.androidplatform.net'&&'serviceWorker' in navigator)
   navigator.serviceWorker.register(APP+'sw.js',{scope:APP,updateViaCache:'none'}).catch(()=>{});
  return ()=>{removeEventListener('hashchange',sync);removeEventListener('colispret-native-back',closeDialog);};
 },[]);
 useEffect(()=>{document.title=(team?t.team:t.track+' · '+t.route)+' · TATA GOLDEN';},[team,t]);
 if(!team)return <Landing installation={installation}/>;
 const close=()=>{location.hash='';};
 return <>
  <header className="tg-header tg-team-header" dir={dir}><div className="tg-inner tg-header-line">
   <PublicBrand/>
   <div className="tg-header-actions"><LanguageSwitch/>
   <a className="tg-login" href={APP}><ArrowLeft size={18} aria-hidden="true"/>{t.back}</a></div>
  </div></header>
  <main className="main tg-team" id="contenu" lang={language==='ary'?'ary-MA':'fr'} dir={dir}><Connected close={close}/></main>
 </>;
}
createRoot(document.getElementById('root')).render(<PublicLanguage><App/></PublicLanguage>);
