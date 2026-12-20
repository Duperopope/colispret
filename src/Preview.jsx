import {useTeamText} from './TeamLanguage';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {ArrowLeft,Printer,RotateCcw,Info} from 'lucide-react';
import {preparePrint} from './printing.js';
import {prepareCounterPrint,prepareParcelDocuments} from './CounterPrint.js';
import {native} from './common.jsx';
import {openParcelPrintWindow} from './ParcelNativePrint.js';
import './Preview.css';

const formatChoices=[['dossier','Dossier complet · A4'],['counter','Bons et étiquettes ensemble · A4'],['a4','Étiquettes A4 · 4 par page'],['thermal','Étiquettes thermiques · 100 × 150 mm'],['receipt','Bons de dépôt · A4'],['slip','Bons de livraison · A4'],['manifest','Liste de remise groupée · A4']];
export function Preview({parcels,sender,cityColors,close,initialFormat='a4',initialOffset=0,demo=false,connected=false,depositReceipt=null,depositGroups=null,documentScope=null}){
 const tx=useTeamText();
 const formats=formatChoices.filter(([value])=>documentScope==='member'?['a4','thermal','slip'].includes(value):
  value!=='dossier'||Boolean(documentScope));
 const darija=tx("Format")!=="Format";
 const [format,setFormat]=useState(initialFormat),[offset,setOffset]=useState(initialOffset),[attempt,setAttempt]=useState(0);
 const [state,setState]=useState({loading:true,pages:0,error:''});
 const back=useRef(null),documentRoot=useRef(null),closeRef=useRef(close);
 closeRef.current=close;
 useEffect(()=>{
  const previous=document.activeElement,scroll=window.scrollY,alreadyActive=document.body.classList.contains('cp-preview-active');
  document.body.classList.add('cp-preview-active');window.scrollTo(0,0);back.current?.focus({preventScroll:true});
  const escape=e=>{if(e.key==='Escape'){e.preventDefault();closeRef.current();}};
  document.addEventListener('keydown',escape);
  return ()=>{document.removeEventListener('keydown',escape);if(!alreadyActive)document.body.classList.remove('cp-preview-active');if(!alreadyActive)window.scrollTo(0,scroll);if(previous?.isConnected)previous.focus({preventScroll:true});};
 },[]);
 useEffect(()=>{
  let cancelled=false,owned=null,frame=0;
  setState({loading:true,pages:0,error:''});
  const layout=()=>{
   if(!owned)return;
   const width=owned.clientWidth;
   if(!width)return;
   const style=getComputedStyle(owned),padding=parseFloat(style.paddingLeft)+parseFloat(style.paddingRight);
   const paperWidth=(format==='thermal'?100:210)*96/25.4;
   const zoom=Math.min(1,Math.max(.01,(width-padding-2)/paperWidth));
   if(owned.style.getPropertyValue('--cp-preview-zoom')!==String(zoom))owned.style.setProperty('--cp-preview-zoom',String(zoom));
  };
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(layout);}):null;
  window.addEventListener('resize',layout);
  (async()=>{
   try{
    const makePages=format==='dossier'?prepareParcelDocuments:format==='counter'?prepareCounterPrint:preparePrint;
    const pages=await makePages({parcels,sender,cityColors:demo?undefined:cityColors,connected,depositReceipt,depositGroups,format,offset:format==='a4'?offset:0});
    if(cancelled)return;
    await Promise.all([...pages.querySelectorAll('img')].map(img=>img.decode()));
    await document.fonts?.ready;
    if(cancelled)return;
    owned=pages;pages.classList.add('cp-preview-pages');pages.setAttribute('aria-label','Aperçu des documents à imprimer');
    pages.setAttribute('dir','ltr');document.body.append(pages);layout();observer?.observe(document.documentElement);documentRoot.current=pages;
    setState({loading:false,pages:pages.querySelectorAll('.cp-sheet').length,error:''});
   }catch(error){if(!cancelled)setState({loading:false,pages:0,error:error?.name==='EncodingError'?'Le logo ou un QR n’a pas pu être chargé. Réessayez avant d’imprimer.':error?.message||'Impossible de préparer les documents. Réessayez.'});}
  })();
  return ()=>{cancelled=true;cancelAnimationFrame(frame);observer?.disconnect();window.removeEventListener('resize',layout);owned?.remove();if(documentRoot.current===owned)documentRoot.current=null;};
 },[parcels,sender,cityColors,demo,connected,depositReceipt,depositGroups,format,offset,attempt]);
 async function print(){
  if(state.loading||state.error||!documentRoot.current?.isConnected)return;
  try{
   const bridge=native();
   const title=`ColisPrêt · ${tx(formats.find(([value])=>value===format)[1])}`;
   if(bridge)await bridge.print(title);
   else if(!openParcelPrintWindow(documentRoot.current,{title,thermal:format==='thermal',printLabel:tx("Imprimer"),closeLabel:tx("Fermer")}))
    throw Error('Popup unavailable');
  }catch{setState(current=>({...current,error:'La fenêtre d’impression n’a pas pu être ouverte. Réessayez ou revenez aux colis.'}));}
 }
 return createPortal(
  <header className="cp-preview-toolbar" dir={darija?'rtl':'ltr'} aria-label={tx("Réglages et impression")}>
   <div className="cp-preview-topline">
    <button ref={back} type="button" className="cp-preview-btn cp-preview-back" onClick={close}><ArrowLeft size={20} aria-hidden="true"/><span>{tx("Retour")}</span></button>
    <div className="cp-preview-title"><h1>{tx("Aperçu avant impression")}</h1><p role="status" aria-live="polite">{state.loading?tx("Préparation des documents…"):darija?`${state.pages} صفحة · ${parcels.length} كولي`:`${state.pages} page${state.pages>1?'s':''} · ${parcels.length} colis`}</p></div>
    <button type="button" className="cp-preview-btn cp-preview-print" onClick={print} disabled={state.loading||!!state.error||!state.pages}><Printer size={20} aria-hidden="true"/>{tx("Imprimer")}</button>
   </div>
   <div className="cp-preview-settings">
    <label htmlFor="cp-print-format">{tx("Format")}<select id="cp-print-format" value={format} onChange={event=>setFormat(event.target.value)}>{formats.map(([value,label])=><option key={value} value={value}>{tx(label)}</option>)}</select></label>
    {format==='a4'&&<label htmlFor="cp-print-offset">{tx("Emplacements déjà utilisés")}<select id="cp-print-offset" value={offset} onChange={event=>setOffset(Number(event.target.value))}><option value={0}>{tx("0 · commencer en haut à gauche")}</option><option value={1}>{tx("1 · commencer en haut à droite")}</option><option value={2}>{tx("2 · commencer en bas à gauche")}</option><option value={3}>{tx("3 · commencer en bas à droite")}</option></select></label>}
   </div>
   {['receipt','counter','dossier'].includes(format)&&<p className="cp-preview-disclaimer"><Info size={15} aria-hidden="true"/>{tx(connected?'Gardez le bon de dépôt et le numéro de colis.':'Projet à valider par TATA GOLDEN avant utilisation.')}</p>}
   {connected&&['a4','thermal','dossier','counter'].includes(format)&&<p className="cp-preview-qr-help">{tx('Ancienne étiquette ? Scannez-la dans ColisPrêt, ou réimprimez-la pour ouvrir le site avec la caméra.')}</p>}
   <details className="cp-preview-help">
    <summary>{tx("Conseils d’impression")}</summary>
    <p>{format==='thermal'?tx("Papier 100 × 150 mm."):tx("Papier A4.")}{' '+tx("Taille réelle / 100 %, sans marges ni en-têtes ajoutés. Choisissez « Enregistrer au format PDF » dans la fenêtre d’impression pour télécharger le document.")}</p>
    {demo&&<p>{tx('Exemple fictif, non enregistré.')}</p>}
    {!["a4","thermal","receipt","counter","dossier"].includes(format)&&<p>{tx("Ces documents ne constituent pas un affranchissement.")}</p>}
   </details>
   {state.error&&<div className="cp-preview-error" role="alert"><p>{tx(state.error)}</p><button type="button" className="cp-preview-btn" onClick={()=>setAttempt(value=>value+1)}><RotateCcw size={20} aria-hidden="true"/>{tx("Réessayer")}</button></div>}
  </header>,document.body);
}
