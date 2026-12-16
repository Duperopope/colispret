import {useEffect,useState} from 'react';
import {cloudConfigured,cloudRPC,getCloudSession,register,signIn,signOut} from './cloud.js';
import {Dialog,statusLabel,statuses} from './common.jsx';
import {DeliveryProof,ProofReader} from './DeliveryProof.jsx';
import {Preview} from './Preview.jsx';
import {Scanner} from './Scanner.jsx';
import {stages} from './workflow.js';
import {roleForStage} from './operators.js';
import {handlingLabels} from './labels.js';
import './connected.css';

const names={agency:'Tata Golden',carrier:'Transporteur',depot:'Point de dépôt'};
const actions={received:'Confirmer la réception',labelled:'Confirmer l’étiquetage',stored:'Confirmer le stockage',collected:'Confirmer l’enlèvement',transit:'Confirmer le départ vers le Maroc',depot:'Confirmer l’arrivée au dépôt',delivered:'Confirmer la remise'};
const places={stored:'Zone de stockage',depot:'Nom du point de dépôt'};
const dateFormat=new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short'});
const labelOf=p=>p.data.ref||p.id;
const showError=e=>e?.message||'Impossible de joindre le suivi partagé. Réessayez.';
const streetFields={name:'Nom',address:'Adresse',city:'Ville',postalCode:'Code postal',country:'Pays',phone:'Téléphone'};

function ConnectForm({submit,activate,busy}) {
 const [newAccount,setNewAccount]=useState(false);
 return <form className="flow" onSubmit={e=>{e.preventDefault();const fields=new FormData(e.currentTarget);(newAccount?activate:submit)(fields.get('email'),fields.get('password'));}}>
  <p>{newAccount?'Créez un compte avec l’adresse autorisée par Tata Golden. Confirmez le courriel reçu avant de revenir vous connecter.':'Identifiez-vous avec le compte autorisé par votre responsable.'}</p>
  <label className="field">Courriel<input type="email" name="email" autoComplete="username" required/></label>
  <label className="field">Mot de passe<input type="password" name="password" autoComplete={newAccount?'new-password':'current-password'} minLength={newAccount?12:undefined} required/></label>
  <button className="btn primary" disabled={busy}>{newAccount?'Créer mon compte':'Se connecter'}</button>
  <button type="button" className="btn secondary" disabled={busy} onClick={()=>setNewAccount(x=>!x)}>{newAccount?'Retour à la connexion':'Première connexion'}</button>
 </form>;
}
function AddressFields({prefix,label,country}) {
 return <fieldset className="flow cp-connected-address"><legend>{label}</legend>
  {Object.entries(streetFields).map(([field,text])=><label key={field} className="field">{text}<input
    name={prefix+'.'+field} required={['name','address','city','country'].includes(field)}
    maxLength={{address:64,name:64,city:40,postalCode:16,country:40,phone:32}[field]}
    defaultValue={field==='country'?country:undefined} type={field==='phone'?'tel':'text'}/></label>)}
 </fieldset>;
}
function Create({options,create,busy,cancel}) {
 const {depots=[],carriers=[]}=options||{};
 return <form className="flow" onSubmit={e=>{
  e.preventDefault();const fields=new FormData(e.currentTarget);
  const address=prefix=>Object.fromEntries(Object.keys(streetFields).map(k=>[k,String(fields.get(prefix+'.'+k)).trim()]).filter(([k,v])=>v||['name','address','city','country'].includes(k)));
  const ref=fields.get('ref').trim(), weight=fields.get('weight');
  create({p_data:{sender:address('sender'),recipient:address('recipient'),...(ref?{ref}:{}),...(weight?{weight:Number(weight)}:{}),handling:fields.getAll('handling')},p_depot_site_id:fields.get('depot'),p_carrier_user_id:fields.get('carrier')});
 }}>
  <h2>Nouveau colis partagé</h2>
  {!depots.length||!carriers.length?<p role="status">Aucune affectation disponible. Demandez à votre responsable de configurer les dépôts et transporteurs.</p>:<>
   <div className="cp-connected-grid"><AddressFields prefix="sender" label="Client expéditeur" country="France"/><AddressFields prefix="recipient" label="Client destinataire" country="Maroc"/></div>
   <div className="cp-connected-grid">
    <label className="field">Référence<input name="ref" maxLength={64}/></label>
    <label className="field">Poids (kg)<input name="weight" type="number" step=".001" min=".001" max="100000"/></label>
    <label className="field">Point de dépôt<select required name="depot"><option value="">Choisir…</option>{depots.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
    <label className="field">Transporteur<select required name="carrier"><option value="">Choisir…</option>{carriers.map(c=><option key={c.user_id} value={c.user_id}>{c.operator_id}</option>)}</select></label>
   </div>
   <fieldset><legend>Mentions de manutention</legend>
     {Object.entries(handlingLabels).map(([code,text])=><label className="check" key={code}><input type="checkbox" name="handling" value={code}/>{text}</label>)}
   </fieldset>
   <button className="btn primary" disabled={busy}>Créer dans le suivi partagé</button>
  </>}
  <button className="btn secondary" type="button" onClick={cancel} disabled={busy}>Annuler</button>
 </form>;
}
function Stage({parcel,next,busy,advance,scannedId,startScan}) {
 const [location,locate]=useState(''),[receiptGiven,confirm]=useState(false),[proof,prove]=useState(null);
 if(next==='collected'&&scannedId!==parcel.id)return <div className="flow">
  <p>Scannez le QR de ce colis pour l’enlever.</p><button className="btn primary" onClick={startScan} disabled={busy}>Scanner pour l’enlèvement</button></div>;
 return <fieldset className="flow" disabled={busy}>
  <legend>Prochaine étape</legend>
  {places[next]&&<label className="field">{places[next]}<input maxLength={80} value={location} onChange={e=>locate(e.target.value)}/></label>}
  {next==='received'&&<>
   <p className="hint">Les conditions générales du bon sont en projet. Ne pas utiliser pour des envois réels.</p>
   <label className="check"><input type="checkbox" checked={receiptGiven} onChange={e=>confirm(e.target.checked)}/>J’ai vérifié le contenu et remis le bon à l’expéditeur.</label>
  </>}
  {next==='collected'&&<p role="status">QR reconnu. Vérifiez le colis avant de continuer.</p>}
  {next==='delivered'&&<DeliveryProof shipmentId={parcel.id} onChange={prove}/>}
  <button className="btn primary" type="button"
    disabled={(places[next]&&!location.trim())||(next==='received'&&!receiptGiven)||(next==='delivered'&&!proof)}
    onClick={()=>advance({p_id:parcel.id,p_expected_status:parcel.status,
      p_location:places[next]?location.trim():null,p_receipt_given:receiptGiven,
      p_scanned_id:next==='collected'?scannedId:null,p_proof:next==='delivered'?proof:null})}>{actions[next]}</button>
 </fieldset>;
}
function ParcelDetail({parcel,actor,busy,advance,scannedId,startScan,print}) {
 const next=parcel.status==='draft'?stages[0]:stages[stages.indexOf(parcel.status)+1];
 const authorized=next&&roleForStage(next)===actor.role;
 const events=parcel.events||[];
 const proof=events.at(-1)?.proof;
 return <section className="flow" aria-label="Colis partagé">
  <h2>{labelOf(parcel)}</h2>{statusLabel(parcel.status)}
  <div className="cp-connected-grid">{[['Expéditeur',parcel.data.sender],['Destinataire',parcel.data.recipient]].map(([label,address])=>
   <address key={label}><div>{label}</div><div>{address?.name}</div><div>{address?.address}</div>
    <div>{[address?.postalCode,address?.city,address?.country].filter(Boolean).join(' · ')}</div>{address?.phone&&<div>{address?.phone}</div>}</address>)}</div>
  {actor.role==='agency'&&<div className="row"><button className="btn secondary" disabled={busy} onClick={()=>print('receipt')}>Bon de dépôt</button>
   <button className="btn secondary" disabled={busy} onClick={()=>print('thermal')}>Étiquette QR</button></div>}
  {authorized?<Stage key={parcel.id+':'+parcel.status} {...{parcel,next,busy,advance,scannedId,startScan}}/>:
   <p className="hint">{next?'L’étape suivante est réservée au rôle '+names[roleForStage(next)].toLowerCase()+'.':'Parcours terminé.'}</p>}
  {!!events.length&&<details><summary>Historique des passages</summary><ol>{events.map(e=><li key={e.status}>
   {statuses[e.status]} · {e.actorId} · <time dateTime={e.at}>{dateFormat.format(new Date(e.at))}</time>
   {e.location&&' · '+e.location}</li>)}</ol></details>}
  {actor.role==='depot'&&proof&&<ProofReader key={proof.archiveSha256} proof={proof}/>}
 </section>;
}
export function Connected({close,cityColors}) {
 const [session,setSession]=useState(null), [actor,setActor]=useState(null), [rows,setRows]=useState([]);
 const [notice,setNotice]=useState('');
 const [error,setError]=useState(''),[busy,setBusy]=useState(cloudConfigured),[selected,select]=useState(null);
 const [scan,setScan]=useState(false),[scanError,setScanError]=useState(''),[scanAttempt,setScanAttempt]=useState(0),[scannedId,setScanId]=useState(null);
 const [options,setOptions]=useState(null),[print,setPrint]=useState(null);
 useEffect(()=>{
  if(!cloudConfigured)return;
  let live=true;
  (async()=>{try{
   const stored=await getCloudSession();if(!live||!stored)return;setSession(stored);
   const id=await cloudRPC('cp_my_actor');if(!live)return;setActor(id);
   if(id){const list=await cloudRPC('cp_list_parcels');if(live)setRows(list);}
  }catch(e){if(live){if(e?.status===401)setSession(null);setError(showError(e));}}
  finally{if(live)setBusy(false);}})();
  return ()=>{live=false};
 },[]);
 async function perform(task,{clearRows=false}={}) {
  setBusy(true);setError('');
  try{await task();}catch(e){
   if(e?.status===401){setSession(null);setActor(null);setRows([]);setOptions(null);setScan(false);select(null);setScanId(null);}
   else if(clearRows)setRows([]);setError(showError(e));
  }
  finally{setBusy(false);}
 }
 async function refresh(){
  let id=await cloudRPC('cp_my_actor');
  if(!id&&await cloudRPC('cp_activate_my_agency'))id=await cloudRPC('cp_my_actor');
  setActor(id);if(!id){setRows([]);return;}
  setRows(await cloudRPC('cp_list_parcels'));
 }
 const parcel=rows.find(p=>p.id===selected);
 function scanParcel(code,id){
  const found=id&&rows.find(p=>p.id===id);
  if(!found){setScanError('Ce QR ne correspond à aucun colis auquel vous avez accès.');setScanAttempt(k=>k+1);return;}
  select(found.id);setScanId(found.status==='stored'?id:null);setScan(false);
 }
 if(print&&parcel){
  const normalized={...parcel.data,ref:labelOf(parcel),id:parcel.id,date:parcel.created_at.slice(0,10),items:[],notes:'',events:parcel.events};
  return <Preview parcels={[normalized]} cityColors={cityColors} initialFormat={print} close={()=>setPrint(null)}/>;
 }
 return <section className="cp-connected body flow" aria-label="Suivi partagé">
  <div className="row cp-connected-top"><h1>Suivi partagé</h1><button className="btn secondary" onClick={close}>Retour</button></div>
  {!cloudConfigured&&<p role="status">Le suivi partagé n’est pas encore configuré. Aucun colis partagé ne sera enregistré sur cet appareil.</p>}
  {notice&&<p role="status">{notice}</p>}
  {cloudConfigured&&!session&&!busy&&<ConnectForm busy={busy} activate={(email,password)=>perform(async()=>{
   await register(email,password);setNotice('Vérifiez votre boîte mail et confirmez votre adresse, puis revenez sur cette page pour vous connecter.');
  })} submit={(email,password)=>perform(async()=>{
   setNotice('');setSession(await signIn(email,password));await refresh();
  },{clearRows:true})}/>}
  {busy&&<p role="status">Communication avec le serveur…</p>}
  {error&&<p role="alert">{error}</p>}
  {session&&<>
   <div className="row cp-connected-top">
    <span>{actor?names[actor.role]+' · '+actor.operator_id:'Aucun rôle actif attribué à ce compte.'}</span>
    <button className="btn secondary" disabled={busy} onClick={()=>perform(refresh,{clearRows:true})}>Actualiser</button>
    <button className="btn secondary" disabled={busy} onClick={()=>perform(async()=>{
     setRows([]);setActor(null);setScan(false);setOptions(null);setPrint(null);select(null);setScanId(null);setSession(null);await signOut();
    })}>Se déconnecter</button>
   </div>
   {actor&&(options?<Create options={options} busy={busy} cancel={()=>setOptions(null)} create={args=>perform(async()=>{
    await cloudRPC('cp_create_parcel',args);setOptions(null);select(null);
    await refresh();
   },{clearRows:true})}/>:parcel?<>
    <button className="btn secondary" disabled={busy} onClick={()=>{select(null);setScanId(null);setError('')}}>Tous les colis</button>
    <ParcelDetail {...{actor,parcel,busy,scannedId,print:setPrint}}
     startScan={()=>{setScanError('');setScan(true)}} advance={args=>perform(async()=>{
      await cloudRPC('cp_advance_parcel',args);setScanId(null);await refresh();
     },{clearRows:true})}/>
   </>:<>
    <div className="row cp-connected-top">
     {actor.role==='agency'&&<button className="btn primary" disabled={busy} onClick={()=>perform(async()=>setOptions(await cloudRPC('cp_dispatch_options')))}>Créer un colis</button>}
     <button className="btn secondary" disabled={busy} onClick={()=>{setScanError('');setScan(true)}}>Scanner un colis partagé</button>
    </div>
    {rows.length?<ul className="records">{rows.map(p=><li key={p.id}><button className="record" disabled={busy} onClick={()=>{select(p.id);setScanId(null);setError('')}}>
     <span>{[labelOf(p),p.data.recipient?.city].filter(Boolean).join(' · ')}</span>{statusLabel(p.status)}</button></li>)}</ul>:
     !busy&&!error&&<p>Aucun colis partagé accessible.</p>}
   </>)}
  </>}
  {scan&&<Dialog title="Scanner un colis partagé" close={()=>setScan(false)}><div className="body">
   {scanError&&<p role="alert">{scanError}</p>}
   <Scanner key={scanAttempt} onRead={scanParcel} connected/>
  </div></Dialog>}
 </section>;
}
