import {useTeamText} from './TeamLanguage';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Printer,RotateCcw} from 'lucide-react';
import {preparePrint} from './printing.js';
import {native} from './common.jsx';
import './Preview.css';

const formats=[['a4','Étiquettes A4 · 4 par page'],['thermal','Étiquettes thermiques · 100 × 150 mm'],['receipt','Bons de dépôt · CG en projet · A4'],['slip','Bons de livraison · A4'],['manifest','Liste de remise groupée · A4']];
export function Preview({parcels,sender,cityColors,close,initialFormat='a4',initialOffset=0,demo=false,connected=false}){
 const tx=useTeamText();
 const darija=tx("Format")!=="Format";
 const [format,setFormat]=useState(initialFormat),[offset,setOffset]=useState(initialOffset),[attempt,setAttempt]=useState(0);
 const [state,setState]=useState({loading:true,pages:0,error:''});
 const toolbar=useRef(null),back=useRef(null),documentRoot=useRef(null),closeRef=useRef(close);
 closeRef.current=close;
 useEffect(()=>{
  const previous=document.activeElement,alreadyActive=document.body.classList.contains('cp-preview-active');
  document.body.classList.add('cp-preview-active');back.current?.focus();
  const escape=e=>{if(e.key==='Escape'){e.preventDefault();closeRef.current();}};
  document.addEventListener('keydown',escape);
  return ()=>{document.removeEventListener('keydown',escape);if(!alreadyActive)document.body.classList.remove('cp-preview-active');if(previous?.isConnected)previous.focus({preventScroll:true});};
 },[]);
 useEffect(()=>{
  let cancelled=false,owned=null;
  setState({loading:true,pages:0,error:''});
  const layout=()=>{
   const height=toolbar.current?.getBoundingClientRect().height||200;
   const width=Math.min(document.documentElement.clientWidth,window.visualViewport?.width||Infinity);
   const paperWidth=(format==='thermal'?100:210)*96/25.4;
   const zoom=Math.min(1,Math.max(.1,(width-32)/paperWidth));
   owned?.style.setProperty('--cp-preview-zoom',String(zoom));
   owned?.style.setProperty('--cp-preview-top',`${height+16}px`);
  };
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(layout):null;
  if(toolbar.current)observer?.observe(toolbar.current);
  window.addEventListener('resize',layout);window.visualViewport?.addEventListener('resize',layout);
  (async()=>{
   try{
    const pages=await preparePrint({parcels,sender,cityColors:demo?undefined:cityColors,connected,format,offset:format==='a4'?offset:0});
    if(cancelled)return;
    await Promise.all([...pages.querySelectorAll('img')].map(img=>img.decode()));
    await document.fonts?.ready;
    if(cancelled)return;
    owned=pages;pages.classList.add('cp-preview-pages');pages.setAttribute('aria-label','Aperçu des documents à imprimer');
    layout();document.body.append(pages);documentRoot.current=pages;
    setState({loading:false,pages:pages.querySelectorAll('.cp-sheet').length,error:''});
   }catch(error){if(!cancelled)setState({loading:false,pages:0,error:error?.name==='EncodingError'?'Le logo ou un QR n’a pas pu être chargé. Réessayez avant d’imprimer.':error?.message||'Impossible de préparer les documents. Réessayez.'});}
  })();
  return ()=>{cancelled=true;observer?.disconnect();window.removeEventListener('resize',layout);window.visualViewport?.removeEventListener('resize',layout);owned?.remove();if(documentRoot.current===owned)documentRoot.current=null;};
 },[parcels,sender,cityColors,demo,connected,format,offset,attempt]);
 async function print(){
  if(state.loading||state.error||!documentRoot.current?.isConnected)return;
  try{
   const bridge=native();
   if(bridge)await bridge.print(`ColisPrêt — ${formats.find(([value])=>value===format)[1]}`);
   else window.print();
  }catch{setState(current=>({...current,error:'La fenêtre d’impression n’a pas pu être ouverte. Réessayez ou revenez aux colis.'}));}
 }
 return <>
  <header className="cp-preview-toolbar" ref={toolbar} aria-label={tx("Réglages et impression")}>
   <div className="cp-preview-topline">
    <button ref={back} type="button" className="btn secondary" onClick={close}><ArrowLeft size={20} aria-hidden="true"/>{tx("Retour")}</button>
    <div className="cp-preview-title"><h1>{tx("Aperçu avant impression")}</h1><p role="status" aria-live="polite">{state.loading?tx("Préparation des documents…"):darija?`${state.pages} صفحة · ${parcels.length} كولي`:`${state.pages} page${state.pages>1?'s':''} · ${parcels.length} colis`}</p></div>
    <button type="button" className="btn primary cp-preview-print" onClick={print} disabled={state.loading||!!state.error||!state.pages}><Printer size={20} aria-hidden="true"/>{tx("Imprimer / PDF")}</button>
   </div>
   <div className="cp-preview-settings">
    <label htmlFor="cp-print-format">{tx("Format")}<select id="cp-print-format" value={format} onChange={event=>setFormat(event.target.value)}>{formats.map(([value,label])=><option key={value} value={value}>{tx(label)}</option>)}</select></label>
    {format==='a4'&&<label htmlFor="cp-print-offset">{tx("Emplacements déjà utilisés")}<select id="cp-print-offset" value={offset} onChange={event=>setOffset(Number(event.target.value))}><option value={0}>{tx("0 · commencer en haut à gauche")}</option><option value={1}>{tx("1 · commencer en haut à droite")}</option><option value={2}>{tx("2 · commencer en bas à gauche")}</option><option value={3}>{tx("3 · commencer en bas à droite")}</option></select></label>}
    <p className="cp-preview-guidance">{format==='thermal'?tx("Papier 100 × 150 mm."):tx("Papier A4.")}{' '+tx("Taille réelle / 100 %, sans marges ni en-têtes ajoutés. Choisissez « Enregistrer au format PDF » dans la fenêtre d’impression pour télécharger le document.")}</p>
   </div>
   <p className="cp-preview-disclaimer">{demo?tx('Exemple fictif, non enregistré.')+' ':''}{format==='receipt'&&tx('Projet à valider par TATA GOLDEN avant utilisation.')+' '}{tx("Ces documents ne constituent pas un affranchissement.")}</p>
   {state.error&&<div className="cp-preview-error" role="alert"><p>{tx(state.error)}</p><button type="button" className="btn secondary" onClick={()=>setAttempt(value=>value+1)}><RotateCcw size={20} aria-hidden="true"/>{tx("Réessayer")}</button></div>}
  </header>
 </>;
}
