import {useState,useSyncExternalStore} from 'react';
import {CheckCircle2,Download} from 'lucide-react';
import {usePublicLanguage} from './PublicLanguage';

function installedMode(){
 return navigator.standalone===true||['standalone','minimal-ui','window-controls-overlay'].some(mode=>matchMedia('(display-mode: '+mode+')').matches);
}
const subscribers=new Set();
const bridge=window.colispretInstallPrompt;
let snapshot={prompt:bridge?.current()??null,installed:installedMode()};
function change(next){
 snapshot={...snapshot,...next};subscribers.forEach(notify=>notify());
}
// Capture as soon as the bundle evaluates, including before React's first render.
if(bridge)addEventListener('colispret-install-ready',()=>change({prompt:bridge.current()}));
else addEventListener('beforeinstallprompt',event=>{
 if(typeof event.prompt!=='function')return;
 event.preventDefault();
 change({prompt:event});
});
addEventListener('appinstalled',()=>change({prompt:null,installed:true}));
function subscribe(notify){subscribers.add(notify);return ()=>subscribers.delete(notify);}
function read(){return snapshot;}
export function useWebInstall(){
 const state=useSyncExternalStore(subscribe,read);
 return {...state,clearPrompt:used=>{if(bridge)bridge.clear(used);else if(snapshot.prompt===used)change({prompt:null});}};
}
export function InstallAction({installation}){
 const {t}=usePublicLanguage();
 const {prompt,installed,clearPrompt}=installation;
 const [busy,setBusy]=useState(false),[accepted,setAccepted]=useState(false),[unavailable,setUnavailable]=useState(false);
 const canInstall=typeof navigator.install==='function'&&!unavailable;
 async function handle(){
  if((!prompt&&!canInstall)||busy)return;
  setBusy(true);
  try{
   if(prompt){
    const response=await prompt.prompt();
    const choice=response?.outcome?response:await prompt.userChoice;
    if(choice?.outcome==='accepted')setAccepted(true);
   }else{
    await navigator.install();
    setAccepted(true);
   }
  }catch(error){
   if(!prompt&&error?.name!=='AbortError')setUnavailable(true);
  }finally{if(prompt)clearPrompt(prompt);setBusy(false);}
 }
 if(installed)return <p className="tg-install-state"><CheckCircle2 size={17} aria-hidden="true"/>{t.installed}</p>;
 if(accepted)return <p className="tg-install-state" role="status">{t.accepted}</p>;
 if(prompt||canInstall)return <button className="tg-install-action" type="button" onClick={handle} disabled={busy}>
  <Download size={18} aria-hidden="true"/>{t.install}
 </button>;
 return null;
}
