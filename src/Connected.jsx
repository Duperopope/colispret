import {useEffect,useState} from 'react';
import {cloudConfigured,cloudRPC,getCloudSession,register,signIn,signOut} from './cloud.js';
import {Dialog,statusLabel,statuses} from './common.jsx';
import {DeliveryProof,ProofReader,IdentityProofDemo} from './DeliveryProof.jsx';
import {Preview} from './Preview.jsx';
import {Scanner} from './Scanner.jsx';
import {stages} from './workflow.js';
import {roleForStage} from './operators.js';
import {handlingLabels} from './labels.js';
import {CitySettings} from './CitySettings.jsx';
import {ContactBook,SelectContact} from './ContactBook.jsx';
import {TeamAdmin,ClaimTeamInvite} from './TeamAdmin.jsx';
import {OfficeProfiles} from './OfficeProfiles.jsx';
import {AdminMfa} from './AdminMfa.jsx';
import './connected.css';

const names={agency:'Agence',carrier:'Transporteur',depot:'Point de dépôt'};
const panelTitles={contacts:'Carnet clients',cities:'Couleurs de tri',offices:'Coordonnées des bureaux',admin:'Administration', 'proof-demo':'Preuve de remise fictive'};
const roleHeadings={agency:'Suivi des expéditions',carrier:'Colis à transporter',depot:'Réception des colis'};
const actions={received:'Confirmer la réception',labelled:'Confirmer l’étiquetage',stored:'Confirmer le stockage',collected:'Confirmer l’enlèvement',transit:'Confirmer le départ vers le Maroc',depot:'Confirmer l’arrivée au dépôt',delivered:'Confirmer la remise'};
const scanActions={stored:'Scanner pour le stockage',collected:'Scanner pour l’enlèvement',depot:'Scanner pour la réception au dépôt'};
const scanStages={labelled:'stored',stored:'collected',transit:'depot'};
const places={stored:'Zone de stockage',depot:'Nom du point de dépôt'};
const dateFormat=new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short'});
const labelOf=p=>p.data.ref||p.id;
const showError=e=>e?.message||'Impossible de joindre le suivi partagé. Réessayez.';
const streetFields={name:'Nom',address:'Adresse',city:'Ville',postalCode:'Code postal',country:'Pays',phone:'Téléphone'};

function ConnectForm({submit,activate,busy}) {
 const [newAccount,setNewAccount]=useState(false);
 return <form className="flow cp-auth-form" onSubmit={e=>{e.preventDefault();const fields=new FormData(e.currentTarget);(newAccount?activate:submit)(fields.get('email'),fields.get('password'));}}>
  <p>{newAccount?'Créez un compte avec l’adresse autorisée par Tata Golden. Confirmez le courriel reçu avant de revenir vous connecter.':'Identifiez-vous avec le compte autorisé par votre responsable.'}</p>
  <label className="field">Courriel<input type="email" name="email" autoComplete="username" required/></label>
  <label className="field">Mot de passe<input type="password" name="password" autoComplete={newAccount?'new-password':'current-password'} minLength={newAccount?12:undefined} required/></label>
  <button className="btn primary" disabled={busy}>{newAccount?'Créer mon compte':'Se connecter'}</button>
  <button type="button" className="btn secondary" disabled={busy} onClick={()=>setNewAccount(x=>!x)}>{newAccount?'Retour à la connexion':'Première connexion'}</button>
 </form>;
}
function AddressFields({prefix,label,country}) {
 const [address,setAddress]=useState({country});
 return <fieldset className="flow cp-connected-address"><legend>{label}</legend><SelectContact kind={prefix} onSelect={value=>setAddress({country,...value})}/>
  {Object.entries(streetFields).map(([field,text])=><label key={field} className="field">{text}<input
    name={prefix+'.'+field} required={['name','address','city','country'].includes(field)}
    maxLength={{address:64,name:64,city:40,postalCode:16,country:40,phone:32}[field]}
    value={address[field]??''} onChange={e=>setAddress(previous=>({...previous,[field]:e.target.value}))} type={field==='phone'?'tel':'text'}/></label>)}
 </fieldset>;
}
function Create({options,create,busy,cancel,configure,recheck}) {
 const {depots=[],carriers=[]}=options||{};
 return <form className="flow" onSubmit={e=>{
  e.preventDefault();const fields=new FormData(e.currentTarget);
  const address=prefix=>Object.fromEntries(Object.keys(streetFields).map(k=>[k,String(fields.get(prefix+'.'+k)).trim()]).filter(([k,v])=>v||['name','address','city','country'].includes(k)));
  const ref=fields.get('ref').trim(), weight=fields.get('weight');
  create({p_data:{sender:address('sender'),recipient:address('recipient'),...(ref?{ref}:{}),...(weight?{weight:Number(weight)}:{}),handling:fields.getAll('handling')},p_depot_site_id:fields.get('depot'),p_carrier_user_id:fields.get('carrier')});
 }}>
  <h2>Nouveau colis</h2>
  {!depots.length||!carriers.length?<section className="cp-setup flow" aria-label="Préparer le premier envoi">
   <h3>Votre agence de départ est prête</h3>
   <p>Pour créer le colis, il vous faut un bureau où il arrivera et un transporteur actif au départ de votre agence.</p>
   <ul className="cp-setup-list">
    <li><div><strong>1. Bureau d’arrivée</strong><small>{depots.length?'Prêt à recevoir des colis.':'Choisissez où les colis seront réceptionnés.'}</small></div>
     {!depots.length&&configure&&<button type="button" className="btn primary" onClick={()=>configure('sites')}>Ajouter un bureau d’arrivée</button>}</li>
    <li><div><strong>2. Transporteur</strong><small>{carriers.length?'Un transporteur est disponible.':'Invitez un transporteur. Il doit activer son compte avant que vous puissiez le sélectionner.'}</small></div>
     {!carriers.length&&configure&&<button type="button" className="btn primary" onClick={()=>configure('carrier')}>Inviter un transporteur</button>}</li>
   </ul>
   {configure?<button type="button" className="btn secondary" onClick={recheck} disabled={busy}>Vérifier la disponibilité</button>:<p>Votre responsable peut configurer ces accès dans Administration.</p>}
  </section>:<>
   <div className="cp-connected-grid"><AddressFields prefix="sender" label="Client expéditeur" country="France"/><AddressFields prefix="recipient" label="Client destinataire" country="Maroc"/></div>
   <div className="cp-connected-grid">
    <label className="field">Référence<input name="ref" maxLength={64}/></label>
    <label className="field">Poids (kg)<input name="weight" type="number" step=".001" min=".001" max="100000"/></label>
    <label className="field">Bureau d’arrivée<select required name="depot"><option value="">Choisir…</option>{depots.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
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
 if(scanActions[next]&&scannedId!==parcel.id)return <div className="flow">
  <p>Scannez le QR de ce colis pour confirmer le passage.</p><button className="btn primary" onClick={startScan} disabled={busy}>{scanActions[next]}</button></div>;
 return <fieldset className="flow" disabled={busy}>
  <legend>Prochaine étape</legend>
  {places[next]&&<label className="field">{places[next]}<input maxLength={80} value={location} onChange={e=>locate(e.target.value)}/></label>}
  {next==='received'&&<>
   <p className="hint">Les conditions générales du bon sont en projet. Ne pas utiliser pour des envois réels.</p>
   <label className="check"><input type="checkbox" checked={receiptGiven} onChange={e=>confirm(e.target.checked)}/>J’ai vérifié le contenu et remis le bon à l’expéditeur.</label>
  </>}
  {scanActions[next]&&<p role="status">QR reconnu. Vérifiez le colis avant de continuer.</p>}
  {next==='delivered'&&<DeliveryProof shipmentId={parcel.id} onChange={prove}/>}
  <button className="btn primary" type="button"
    disabled={(places[next]&&!location.trim())||(next==='received'&&!receiptGiven)||(next==='delivered'&&!proof)}
    onClick={()=>advance({p_id:parcel.id,p_expected_status:parcel.status,
      p_location:places[next]?location.trim():null,p_receipt_given:receiptGiven,
      p_scanned_id:scanActions[next]?scannedId:null,p_proof:next==='delivered'?proof:null})}>{actions[next]}</button>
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
   {statuses[e.status]} · {e.actorId} · <time dateTime={e.at}>{dateFormat.format(new Date(e.at))}</time>{e.scannedId&&' · QR lu'}
   {e.location&&' · '+e.location}</li>)}</ol></details>}
  {actor.role==='depot'&&proof&&<ProofReader key={proof.archiveSha256} proof={proof}/>}
 </section>;
}
export function Connected({close}) {
 const [session,setSession]=useState(null), [actor,setActor]=useState(null), [rows,setRows]=useState([]);
 const [notice,setNotice]=useState('');
 const [admin,setAdmin]=useState(null), [colors,setColors]=useState({}), [panel,setPanel]=useState(null);
 const [cursor,setCursor]=useState(null), [extraParcel,setExtraParcel]=useState(null);
 const elevated=session?.aal==='aal2';
 const awaitingCode=Boolean(session?.mfaFactors?.length&&!elevated);
 const [error,setError]=useState(''),[busy,setBusy]=useState(cloudConfigured),[selected,select]=useState(null);
 const [scan,setScan]=useState(false),[scanError,setScanError]=useState(''),[scanAttempt,setScanAttempt]=useState(0),[scanProof,setScanProof]=useState(null);
 const [options,setOptions]=useState(null),[print,setPrint]=useState(null);
 const [adminStart,setAdminStart]=useState(null);
 async function startParcel(){
  setOptions(await cloudRPC('cp_dispatch_options'));setPanel(null);setAdminStart(null);
 }
 useEffect(()=>{
  if(!cloudConfigured)return;
  let live=true;
  (async()=>{try{
   const stored=getCloudSession();if(!live||!stored)return;setSession(stored);
   if(!stored.mfaFactors?.length)await refresh(()=>live);
  }catch(e){if(live){if(e?.status===401)setSession(null);setError(showError(e));}}
  finally{if(live)setBusy(false);}})();
  return ()=>{live=false;void signOut();};
 },[]);
 useEffect(()=>{
  if(!session)return;
  let timer;
  const reset=()=>{clearTimeout(timer);timer=setTimeout(()=>{
   setSession(null);setActor(null);setAdmin(null);setRows([]);setExtraParcel(null);setColors({});setPanel(null);setOptions(null);setPrint(null);setScan(false);select(null);setScanProof(null);
   setNotice('Session fermée après 15 minutes sans activité.');void signOut();
  },15*60*1000);};
  reset();window.addEventListener('keydown',reset);window.addEventListener('pointerdown',reset);
  return ()=>{clearTimeout(timer);window.removeEventListener('keydown',reset);window.removeEventListener('pointerdown',reset);};
 },[session]);
 useEffect(()=>{
  if(!scanProof)return;
  const timer=setTimeout(()=>setScanProof(null),Math.max(0,scanProof.expires-Date.now()));
  return ()=>clearTimeout(timer);
 },[scanProof]);
 async function perform(task,{clearRows=false}={}) {
  setBusy(true);setError('');
  try{await task();}catch(e){
   if(e?.status===401){setSession(null);setActor(null);setRows([]);setExtraParcel(null);setCursor(null);setOptions(null);setScan(false);select(null);setScanProof(null);setAdmin(null);setColors({});setPanel(null);}
   else if(clearRows)setRows([]);setError(showError(e));
  }
  finally{setBusy(false);}
 }
 async function refresh(active=()=>true){
  setScanProof(null);
  let [id,privileged]=await Promise.all([cloudRPC('cp_my_actor'),cloudRPC('cp_my_admin')]);
  if(!id&&await cloudRPC('cp_activate_my_agency'))id=await cloudRPC('cp_my_actor');
  if(!privileged&&await cloudRPC('cp_activate_my_admin'))privileged=await cloudRPC('cp_my_admin');
  if(!active())return;
  setActor(id);setAdmin(privileged);
  const [page,palette,detail]=await Promise.all([id?cloudRPC('cp_page_parcels'):{parcels:[],next_cursor:null},(id||privileged)?cloudRPC('cp_city_colors'):{},id&&selected?cloudRPC('cp_get_parcel',{p_id:selected}):null]);
  if(active()){setRows(page.parcels);setCursor(page.next_cursor);setExtraParcel(detail);setColors(palette||{});}
 }
 function openPanel(name){setAdminStart(null);setPanel(name);setOptions(null);select(null);setScanProof(null);setError('');}
 function openSetup(view){openPanel('admin');setAdminStart(view);}
 async function loadMore(){
  if(!cursor)return;
  const page=await cloudRPC('cp_page_parcels',{p_before_created_at:cursor.created_at,p_before_id:cursor.id});
  setRows(current=>[...current,...page.parcels.filter(item=>!current.some(old=>old.id===item.id))]);setCursor(page.next_cursor);
 }
 const parcel=(extraParcel?.id===selected?extraParcel:null)||rows.find(p=>p.id===selected);
 function beginScan(requiredId=null){setScanProof(null);setScanError('');setScanAttempt(k=>k+1);setScan({requiredId});}
 async function scanParcel(code,id){
  if(!id)return;
  if(scan?.requiredId&&scan.requiredId!==id){setScanError('Le QR ne correspond pas au colis sélectionné.');setScanAttempt(k=>k+1);return;}
  try{
   const found=await cloudRPC('cp_get_parcel',{p_id:id});
   if(!found){setScanError('Ce QR ne correspond à aucun colis auquel vous avez accès.');setScanAttempt(k=>k+1);return;}
   const next=scanStages[found.status];
   setExtraParcel(found);select(found.id);setScanProof(next&&roleForStage(next)===actor.role?{id,status:found.status,expires:Date.now()+120000}:null);setScan(false);
  }catch(e){if(e.status===401){setSession(null);setActor(null);setAdmin(null);setRows([]);setExtraParcel(null);setScan(false);}setScanError(showError(e));setError(showError(e));setScanAttempt(k=>k+1);}
 }
 if(awaitingCode)return <section className="cp-connected body flow" aria-label="Connexion à l’espace équipe">
  <header className="cp-team-head"><div><p className="cp-team-kicker">TATA GOLDEN · TRANSPORT FRANCE–MAROC</p><h1>Vérifier la connexion</h1></div></header>
  <AdminMfa loginFactors={session.mfaFactors} onVerified={()=>perform(async()=>{
   await refresh();setSession(getCloudSession());
  },{clearRows:true})}/>
  {error&&<p role="alert">{error}</p>}
  {busy&&<p role="status">Ouverture de l’espace équipe…</p>}
  {error&&!busy&&getCloudSession()?.aal==='aal2'&&<button type="button" className="btn primary" onClick={()=>perform(async()=>{
   await refresh();setSession(getCloudSession());
  },{clearRows:true})}>Réessayer d’ouvrir l’espace équipe</button>}
  <button type="button" className="btn secondary" disabled={busy} onClick={()=>perform(async()=>{
   setSession(null);setActor(null);setAdmin(null);setRows([]);setColors({});setNotice('');await signOut();
  })}>Annuler la connexion</button>
 </section>;
 if(print&&parcel){
  const normalized={...parcel.data,ref:parcel.data.ref||'',trackingNumber:parcel.tracking_number,status:parcel.status,id:parcel.id,date:parcel.created_at.slice(0,10),items:[],notes:'',events:parcel.events};
  return <Preview connected parcels={[normalized]} cityColors={colors} initialFormat={print} close={()=>setPrint(null)}/>;
 }
 const heading=panelTitles[panel]||(session?(roleHeadings[actor?.role]||(admin?'Espace d’administration':'Mon accès')):'Connexion à l’espace équipe');
 const tab=(label,value)=> <button key={label} type="button" className="cp-team-nav-btn" aria-pressed={panel===value} onClick={()=>openPanel(value)}>{label}</button>;
 return <section className="cp-connected body flow" aria-label="Suivi partagé">
  <header className="cp-team-head">
   <div><p className="cp-team-kicker">TATA GOLDEN · TRANSPORT FRANCE–MAROC</p><h1>{heading}</h1>
   {session&&<div className="cp-team-identity" aria-label="Compte connecté">
    {admin&&<span className="cp-admin-badge">{admin.role==='dev_admin'?'Super-administrateur':'Administrateur TATA GOLDEN'}</span>}
    {actor&&<span>{names[actor.role]} · {actor.operator_id}</span>}
    {admin&&<span className="cp-team-secure">{elevated?'Double authentification active':'Administration à sécuriser'}</span>}
    {!actor&&!admin&&<span>Aucun rôle actif attribué à ce compte.</span>}
   </div>}</div>
   {session&&<div className="cp-team-account">
    <button className="btn secondary" disabled={busy} onClick={()=>perform(refresh,{clearRows:true})}>Actualiser</button>
    <button className="btn secondary" disabled={busy} onClick={()=>perform(async()=>{
     setRows([]);setExtraParcel(null);setCursor(null);setActor(null);setAdmin(null);setColors({});setPanel(null);setScan(false);setOptions(null);setPrint(null);select(null);setScanProof(null);setSession(null);await signOut();
    })}>Se déconnecter</button>
   </div>}
  </header>
  {!cloudConfigured&&<p role="status">Le suivi partagé n’est pas encore configuré. Aucun colis partagé ne sera enregistré sur cet appareil.</p>}
  {notice&&<p role="status">{notice}</p>}
  {cloudConfigured&&!session&&!busy&&<ConnectForm busy={busy} activate={(email,password)=>perform(async()=>{
   await register(email,password);setNotice('Confirmez votre adresse depuis le mail, puis revenez sur cette page pour vous connecter, même si le lien ouvre un autre onglet.');
  })} submit={(email,password)=>perform(async()=>{
   setNotice('');const next=await signIn(email,password);setSession(next);if(!next.mfaFactors?.length)await refresh();
  },{clearRows:true})}/>}
  {busy&&<p role="status">Communication avec le serveur…</p>}
  {error&&<p role="alert">{error}</p>}
  {session&&<>
   {(actor||admin)&&<div className="cp-team-navs">
    {actor&&<div role="group" aria-label="Exploitation"><span>Exploitation</span>
      {tab('Suivi',null)}
      {actor.role==='agency'&&tab('Carnet clients','contacts')}
      {actor.role==='depot'&&tab('Essai de remise','proof-demo')}
    </div>}
    <div role="group" aria-label="Paramètres"><span>Paramètres</span>
      {(admin||actor?.role==='agency')&&tab('Réglages des villes','cities')}
      {tab('Coordonnées des bureaux','offices')}
      {admin&&tab('Administration','admin')}
    </div>
   </div>}
   {admin&&!elevated&&!panel&&!options&&!parcel&&!busy&&<div className="cp-team-callout">
    <div><h2>Sécuriser ton accès administrateur</h2><p>Ton compte est reconnu. Configure la double authentification pour gérer les bureaux, les opérateurs et les invitations.</p></div>
    <button type="button" className="btn primary" onClick={()=>openPanel('admin')}>Sécuriser mon accès</button>
   </div>}
   {!admin&&!busy&&!panel&&<details><summary>J’ai un code d’invitation</summary><ClaimTeamInvite onClaim={()=>perform(refresh,{clearRows:true})}/></details>}
   {panel==='admin'&&admin&&(elevated?<TeamAdmin admin={admin} originSiteId={actor?.site_id} initialView={adminStart} onClose={()=>adminStart?perform(startParcel):openPanel(null)}/>:<AdminMfa onVerified={()=>setSession(getCloudSession())}/>)}
   {panel==='offices'&&(admin||actor)&&(admin&&!elevated?<AdminMfa onVerified={()=>setSession(getCloudSession())}/>:<OfficeProfiles admin={Boolean(admin&&elevated)} onClose={()=>openPanel(null)}/>)}
   {panel==='contacts'&&actor?.role==='agency'&&<ContactBook onClose={()=>openPanel(null)}/>}
   {panel==='proof-demo'&&actor?.role==='depot'&&<IdentityProofDemo/>}
   {panel==='cities'&&(admin||actor?.role==='agency')&&<CitySettings colors={colors}
     destinations={rows.map(p=>p.data.recipient?.city).filter(Boolean)}
     onSave={async({city,color,expectedColor})=>{
      try{setColors(await cloudRPC('cp_set_city_color',{p_city:city,p_color:color,p_expected_color:expectedColor}));}
      catch(e){if(e.code==='40001')setColors(await cloudRPC('cp_city_colors'));throw e;}
     }}/>}
   {!panel&&actor&&(options?<Create options={options} busy={busy} configure={admin?openSetup:undefined} recheck={()=>perform(startParcel)} cancel={()=>setOptions(null)} create={args=>perform(async()=>{
    await cloudRPC('cp_create_parcel',args);setOptions(null);select(null);
    await refresh();
   },{clearRows:true})}/>:parcel?<>
    <button className="btn secondary" disabled={busy} onClick={()=>{select(null);setScanProof(null);setError('')}}>Tous les colis</button>
    <ParcelDetail {...{actor,parcel,busy,scannedId:scanProof?.status===parcel.status?scanProof.id:null,print:setPrint}}
     startScan={()=>beginScan(parcel.id)} advance={args=>perform(async()=>{
      if(args.p_scanned_id&&(!scanProof||scanProof.id!==args.p_id||scanProof.status!==args.p_expected_status||scanProof.expires<=Date.now())){
       setScanProof(null);throw Error('Le scan a expiré. Scannez de nouveau ce colis.');
      }
      setScanProof(null);await cloudRPC('cp_advance_parcel',args);await refresh();
     },{clearRows:true})}/>
   </>:<>
    <div className="cp-team-action-header">
     <div><h2>{actor.role==='agency'?'Colis du bureau':'Colis affectés'}</h2><p>{actor.role==='agency'?'Créez un envoi, éditez son étiquette et enregistrez son passage en réserve.':actor.role==='carrier'?'Scannez à l’enlèvement, puis signalez le départ vers le Maroc.':'Scannez à l’arrivée au bureau, puis enregistrez la remise.'}</p></div>
     <div className="row cp-connected-top">
     {actor.role==='agency'&&<button className="btn primary" disabled={busy} onClick={()=>perform(startParcel)}>Créer un colis</button>}
     <button className="btn secondary" disabled={busy} onClick={()=>beginScan()}>Scanner un colis partagé</button>
     </div>
    </div>
    {rows.length?<ul className="records">{rows.map(p=><li key={p.id}><button className="record" disabled={busy} onClick={()=>{setExtraParcel(null);select(p.id);setScanProof(null);setError('')}}>
     <span>{[labelOf(p),p.data.recipient?.city].filter(Boolean).join(' · ')}</span>{statusLabel(p.status)}</button></li>)}</ul>:
     !busy&&!error&&<div className="cp-team-empty"><strong>{actor.role==='agency'?'Aucun envoi dans ce bureau':'Aucun colis affecté'}</strong><p>{actor.role==='agency'?'Les envois apparaîtront ici au fur et à mesure.':'Actualisez la liste après un passage à l’étape précédente.'}</p></div>}
    {cursor&&<button className="btn secondary" disabled={busy} onClick={()=>perform(loadMore)}>Charger les colis suivants</button>}
   </>)}
  </>}
  {scan&&<Dialog title="Scanner un colis partagé" close={()=>setScan(false)}><div className="body">
   {scanError&&<p role="alert">{scanError}</p>}
   <Scanner key={scanAttempt} onRead={scanParcel} connected/>
  </div></Dialog>}
 </section>;
}
