import {useEffect,useState} from 'react';
import {CheckCircle2,Download} from 'lucide-react';
import {Dialog} from './common';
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
function guide(language){
 const ua=navigator.userAgent||'', platform=navigator.userAgentData?.platform||navigator.platform||'';
 const safari=/Safari\//.test(ua)&&!/Chrome\/|Chromium\/|Edg\/|OPR\/|Firefox\/|CriOS\/|FxiOS\/|EdgiOS\//.test(ua);
 const darija=language==='ary';
 if(darija){
  if(/iPad|iPhone|iPod/.test(ua+platform)||(/Mac/.test(ua+platform)&&navigator.maxTouchPoints>1))
   return {name:'iPhone / iPad',steps:[
    ...(safari?[]:['حلّ هاد الصفحة فـ Safari.']),
    'ضغط على زرّ المشاركة فـ Safari. على حساب النسخة، ممكن تلقاه فـ لائحة المزيد.',
    'اختار « زيد للشاشة الرئيسية ».',
    'إلا بان « فتح كتطبيق ويب »، فعّلو ومن بعد ضغط على « زيد ».']};
  if(/Android/i.test(ua+platform))
   return {name:'Android',steps:['حلّ لائحة ⋮ ديال المتصفّح.','اختار « ثبّت التطبيق » ولا « زيد للشاشة الرئيسية » ومن بعد أكّد. إلا ما بانش الاختيار، حلّ هاد الصفحة فـ Chrome.']};
  if(/Mac/i.test(ua+platform)&&safari)
   return {name:'Mac · Safari',steps:['فـ Safari (macOS Sonoma 14 ولا نسخة جدّيدة)، اختار من « ملف » ولا « مشاركة »: « زيد لـ Dock ».','ضغط على « زيد » باش تلقى التطبيق فـ Dock.']};
  if(/Edg\//.test(ua))
   return {name:'Microsoft Edge',steps:['ضغط على رمز التثبيت فخانة العنوان إلا بان. وإلا، حلّ لائحة ⋯ ومن « التطبيقات » اختار « ثبّت هاد الموقع كتطبيق ».','ضغط على « ثبّت » باش تأكّد.']};
  if(/Chrome\/|Chromium\//.test(ua))
   return {name:'Chrome / Chromium',steps:['استعمل رمز التثبيت فخانة العنوان. وإلا، قلب فلائحة ⋮ على الاختيار ديال تثبيت الصفحة كتطبيق.','أكّد التثبيت.']};
  return {name:'المتصفّح ديالك',steps:['إلا بان اختيار « ثبّت التطبيق » فاللائحة، اختارو.','إلا ما بانش، حلّ هاد الصفحة فـ Chrome ولا Edge، ولا Safari فـ Mac. تقدر حتى تحفظ الصفحة فالمفضّلة.']};
 }
 if(/iPad|iPhone|iPod/.test(ua+platform)||(/Mac/.test(ua+platform)&&navigator.maxTouchPoints>1))
  return {name:'iPhone ou iPad',steps:[
   ...(safari?[]:['Ouvrez cette page dans Safari.']),
   'Touchez Partager dans Safari. Selon la version, ce bouton se trouve dans le menu Plus.',
   'Choisissez Sur l’écran d’accueil (ou Ajouter à l’écran d’accueil).',
   'Si « Ouvrir comme app web » est proposé, activez-le, puis touchez Ajouter.'
  ]};
 if(/Android/i.test(ua+platform))
  return {name:'Android',steps:['Ouvrez le menu ⋮ du navigateur.', 'Choisissez Installer l’application ou Ajouter à l’écran d’accueil, puis confirmez. Si l’option manque, ouvrez cette page dans Chrome.']};
 if(/Mac/i.test(ua+platform)&&safari)
  return {name:'Mac avec Safari',steps:['Dans Safari (macOS Sonoma 14 ou version plus récente), choisissez Fichier → Ajouter au Dock ou Partager → Ajouter au Dock.','Cliquez sur Ajouter. Retrouvez l’application dans le Dock.']};
 if(/Edg\//.test(ua))
  return {name:'Microsoft Edge',steps:["Dans la barre d’adresse, cliquez sur l’icône d’installation si elle apparaît. Sinon, ouvrez ⋯ → Applications → Installer ce site en tant qu’application.","Cliquez sur Installer pour confirmer."]};
 if(/Chrome\/|Chromium\//.test(ua))
  return {name:'Chrome ou Chromium',steps:['Utilisez l’icône Installer dans la barre d’adresse. Sinon, ouvrez ⋮ → Caster, enregistrer et partager → Installer la page en tant qu’application.', 'Confirmez l’installation.']};
 return {name:'Votre navigateur',steps:['Si le menu propose Installer l’application, utilisez cette option.', 'Sinon, ouvrez cette page dans Chrome ou Edge, ou dans Safari sur Mac. Vous pouvez aussi enregistrer la page en favori.']};
}
export function InstallAction({installation}){
 const {t,language}=usePublicLanguage();
 const {prompt,installed,clearPrompt}=installation;
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false),[accepted,setAccepted]=useState(false);
 const {name,steps}=guide(language);
 async function handle(){
  if(!prompt){setOpen(true);return;}
  setBusy(true);
  try{
   // The browser prompt must be invoked synchronously from the user's click.
   const response=await prompt.prompt();
   const choice=response?.outcome?response:await prompt.userChoice;
   if(choice?.outcome==='accepted'){setAccepted(true);return;}
   if(choice?.outcome==='dismissed')return;
   setOpen(true);
  }catch{setOpen(true);}
  finally{clearPrompt();setBusy(false);}
 }
 if(installed)return <p className="tg-install-state"><CheckCircle2 size={17} aria-hidden="true"/>{t.installed}</p>;
 return <div className="tg-install">
  <button className="tg-install-action" type="button" onClick={handle} disabled={busy}><Download size={18} aria-hidden="true"/>{t.install}</button>
  {accepted&&<p className="tg-install-state" role="status">{t.accepted}</p>}
  {open&&<Dialog title={t.install} close={()=>setOpen(false)}>
   <div className="body flow tg-install-guide">
    <p>{t.installLead}</p>
    <strong dir="auto">{name}</strong>
    <ol>{steps.map(step=><li key={step}>{step}</li>)}</ol>
    <p>{t.installHint}</p>
   </div>
  </Dialog>}
 </div>;
}
