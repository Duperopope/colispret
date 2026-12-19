import {useTeamText} from './TeamLanguage';
import {useEffect,useRef,useState} from 'react';
import {X,ArrowLeft,Check,Copy,Share2,Download,MonitorSmartphone,ShieldCheck} from 'lucide-react';
import {blankAddress,limits} from './model';
export const SITE='https://duperopope.github.io/colispret/';
export const native=()=>window.ColisPretNative;
export const statuses={draft:'Brouillon',ready:'Prêt',received:'Déposé au bureau',labelled:'Étiqueté',stored:'En stockage',collected:'Pris en charge',transit:'En transit',depot:'Reçu au bureau d’arrivée',delivered:'Remis au destinataire',sent:'Expédié (ancien)',returned:'Retourné'};
export const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
export const day=iso=>new Date(iso+'T12:00:00').toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'});
export const today=()=>{const d=new Date();return new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,10)};
export const addressOf=a=>Object.fromEntries(Object.keys(blankAddress()).map(key=>[key,a?.[key]??'']));
export const person=a=>a.name||a.company;
export const locationOf=a=>[a.postalCode,a.city,a.country==='France'?'':a.country].filter(Boolean).join(' ');
export const statusLabel=(s,tx=x=>x)=><span className={'status '+s}>{tx(statuses[s])}</span>;
export async function download(filename,value,mime='application/json'){
 const blob=new Blob([value],{type:mime});
 if(location.hostname==='appassets.androidplatform.net'&&!native())throw Error('Le service de fichiers Android est indisponible. Rouvrez l’application avant de réessayer.');
 if(native()){
  if(blob.size>10485760)throw Error('Le fichier dépasse la limite Android de 10 Mo.');
  const bytes=new Uint8Array(await blob.arrayBuffer());let str='';
  for(let i=0;i<bytes.length;i+=32768)str+=String.fromCharCode(...bytes.subarray(i,i+32768));
  native().save(filename,mime.split(';')[0],btoa(str));return;
 }
 const a=document.createElement('a');a.download=filename;a.href=URL.createObjectURL(blob);document.body.append(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(a.href),60000);
}
export function Dialog({title,back,close,children,wide=false,dirty,className=""}){
 const tx=useTeamText();
 const ref=useRef();
 useEffect(()=>{
  const d=ref.current,el=document.activeElement;d.showModal();d.scrollTop=0;
  return ()=>{d.close();if(el?.isConnected)el.focus({preventScroll:true})};
 },[]);
 function cancel(){if(!dirty?.current||confirm(tx("Quitter sans enregistrer les modifications ?")))close()}
 return <dialog ref={ref} aria-labelledby="modal-title" className={[wide?'wide':'',className].filter(Boolean).join(' ')} onCancel={e=>{e.preventDefault();cancel()}}>
  <div className="dialog-head">{back&&<button type="button" className="icon" aria-label={tx("Retour")} onClick={back}><ArrowLeft/></button>}<h2 id="modal-title">{tx(title)}</h2><button className="icon" type="button" onClick={cancel} aria-label={tx("Fermer")}><X/></button></div>
  {children}
 </dialog>
}
export function Field({label,k,value,set,span=false,...props}){
 return <label className={span?'field span':'field'}><span>{label}{props.required?' *':''}</span><input name={k} value={value??''} maxLength={limits[k]} onChange={e=>set(e.target.value)} {...props}/></label>
}
export function Address({value:a,set}){
 const f=(key,label,extra={})=><Field k={key} label={label} value={a[key]} set={v=>set({...a,[key]:v})} {...extra}/>;
 return <div className="grid">
  {f('name','Nom et prénom',{required:!a.company.trim()})}{f('company','Entreprise')}
  {f('address','Numéro et rue',{required:true,span:true})}{f('address2','Complément d’adresse',{span:true,placeholder:'Bâtiment, étage, appartement…'})}
  {f('postalCode','Code postal',{required:normalize(a.country)==='france'})}{f('city','Ville',{required:true})}
  {f('country','Pays',{required:true})}{f('region','Région ou État')}
  {f('phone','Téléphone',{type:'tel'})}{f('email','E-mail',{type:'email'})}
 </div>
}
export function AddressText({a}){
 return <address>{[a.name,a.company,a.address,a.address2,[a.postalCode,a.city].filter(Boolean).join(' '),a.region,a.country,a.phone,a.email].filter(Boolean).map((s,i)=><div key={i} dir="auto">{s}</div>)}</address>
}
export function Share(){
 const [msg,say]=useState('');
 async function share(copy){
  try{
   if(!copy&&navigator.share)await navigator.share({title:'ColisPrêt',text:'Adresses, colis et étiquettes à imprimer gratuitement.',url:SITE});
   else {await navigator.clipboard.writeText(SITE);say('Lien copié.')}
  }catch(e){if(e.name!=='AbortError')say(SITE)}
 }
 return <div className="flow"><div className="row">{navigator.share&&<button className="btn secondary" onClick={()=>share(false)}><Share2/>Partager</button>}<button className="btn secondary" onClick={()=>share(true)}><Copy/>Copier le lien</button></div>
 {msg&&<p role="status">{msg}</p>}</div>
}
export function Install({prompt,setPrompt,installed}){
 const ios=/iphone|ipad|ipod/i.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
 const phone=ios||/Android/i.test(navigator.userAgent);
 const [msg,say]=useState('');
 async function run(){
  try{await prompt.prompt();const {outcome}=await prompt.userChoice;say(outcome==='accepted'?'Installation demandée.':'Installation annulée. Vous pouvez réessayer depuis le menu du navigateur.')}
  catch{say('Utilisez le menu de votre navigateur pour installer l’application.')}finally{setPrompt(null)}
 }
 return <div className="body flow">
  <div className="intro"><MonitorSmartphone/><div><h3>{installed?'Application installée':'ColisPrêt sur vos appareils'}</h3><p>Accès gratuit, sans compte ni abonnement.</p></div></div>
  {!installed&&prompt&&<button className="btn primary" onClick={run}><Download/>Installer sur cet appareil</button>}
  {msg&&<p role="status">{msg}</p>}
  {!installed&&<div className="how">
   {[[ios?'iPhone et iPad':phone?'Android':'Ordinateur',0],['Android',1],['iPhone et iPad',2],['Ordinateur',3]].filter(([v],i,list)=>list.findIndex(x=>x[0]===v)===i).map(([v],i)=><details key={v} open={i===0}><summary>{v}</summary>
    {v==='Android'?<><p>Dans Chrome, ouvrez le menu à trois points, puis « Ajouter à l’écran d’accueil » et « Installer ». Si seul le raccourci est proposé, vous pouvez l’utiliser.</p><p>Vous préférez une application Android autonome ? L’APK signé est disponible hors Play Store. Les données de l’application et du navigateur sont séparées.</p><a className="apk" href="https://github.com/Duperopope/colispret/releases" target="_blank" rel="noopener noreferrer">Consulter les versions Android sur GitHub<span className="sr-only"> (nouvel onglet)</span></a></>
    :v==='Ordinateur'?<p>Sur Windows, macOS ou Linux, ouvrez ce site dans Chrome ou Edge, puis choisissez l’installation dans la barre d’adresse ou le menu. Sur les Mac récents, Safari propose « Ajouter au Dock » dans Fichier. Vous pouvez aussi enregistrer ce site en favori.</p>
    :<p>Dans Safari, touchez Partager, puis « Sur l’écran d’accueil ». Activez « Ouvrir comme app web » si proposé et touchez Ajouter.</p>}</details>)}
  </div>}
  <p className="hint"><ShieldCheck/>Les données restent dans cette installation. Pour changer de navigateur ou d’appareil, exportez une sauvegarde chiffrée, puis restaurez-la sur le nouvel appareil.</p>
  <h3>Faire découvrir ColisPrêt</h3><Share/>
 </div>
}
export function Confirm({message,action,label,close}){
 const tx=useTeamText();
 const [err,setErr]=useState('');
 return <div className="body flow"><p>{message}</p><div className="row"><button onClick={close} className="btn secondary">{tx("Annuler")}</button><button className="btn danger" onClick={async()=>{try{await action()}catch(e){setErr(e.message)}}}><Check/>{label}</button></div>{err&&<p role="alert">{err}</p>}</div>
}
