import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Building2,CalendarDays,ChevronLeft,ChevronRight,ClipboardList,PackagePlus,Printer} from 'lucide-react';
import './declarations.css';
import {cloudRPC} from './cloud.js';
import {useTeamText} from './TeamLanguage';

const monday=value=>{
 const date=new Date(value+'T00:00:00Z');
 if(Number.isNaN(date.valueOf()))return '';
 date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));
 return date.toISOString().slice(0,10);
};
function shiftDate(value,days){
 const date=new Date(value+'T00:00:00Z');
 if(Number.isNaN(date.valueOf()))return '';
 date.setUTCDate(date.getUTCDate()+days);
 return date.toISOString().slice(0,10);
}
const today=timezone=>{
 const parts=Object.fromEntries(new Intl.DateTimeFormat('fr-FR',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts().map(x=>[x.type,x.value]));
 return parts.year+'-'+parts.month+'-'+parts.day;
};
const title='Registre des objets à signaler';
const hint='Usage interne uniquement. Ce document n’est pas une déclaration officielle.';
const weekLabel='Semaine du lundi';
const zones={'Europe/Paris':'France (Paris)','Africa/Casablanca':'Maroc (Casablanca)'};
const loadError='Impossible de charger le registre. Réessayez.';
const headings=['Date du signalement','Référence du colis','Objet','Quantité'];
const stamp=(value,zone)=>new Intl.DateTimeFormat('fr-FR',{timeZone:zone,dateStyle:'short',timeStyle:'short'}).format(new Date(value));

export function ParcelDeclaration({parcelId=null,onAdded,embedded=false}){
 const tx=useTeamText();
 const [item,setItem]=useState(''),[quantity,setQuantity]=useState('1'),[busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState(false);
 const attempt=useRef(null);
 const form=<form className={embedded?"cp-reg-entry":"flow"} onSubmit={async e=>{
   e.preventDefault();if(busy||!item.trim())return;
   const args={p_parcel_id:parcelId,p_label:item.trim(),p_quantity:Number(quantity)};
   if(attempt.current?.key!==JSON.stringify(args))attempt.current={key:JSON.stringify(args),id:crypto.randomUUID()};
   setBusy(true);setError('');setDone(false);
   try{
    if(await cloudRPC('cp_add_parcel_declaration',{...args,p_entry_id:attempt.current.id})!==true)throw Error();
    attempt.current=null;setItem('');setQuantity('1');setDone(true);onAdded?.();
   }catch{setError('Le signalement n’a pas pu être confirmé. Réessayez ou consultez le registre.');}
   finally{setBusy(false);}
  }}>
   <p>{tx('Ajoutez seulement les objets à signaler. Ne saisissez pas de nom ni de coordonnées.')}</p>
   <div className={embedded?"cp-reg-fields":undefined}><label className="field">{tx('Objet')}<input maxLength={80} required value={item} disabled={busy} onChange={e=>{setDone(false);setItem(e.target.value);}}/></label>
   <label className="field">{tx('Quantité')}<input type="number" inputMode="numeric" min="1" max="999" required value={quantity} disabled={busy} onChange={e=>{setDone(false);setQuantity(e.target.value);}}/></label></div>
   <button className="btn primary" disabled={busy||!item.trim()}>{tx('Ajouter au registre')}</button>
   {error&&<p role="alert">{tx(error)}</p>}{done&&<p role="status">{tx('Objet ajouté au registre.')}</p>}
  </form>;
 if(embedded)return form;
 return <details className="cp-setup">
  <summary>{tx(parcelId?'Signaler un objet':'Signaler un objet sans colis')}</summary>
  {form}
 </details>;
}
function printReport(tx,results,week,site,timezone){
 const frame=document.createElement('iframe');
 frame.title=tx(title);frame.style.cssText='position:fixed;width:0;height:0;border:0;bottom:0;right:0';
 document.body.append(frame);
 const doc=frame.contentDocument, target=frame.contentWindow;
 if(!doc||!target){frame.remove();return;}
 doc.title=tx(title);doc.documentElement.lang=document.documentElement.lang;doc.documentElement.dir=document.documentElement.dir;
 const el=(parent,tag,value)=>{const node=doc.createElement(tag);if(value!==undefined)node.textContent=value;parent.append(node);return node;};
 el(doc.head,'style','@page{size:A4;margin:16mm}body{font:10.5pt system-ui;margin:0;color:#142b29}.brand{font-weight:750;letter-spacing:.07em;margin-bottom:4mm}.brand::before{content:"";display:inline-block;width:10mm;border-top:3px solid #9b5b25;margin-inline-end:3mm;vertical-align:middle}h1{font-size:19pt;line-height:1.12;margin:0 0 3mm}p{margin:0 0 3mm}.hint{font-size:9pt;margin-bottom:8mm;color:#394b4b}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{padding:2.5mm;border-block-end:1px solid #c8d3d0;text-align:start;overflow-wrap:anywhere;vertical-align:top}th{border-block-end:2px solid #20453e}th:nth-child(1){width:21%}th:nth-child(2){width:26%}th:nth-child(4){width:13%}td:nth-child(2){font-size:9.5pt}td:nth-child(2)>bdi[dir=ltr]{font:8.5pt ui-monospace,monospace;white-space:nowrap}th:last-child,td:last-child{text-align:center}tr{break-inside:avoid}thead{display:table-header-group}');
 el(doc.body,'p','TATA GOLDEN').className='brand';
 el(doc.body,'h1',tx(title));
 el(doc.body,'p',site+' · '+tx(weekLabel)+' '+week+' · '+tx(zones[timezone]));
 el(doc.body,'p',tx(hint)).className='hint';
 const table=el(doc.body,'table'),hr=el(el(table,'thead'),'tr'),body=el(table,'tbody');
 headings.forEach(h=>el(hr,'th',tx(h)));
 for(const row of results){
  const line=el(body,'tr');
  [stamp(row.created_at,timezone),row.reference??tx('Sans colis'),row.label,row.quantity].forEach((value,i)=>{
   const cell=el(line,'td');
   const content=el(cell,'bdi',value??'');
   if(i===0||(i===1&&row.reference)||i===3)content.dir='ltr';
  });
 }
 target.addEventListener('afterprint',()=>frame.remove(),{once:true});
 try{target.focus();target.print();}catch{frame.remove();}
}

export function DeclarationRegister({onClose,agencySiteId,refreshKey=0}){
 const tx=useTeamText();
 const [sites,setSites]=useState(null),[site,setSite]=useState(''),[week,setWeek]=useState(monday(today('Europe/Paris')));
 const selectedOffice=sites?.find(s=>s.id===site);
 const entryOffice=sites?.find(s=>s.id===agencySiteId&&s.active!==false);
 const timezone=selectedOffice?.timezone||'Europe/Paris';
 const [mode,setMode]=useState(null);
 const [report,setReport]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');

 useEffect(()=>{
  let active=true;
  const current=site;
  const previousZone=timezone;
  setError('');
  cloudRPC('cp_declaration_sites').then(options=>{
   if(!active)return;
   if(!Array.isArray(options))throw Error();
   setSites(options);
   const next=options.find(option=>option.id===current)??options.find(option=>option.id===agencySiteId&&option.active!==false)??options[0];
   if(next?.id!==current){
    setSite(next?.id??'');setReport(null);
    if(next)setWeek(monday(today(next.timezone)));
   }else if(next&&next.timezone!==previousZone){
    setWeek(monday(today(next.timezone)));setReport(null);
   }
  }).catch(()=>{if(active)setError(loadError);});
  return()=>{active=false;};
 },[agencySiteId,refreshKey]);
 function reset(){setReport(null);setError('');}
 async function load(append=false){
  if(busy||!site||!week)return;
  setBusy(true);setError('');if(!append)setReport(null);
  try{
   const next=await cloudRPC('cp_weekly_declarations',{p_site_id:site,p_monday:week,p_after:append?report.next_cursor:null});
   if(!Array.isArray(next?.rows))throw Error();
   setReport({...next,rows:append?[...report.rows,...next.rows]:next.rows});
  }catch{setError(loadError);}
  finally{setBusy(false);}
 }
 const canAdd=Boolean(entryOffice);
 const changeMode=next=>setMode(mode===next?null:next);
 return <section className="cp-reg" aria-label={tx(title)}>
  <header className="cp-reg-head">
   <p>{tx('Registre interne')}</p>
   <button type="button" className="btn secondary cp-reg-back" onClick={onClose}><ArrowLeft size={17} aria-hidden="true"/>{tx('Retour aux colis')}</button>
  </header>
  {!sites&&!error&&<p role="status">{tx('Communication avec le serveur…')}</p>}
  {entryOffice&&<div className="cp-reg-context">
   <Building2 size={20} aria-hidden="true"/>
   <div><small>{tx('Bureau de saisie')}</small><strong><bdi>{entryOffice.name}</bdi></strong>
   <small>{tx('Fuseau horaire')} : {tx(zones[entryOffice.timezone])}{entryOffice.timezone_default&&' '+tx('(par défaut)')}</small></div>
  </div>}
  {sites?.length===0&&<p role="status">{tx('Aucun bureau disponible pour ce registre.')}</p>}
  {selectedOffice&&<div className="cp-reg-actions">
   {canAdd&&<button type="button" className="cp-reg-action cp-reg-action-primary" aria-expanded={mode==='entry'} aria-controls="cp-reg-entry" onClick={()=>changeMode('entry')}>
    <PackagePlus size={23} aria-hidden="true"/><span><strong>{tx('Signaler un objet')}</strong><small>{tx('Sans créer de colis')}</small></span><ChevronRight size={18} aria-hidden="true"/>
   </button>}
   <button type="button" className={'cp-reg-action'+(canAdd?'':' cp-reg-action-primary')} aria-expanded={mode==='report'} aria-controls="cp-reg-report" onClick={()=>changeMode('report')}>
    <ClipboardList size={23} aria-hidden="true"/><span><strong>{tx('Voir le relevé')}</strong><small>{tx('Consulter et imprimer par semaine')}</small></span><ChevronRight size={18} aria-hidden="true"/>
   </button>
  </div>}
  {canAdd&&<section id="cp-reg-entry" className="cp-reg-panel" hidden={mode!=='entry'}>
   <h3>{tx('Signaler un objet sans colis')}</h3>
   <ParcelDeclaration key={entryOffice.id} onAdded={reset} embedded/>
  </section>}
  {selectedOffice&&<section id="cp-reg-report" className="cp-reg-panel" hidden={mode!=='report'}>
   <h3><CalendarDays size={20} aria-hidden="true"/>{tx('Relevé de la semaine')}</h3>
   <div className="cp-reg-context">
    <Building2 size={20} aria-hidden="true"/>
    <div>{sites.length===1?<strong><bdi>{selectedOffice.name}</bdi></strong>:<label className="field">
     {tx('Bureau du relevé')}<select aria-label={tx('Bureau du relevé')} value={site} disabled={busy} onChange={event=>{
      const next=sites.find(s=>s.id===event.target.value);
      if(!next)return;
      if(week===monday(today(timezone)))setWeek(monday(today(next.timezone)));
      setSite(next.id);reset();
     }}>{sites.map(s=><option key={s.id} value={s.id}>{s.name}{s.active===false?' · '+tx('Retiré, historique uniquement'):''}</option>)}</select>
    </label>}
    {selectedOffice.id!==entryOffice?.id&&<small>{tx('Fuseau horaire')} : {tx(zones[timezone])}{selectedOffice.timezone_default&&' '+tx('(par défaut)')}</small>}
    </div>
   </div>
   <form className="cp-reg-report-controls" onSubmit={e=>{e.preventDefault();void load();}}>
    <div className="cp-declaration-week">
     <button type="button" className="btn secondary cp-week-prev" aria-label={tx('Semaine précédente')} disabled={busy||!week} onClick={()=>{setWeek(shiftDate(week,-7));reset()}}><ChevronLeft size={18} aria-hidden="true"/></button>
     <label className="field">{tx(weekLabel)}<input type="date" required value={week} disabled={busy} onChange={e=>{setWeek(monday(e.target.value));reset();}}/></label>
     <button type="button" className="btn secondary cp-week-next" aria-label={tx('Semaine suivante')} disabled={busy||!week} onClick={()=>{setWeek(shiftDate(week,7));reset()}}><ChevronRight size={18} aria-hidden="true"/></button>
    </div>
    <button className="btn primary" disabled={!week||busy}>{tx('Afficher la semaine')}</button>
   </form>
   {busy&&<p role="status">{tx('Communication avec le serveur…')}</p>}
   {error&&<p role="alert">{tx(error)}</p>}
   {report&&(report.rows.length?<ol className="cp-reg-results">{report.rows.map(r=><li key={r.id}>
    <strong dir="auto">{r.label} × {r.quantity}</strong><bdi>{r.reference??tx('Sans colis')} · {stamp(r.created_at,timezone)}</bdi>
   </li>)}</ol>:<p className="cp-reg-empty">{tx('Aucun objet signalé cette semaine.')}</p>)}
   {report?.next_cursor&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>load(true)}>{tx('Charger les objets suivants')}</button>}
   {!!report?.rows.length&&!report.next_cursor&&<button type="button" className="btn primary cp-reg-print" disabled={busy} onClick={()=>printReport(tx,report.rows,week,selectedOffice.name,timezone)}><Printer size={18} aria-hidden="true"/>{tx('Imprimer le relevé')}</button>}
  </section>}
  {error&&!selectedOffice&&<p role="alert">{tx(error)}</p>}
 </section>;
}
