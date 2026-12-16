import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Check,ClipboardCheck,Copy,FileText,PackagePlus,Printer,RotateCcw,Tag,LayoutGrid} from 'lucide-react';
import {newId,blankAddress} from './model';
import {today,SITE} from './common';
import {preparePrint} from './printing';
import {Preview} from './Preview';
import './Tutorial.css';

const addresses=[
 {name:'Camille Exemple',address:'12 rue de la Démonstration',postalCode:'69001',city:'Lyon'},
 {name:'Sacha Démo',address:'4 allée des Exemples',postalCode:'44000',city:'Nantes'}
];
const formats=[
 ['thermal','Étiquette','100 × 150 mm',Tag,'Réglez votre imprimante sur 100 × 150 mm et imprimez à taille réelle.'],
 ['a4','Planche A4','4 emplacements',LayoutGrid,'Sur une planche entamée, choisissez la première case libre. Les autres restent vierges.'],
 ['slip','Bon de livraison','Articles et quantités',FileText,'Glissez le bon dans le colis. Le destinataire pourra vérifier les articles reçus.']
];
const sampleSender={...blankAddress(),company:'Atelier Démo',address:'1 place de l’Exemple',postalCode:'75001',city:'Paris'};
export function sample(index=0){
 return {id:newId(),ref:'EXEMPLE-0'+(index+1),order:'ESSAI',createdAt:new Date().toISOString(),date:today(),recipient:{...blankAddress(),...addresses[index]},clientId:'',carrier:'',tracking:'',weight:1.5,items:[{name:'Carnet de voyage',sku:'ESSAI',quantity:1}],notes:'',status:'ready'};
}

function Paper({parcels,format,offset}){
 const frame=useRef(null);
 const [error,setError]=useState('');
 const [loaded,setLoaded]=useState(false);
 useEffect(()=>{
  let stale=false;
  const container=frame.current;
  const resize=()=>{
   const page=container.querySelector('.cp-sheet');
   if(!page)return;
   const thermal=format==='thermal';
   const zoom=Math.min(1,(container.clientWidth-4)/((thermal?100:210)*96/25.4), (container.clientHeight-4)/((thermal?150:297)*96/25.4));
   page.style.zoom=Math.max(.1,zoom);
  };
  const observer=new ResizeObserver(resize);observer.observe(container);
  setError('');setLoaded(false);
  preparePrint({parcels,sender:sampleSender,format,offset:format==='a4'?offset:0}).then(async root=>{
   await Promise.all([...root.querySelectorAll('img')].map(img=>img.decode()));
   if(stale)return;
   container.replaceChildren(root);resize();setLoaded(true);
  }).catch(()=>{if(!stale)setError('Le document n’a pas pu être préparé. Changez de format pour réessayer.')});
  return ()=>{stale=true;observer.disconnect();container.replaceChildren()};
 },[parcels,format,offset]);
 return <div className="try-paper">
  <div ref={frame} className="try-fit" aria-hidden="true"/>
  {error?<p role="alert">{error}</p>:!loaded&&<p>Préparation du document…</p>}
 </div>
}

function CopyDemo(){
 const [copied,mark]=useState('');
 const url=SITE+'#demo';
 async function copy(){
  try{await navigator.clipboard.writeText(url);mark('done')}
  catch{mark('manual')}
 }
 return <div className="try-copy">
  <button className="btn text" onClick={copy}>{copied==='done'?<ClipboardCheck/>:<Copy/>}{copied==='done'?'Lien de l’essai copié':'Copier le lien de l’essai'}</button>
  {copied==='manual'&&<input aria-label="Lien de l’essai" readOnly value={url} onFocus={e=>e.target.select()}/>}
  <span className="sr-only" role="status">{copied==='done'?'Lien copié.':copied==='manual'?'Sélectionnez le lien pour le copier.':''}</span>
 </div>
}

export function Tutorial({exit}){
 const [parcels,setParcels]=useState(()=>[sample()]);
 const [format,select]=useState('thermal'),[offset,place]=useState(0),[full,show]=useState(false);
 const heading=useRef(null),action=useRef(null),previous=useRef(null);
 const person=parcels[0].recipient;
 const info=formats.find(([code])=>code===format);
 useEffect(()=>{
  if(full)return;
  if(previous.current!==null){
   window.scrollTo(0,previous.current);action.current?.focus({preventScroll:true});previous.current=null;
  }else{
   window.scrollTo(0,0);heading.current?.focus({preventScroll:true});
  }
  function key(e){if(e.key==='Escape'){e.preventDefault();exit()}}
  document.addEventListener('keydown',key);
  return ()=>document.removeEventListener('keydown',key);
 },[full]);
 function reset(){setParcels([sample()]);select('thermal');place(0);heading.current.focus();window.scrollTo(0,0)}
 if(full)return <Preview parcels={parcels} sender={sampleSender} initialFormat={format} initialOffset={offset} demo close={()=>show(false)}/>;
 return <main className="tutorial" data-guide="">
  <div className="try-top">
   <div className="brand"><img src="/colispret/logo.svg" width="36" height="36" alt=""/><span>TATA GOLDEN</span></div>
   <button className="btn text" onClick={()=>exit()}><ArrowLeft/>Quitter l’essai</button>
  </div>
  <div className="try-wrap">
   <div className="try-settings">
    <p className="kicker">Essai guidé</p>
    <h1 tabIndex={-1} ref={heading}>Votre première étiquette</h1>
    <p className="try-lead">Préparez l’envoi d’un carnet. Les adresses sont fictives et rien ne sera enregistré.</p>
    <fieldset>
     <legend><span>1</span>Choisissez le destinataire</legend>
     <div className="try-people">{addresses.map((a,i)=><button type="button" key={a.name} aria-pressed={a.name===person.name} onClick={()=>setParcels([sample(i)])}>
      <strong>{a.name}</strong><small>{a.postalCode} {a.city}</small>{a.name===person.name&&<Check size={17}/>}
     </button>)}</div>
    </fieldset>
    <fieldset>
     <legend><span>2</span>Choisissez le document</legend>
     <div className="try-formats">{formats.map(([code,label,desc,Icon])=><button type="button" key={code} aria-pressed={format===code} onClick={()=>select(code)}><Icon size={20}/><span><strong>{label}</strong><small>{desc}</small></span>{format===code&&<Check size={17}/>}</button>)}</div>
    </fieldset>
    {format==='a4'&&<fieldset>
     <legend className="try-position">Première case libre sur la feuille</legend>
     <div className="try-slots">{['En haut à gauche','En haut à droite','En bas à gauche','En bas à droite'].map((name,i)=><button type="button" key={name} aria-pressed={offset===i} onClick={()=>place(i)}><span className={'try-slot pos'+i} aria-hidden="true"/>{name}</button>)}</div>
    </fieldset>}
    <p className="try-help">{info[4]}</p>
    <div className="try-actions">
     <button className="btn primary" ref={action} onClick={()=>{previous.current=window.scrollY;show(true)}}><Printer/>Aperçu et impression</button>
     <button className="btn secondary" onClick={()=>exit(true)}><PackagePlus/>Créer mon colis</button>
    </div>
   </div>
   <section className="try-view" aria-label="Aperçu de l’exemple">
    <div className="try-row"><h2>Résultat</h2><button className="btn text" onClick={reset}><RotateCcw/>Recommencer</button></div>
    <p className="try-caption" role="status" aria-atomic="true">{info[1]} · {person.name}, {person.city}{format==='a4'?' · case '+(offset+1):''}</p>
    <Paper {...{parcels,format,offset}}/>
    <p className="try-note">Le QR identifie un colis sans contenir l’adresse. Cet exemple ne sera pas ajouté à votre carnet et ne vaut pas affranchissement.</p>
   </section>
   <div className="try-end"><CopyDemo/><button className="btn text" onClick={()=>exit()}>Ouvrir l’espace TATA GOLDEN <ArrowRight/></button></div>
  </div>
 </main>
}
