import {useEffect,useState} from 'react';
import {CheckCircle2,Download} from 'lucide-react';
import {usePublicLanguage} from './PublicLanguage';

function installedMode(){
 return navigator.standalone===true||['standalone','minimal-ui','window-controls-overlay'].some(mode=>matchMedia('(display-mode: '+mode+')').matches);
}
export function useWebInstall(){
 const [prompt,setPrompt]=useState(null),[installed,setInstalled]=useState(installedMode);
 useEffect(()=>{
  function ready(event){
   if(typeof event.prompt!=='function')return;
   event.preventDefault();
   setPrompt(()=>event);
  }
  function done(){setPrompt(null);setInstalled(true);}
  addEventListener('beforeinstallprompt',ready);
  addEventListener('appinstalled',done);
  return ()=>{removeEventListener('beforeinstallprompt',ready);removeEventListener('appinstalled',done);};
 },[]);
 return {prompt,installed,clearPrompt:()=>setPrompt(null)};
}
function platformHint(t){
 const device=(navigator.userAgent||'')+' '+(navigator.platform||'');
 if(/iPad|iPhone|iPod/.test(device)||(/Mac/.test(device)&&navigator.maxTouchPoints>1))return t.installApple;
 if(/Android/i.test(device))return t.installAndroid;
 return t.installUnavailable;
}
export function InstallAction({installation}){
 const {t}=usePublicLanguage();
 const {prompt,installed,clearPrompt}=installation;
 const [busy,setBusy]=useState(false),[accepted,setAccepted]=useState(false);
 async function handle(){
  if(!prompt||busy)return;
  setBusy(true);
  try{
   const response=await prompt.prompt();
   const choice=response?.outcome?response:await prompt.userChoice;
   if(choice?.outcome==='accepted')setAccepted(true);
  }catch{/* The browser no longer offers the install prompt. */}
  finally{clearPrompt();setBusy(false);}
 }
 if(installed)return <p className="tg-install-state"><CheckCircle2 size={17} aria-hidden="true"/>{t.installed}</p>;
 return <div className="tg-install">
  {prompt&&<button className="tg-install-action" type="button" onClick={handle} disabled={busy}><Download size={18} aria-hidden="true"/>{t.install}</button>}
  {accepted?<p className="tg-install-state" role="status">{t.accepted}</p>:!prompt&&<p className="tg-install-hint">{platformHint(t)}</p>}
 </div>;
}
