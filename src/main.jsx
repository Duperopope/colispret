import {useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Package,UsersRound,Settings2,Download,ScanLine,Printer,ArrowUpRight,ShieldCheck,CirclePlay,Share2,Plus,ChevronRight,Search,ArrowRight,UserRoundPlus} from 'lucide-react';
import {loadState,saveState} from './store';
import {newId} from './model';
import {ContactEditor,ParcelEditor,Detail} from './Forms';
import {Data} from './Data';
import {Handoff} from './Handoff';
import {Scanner} from './Scanner';
import {Preview} from './Preview';
import {statuses,day,person,locationOf,statusLabel,normalize,Dialog,Install,Confirm} from './common';
import './style.css';
import {Tutorial,sample as example} from './Tutorial';
import {Connected} from './Connected';

const android=location.hostname==='appassets.androidplatform.net';
const navigation=[['parcels','Colis locaux',Package],['data','Données locales',Settings2]];
const isTeam=()=>!['#local','#demo','#installer'].includes(location.hash);
function skipToContent(event){event.preventDefault();document.getElementById('contenu')?.focus();}
const TITLES={parcels:'Mes colis',clients:'Destinataires',data:'Données et réglages'};
const APP='/colispret/',NO_SENDER=Object.freeze({});
function Shell({tab,go,open,installed,launch}){
 return <aside className={tab==='team'?'team-sidebar':'local-sidebar'}>
  <div className="brand app-brand">
   <img src={APP+'logo.svg'} width="42" height="42" alt=""/>
   <span className="app-brand-wordmark"><strong>TATA GOLDEN</strong><small>France → Maroc</small></span>
  </div>
  <nav aria-label="Navigation principale">
   <a className="team-link" aria-current={tab==='team'?'page':undefined} href="#equipe"><ShieldCheck aria-hidden="true"/><span>Espace équipe</span></a>
   {tab==='team'?<a className="team-link" href="#local"><Package aria-hidden="true"/><span>Mode local</span></a>:navigation.map(([k,label,Icon])=><button key={k} aria-current={k===tab?'page':undefined} onClick={()=>go(k)}><Icon aria-hidden="true"/>{label}</button>)}
  </nav>
  <div className="aside-end"><button type="button" className="btn try-launch" aria-label="Essai guidé" onClick={launch}><CirclePlay/><span className="try-label">Essai <span>guidé</span></span></button><button className="install" onClick={()=>open({type:'install'})}>{installed?<Share2/>:<Download/>}{installed?'Partager':'Installer'}<ArrowUpRight/></button><small>Créé par Samir Medjaher</small></div>
 </aside>
}
function Empty({open,preview}){
 return <div className="welcome">
  <section className="hero">
   <div><p className="kicker">France → Maroc</p><h2>Du premier colis à l’étiquette.</h2><p>Enregistrez le colis du client, imprimez son bon de dépôt et son étiquette QR, puis suivez-le jusqu’à la remise au destinataire.</p>
   <div className="row"><button className="btn primary" onClick={()=>open({type:'new'})}><Plus/>Nouveau colis</button><button className="btn text" onClick={()=>preview([example()],true,'slip')}>Voir un exemple <ArrowRight/></button></div></div>
   <img src={APP+'parcel.svg'} width="300" height="190" alt=""/>
  </section>
  <h2 className="subhead">Accès rapide</h2>
  <div className="shortcuts">{[
   [Printer,'Tester l’impression','A4 ou étiquette 100 × 150 mm',()=>preview([example()],true)]
  ].map(([Icon,label,detail,action])=><button key={label} onClick={action}><Icon/><span><strong>{label}</strong><small>{detail}</small></span><ChevronRight/></button>)}</div>
  <p className="hint"><ShieldCheck/>Les colis créés en mode local restent sur cet appareil. Pour les partager avec l’équipe, utilisez l’espace équipe.</p>
 </div>
}
function Catalogue({tab,state,open,preview,go}){
 const contacts=tab==='clients', list=contacts?state.clients:state.parcels;
 const [q,query]=useState(''),[status,filter]=useState(''),[selection,pick]=useState([]),[limit,extend]=useState(40);
 const needle=normalize(q);
 const filtered=list.filter(x=>(!status||x.status===status)&&(!needle||normalize([...(contacts?[]:[x.ref,x.order,x.tracking,x.carrier,...x.items.map(i=>i.name+' '+i.sku)]),...Object.values(contacts?x:x.recipient)].join(' ')).includes(needle)));
 const shown=filtered.slice(0,limit);
 const selected=new Set(selection),batch=filtered.filter(x=>selected.has(x.id));
 const all=shown.length>0&&shown.every(x=>selected.has(x.id));
 function reset(){pick([]);extend(40)}
 function select(on,items){const ids=items.map(x=>x.id);pick(on?[...new Set([...selection,...ids])]:selection.filter(id=>!ids.includes(id)))}
 if(!list.length)return contacts?<section className="box empty"><UsersRound/><h2>Votre carnet d’adresses</h2><p>Enregistrez une première adresse ou importez les destinataires d’un fichier CSV.</p><div className="row"><button className="btn primary" onClick={()=>open({type:'newClient'})}><UserRoundPlus/>Ajouter un destinataire</button><button className="btn secondary" onClick={()=>go('data')}>Accéder à l’import CSV</button></div></section>:<Empty {...{open,preview}}/>;
 return <section className="catalog">
  <div className="bar">
   <label className="search"><Search/><input type="search" aria-label="Rechercher" value={q} placeholder={contacts?'Nom, adresse, entreprise…':'Référence, destinataire, commande…'} onChange={e=>{query(e.target.value);reset()}}/></label>
   {!contacts&&<select aria-label="Filtrer par statut" value={status} onChange={e=>{filter(e.target.value);reset()}}><option value="">Tous les statuts</option>{Object.entries(statuses).map(([v,s])=><option key={v} value={v}>{s}</option>)}</select>}
  </div>
  <div className="row controls">
   {!contacts&&<label className="check"><input disabled={!shown.length} type="checkbox" checked={all} onChange={e=>select(e.target.checked,shown)}/>Tout sélectionner ({shown.length})</label>}
   <span role="status">{filtered.length} résultat{filtered.length>1?'s':''}</span>
   {!!batch.length&&<button className="btn primary" disabled={batch.length>500} onClick={()=>preview(batch)}><Printer/>Imprimer ({batch.length})</button>}
   {batch.length>500&&<span role="alert">Maximum 500 colis par impression.</span>}
  </div>
  <ul className="records">{shown.map(x=>{
   const a=contacts?x:x.recipient;
   return <li key={x.id}>
    {!contacts&&<label className="cb"><input type="checkbox" aria-label={'Sélectionner '+x.ref} checked={selected.has(x.id)} onChange={e=>select(e.target.checked,[x])}/></label>}
    <button className="record" onClick={()=>open({type:contacts?'contact':'parcel',id:x.id})}>
     {contacts?<span className="avatar">{person(a).slice(0,1).toUpperCase()}</span>:<span className="ref"><strong>{x.ref}</strong><small>{day(x.date)}</small></span>}
     <span className="name" dir="auto"><strong>{person(a)}</strong><small>{contacts?a.address+' · ':''}{locationOf(a)}</small></span>
     {!contacts&&statusLabel(x.status)}<ChevronRight/>
    </button>
    {contacts?<button aria-label={'Créer un colis pour '+person(a)} className="icon" onClick={()=>open({type:'new',client:x})}><Plus/></button>:<button aria-label={'Imprimer '+x.ref} className="icon" onClick={()=>preview([x])}><Printer/></button>}
   </li>
  })}</ul>
  {!filtered.length&&<p className="empty">Aucun résultat pour cette recherche.</p>}
  {limit<filtered.length&&<button className="btn secondary more" onClick={()=>extend(limit+40)}>Afficher la suite</button>}
 </section>
}
function App(){
 const [state,update]=useState(null), [error,fail]=useState(''),[tab,setTab]=useState('parcels'), [modal,open]=useState(location.hash==='#installer'?{type:'install'}:null);
 const [sheets,print]=useState(null),[notice,say]=useState(''),[prompt,setPrompt]=useState(null),[installed,install]=useState(android||matchMedia('(display-mode: standalone)').matches||!!navigator.standalone);
 const timer=useRef(),heading=useRef(),lastFocus=useRef(),scroll=useRef(0);
 const [tutorial,guide]=useState(location.hash==='#demo');
 const [team,setTeam]=useState(isTeam);
 function launch(){
  if(document.querySelector('dialog[open],.cp-preview-active,[data-guide]'))return;
  lastFocus.current=document.activeElement;scroll.current=window.scrollY;
  if(location.hash!=='#demo')history.replaceState(null,'',location.pathname+'#demo');
  guide(true);
 }
 function exitGuide(create=false){
  if(location.hash==='#demo')history.replaceState(null,'',location.pathname+location.search+'#local');
  guide(false);
  if(create){go('parcels');open({type:'new'})}
  else requestAnimationFrame(()=>{
    window.scrollTo(0,scroll.current);
    const el=lastFocus.current;
    (el?.isConnected&&el!==document.body?el:heading.current)?.focus({preventScroll:true});
  });
 }
 useEffect(()=>{
  if(!team&&!state&&!tutorial&&!error)loadState().then(update).catch(e=>fail(e.message));
 },[team,tutorial,state,error]);
 function notify(text){say(text);clearTimeout(timer.current);timer.current=setTimeout(()=>say(''),5500)}
 useEffect(()=>{
  function offer(e){e.preventDefault();setPrompt(e)}
  function done(){install(true);setPrompt(null)}
  function shortcut(){
   const shared=isTeam();
   setTeam(shared);
   if(shared){open(null);print(null);guide(false);return;}
   if(location.hash==='#local'){setTab('parcels');open(null);print(null);guide(false);return;}
   if(document.querySelector('dialog[open],.cp-preview-active'))return;
   if(location.hash==='#demo')launch();
   else if(location.hash==='#installer'){guide(false);open({type:'install'});history.replaceState(null,'',location.pathname+location.search+'#local')}
   else if(document.querySelector('[data-guide]'))guide(false);
  }
  function goBack(event){
   const dialog=document.querySelector('dialog[open]');
   if(dialog){
    event.preventDefault();
    dialog.dispatchEvent(new Event('cancel',{cancelable:true}));
   }else if(document.body.classList.contains('cp-preview-active')||document.querySelector('[data-guide]')){
    event.preventDefault();
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',cancelable:true}));
   }
  }
  addEventListener('colispret-native-back',goBack);
  function result({detail:d}){notify(({saved:'Fichier enregistré.',opened:'Dialogue ouvert.',cancelled:'Opération annulée.',busy:'Action déjà en cours.'})[d.status]||'Opération Android impossible. Réessayez.')}
  shortcut();
  addEventListener('beforeinstallprompt',offer);addEventListener('appinstalled',done);
  addEventListener('colispret-native-result',result);addEventListener('hashchange',shortcut);
  if(import.meta.env.PROD&&!android&&'serviceWorker' in navigator)navigator.serviceWorker.register(APP+'sw.js',{scope:APP}).catch(()=>notify('Le mode hors connexion est indisponible.'));
  return ()=>{removeEventListener('colispret-native-back',goBack);removeEventListener('beforeinstallprompt',offer);removeEventListener('appinstalled',done);removeEventListener('hashchange',shortcut);removeEventListener('colispret-native-result',result);clearTimeout(timer.current)}
 },[]);
 async function save(next){const saved=await saveState(next);update(saved);return saved}
 function close(){open(null)}
 function go(t){if(location.hash!=='#local')history.replaceState(null,'',location.pathname+location.search+'#local');setTeam(false);setTab(t);window.scrollTo(0,0);requestAnimationFrame(()=>heading.current?.focus({preventScroll:true}))}
 function preview(parcels,demo=false,initialFormat='a4'){close();print({parcels,demo,initialFormat});window.scrollTo(0,0)}
 const guideView=tutorial?<Tutorial exit={exitGuide}/>:null;
 if(team)return <><a className="skip" href="#contenu" onClick={skipToContent}>Aller au contenu</a><div className="shell"><Shell tab="team" {...{go,open,installed}} launch={()=>{go('parcels');launch();}}/><main className="main" id="contenu" tabIndex={-1}><Connected close={()=>go('parcels')} cityColors={state?.cityColors}/></main></div>{modal?.type==='install'&&<Dialog title="Installation et partage" close={close}><Install {...{prompt,setPrompt,installed}}/></Dialog>}</>;
 if(tutorial&&!state)return <>{guideView}{notice&&<div role="status" className="toast">{notice}</div>}</>;
 if(error)return <main className="body flow"><h1>Stockage indisponible</h1><p role="alert">{error}</p><p>Vérifiez que le stockage de ce site est autorisé. Conservez vos données locales.</p><button className="btn primary" onClick={()=>location.reload()}>Réessayer</button><button className="btn secondary" onClick={launch}>Essai guidé</button></main>;
 if(!state)return <p className="body" role="status">Ouverture de l’espace TATA GOLDEN…</p>;
 if(sheets)return <><Preview cityColors={sheets.demo?undefined:state.cityColors} initialFormat={sheets.initialFormat} demo={sheets.demo} parcels={sheets.parcels} sender={sheets.demo||!person(state.sender)?NO_SENDER:state.sender} close={()=>{print(null);go(tab)}}/>{notice&&<div role="status" className="toast">{notice}</div>}</>;
 const props={state,open,save,close,notify,preview};
 const t=modal?.type;
 function find(code,scannedId){
  const found=state.parcels.filter(x=>scannedId?x.id===scannedId:normalize(x.ref)===normalize(code)||x.id===code.toLowerCase());
  if(found.length===1)open({type:'parcel',id:found[0].id,scannedId:found[0].status==='stored'?scannedId:undefined});
  else open({type:'scan',attempt:newId(),error:found.length?'Plusieurs colis correspondent. Recherchez la référence dans Mes colis.':'Colis introuvable sur cet appareil. Vérifiez la référence ou restaurez votre sauvegarde.'})
 }
 const hasData=tab==='parcels'?state.parcels.length:state.clients.length;
 return <>
  {guideView}
  <div hidden={tutorial}>
  <a className="skip" href="#contenu" onClick={skipToContent}>Aller au contenu</a>
  <div className="shell">
   <Shell {...{tab,go,open,installed,launch}}/>
   <main className="main" id="contenu" tabIndex={-1}>
    <header>
     <div><p className="eyebrow">{tab==='parcels'?'TATA GOLDEN · Mode local':tab==='clients'?'Carnet d’adresses':'Préférences'}</p><h1 ref={heading} tabIndex={-1}>{TITLES[tab]}</h1></div>
     <div className="row">
      {tab==='parcels'&&<button className="btn secondary" onClick={()=>open({type:'scan'})}><ScanLine/>Scanner</button>}
      {tab==='parcels'&&<button className="btn secondary" onClick={()=>open({type:'handoffImport'})}>Importer un colis</button>}
      {tab!=='data'&&!!hasData&&<button className="btn primary" onClick={()=>open({type:tab==='parcels'?'new':'newClient'})}><Plus/>{tab==='parcels'?'Nouveau colis':'Ajouter un destinataire'}</button>}
     </div>
    </header>
    {tab==='data'?<Data {...props} openLocalContacts={()=>go('clients')}/>:<Catalogue key={tab} tab={tab} go={go} {...props}/>}
   </main>
  </div>
  </div>
  {notice&&<div role="status" className="toast">{notice}</div>}
  {['new','duplicate','edit'].includes(t)&&<ParcelEditor key={t} {...props} {...modal} duplicate={t==='duplicate'}/>}
  {['sender','newClient','editClient'].includes(t)&&<ContactEditor key={t} {...props} {...modal} sender={t==='sender'}/>}
  {t==='parcel'&&<Detail {...props} scannedId={modal.scannedId} parcel={state.parcels.find(x=>x.id===modal.id)}/>}
  {t==='contact'&&<Detail {...props} client={state.clients.find(x=>x.id===modal.id)}/>}
  {t==='confirm'&&<Dialog title="Confirmer la suppression" close={close}><Confirm {...modal} label="Supprimer" close={close}/></Dialog>}
  {t==='scan'&&<Dialog title="Scanner un colis" close={close}><div className="body">{modal.error&&<p role="alert">{modal.error}</p>}<Scanner key={modal.attempt||'scan'} onRead={find}/></div></Dialog>}
  {(t==='handoffImport'||t==='handoffExport')&&<Handoff {...props} parcel={t==='handoffExport'?state.parcels.find(p=>p.id===modal.id):undefined}/>}
  {t==='install'&&<Dialog title="Installation et partage" close={close}><Install {...{prompt,setPrompt,installed}}/></Dialog>}
 </>
}
createRoot(document.getElementById('root')).render(<App/>);
