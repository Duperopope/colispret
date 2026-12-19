import {RECEIPT_VERSION} from './receipt.js';
import {DeclarationRegister,ParcelDeclaration} from './Declarations.jsx';
import {ArrowLeft,ArrowRightLeft,ChevronRight,FileText,Link2,PackagePlus,Plus,QrCode,ShieldCheck,Truck} from 'lucide-react';
import {useTeamText} from './TeamLanguage';
import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {cloudConfigured,cloudRPC,getCloudSession,restoreCloudSession,register,signIn,signOut} from './cloud.js';
import {markActivity,idleRemaining,readTabView,saveTabView,syncAppHistory} from './tab-session.js';
import {forgetLoginEmail,readLoginEmail,saveLoginEmail} from './login-email.js';
import {Dialog,statuses} from './common.jsx';
import {DeliveryProof,ProofReader,IdentityProofDemo} from './DeliveryProof.jsx';
import {Preview} from './Preview.jsx';
import {TariffAdmin} from './TariffAdmin.jsx';
import {TariffEstimate} from './TariffEstimate.jsx';
import {ParcelDestination} from './ParcelDestination.jsx';
import {ParcelStatusBadge} from './ParcelStatusCorrection.jsx';
import {ArchivedParcels,ParcelRemoval} from './ParcelRemoval.jsx';
import {ParcelStatusSummary} from './ParcelManagementStatus.jsx';
import {ParcelJourney, ParcelInspection, WaitingForDeparture} from './ParcelJourney.jsx';
import {ParcelContactButtons,ParcelCorrectionDialog,ParcelDispatchButton} from './ParcelCorrections.jsx';
import {AdminParcelOperations} from './AdminParcelOperations.jsx';
import {HeldParcels} from './HeldParcels.jsx';
import {BatchParcelRow,ParcelListTools,StorageSpot,batchLimit,visibleParcels} from './ParcelListTools.jsx';
import {Scanner} from './Scanner.jsx';
import {stages} from './workflow.js';
import {roleForStage} from './operators.js';
import {handlingLabels} from './labels.js';
import {CitySettings} from './CitySettings.jsx';
import {ContactBook,SelectContact} from './ContactBook.jsx';
import {TeamAdmin,ClaimTeamInvite} from './TeamAdmin.jsx';
import {OfficeProfiles} from './OfficeProfiles.jsx';
import {AdminMfa} from './AdminMfa.jsx';
import {TeamNavigation} from './TeamNavigation.jsx';
import {TeamTutorial,TeamTutorialDialog} from './TeamTutorial';
import {TransportProfiles} from './TransportProfiles.jsx';
import {ParcelScanAccount} from './ParcelScanAccount.jsx';
import {ClientNameFields} from './ClientNameFields.jsx';
import {usePublicLanguage} from './PublicLanguage.jsx';
import './connected.css';
import './ParcelDetail.css';
import {ParcelStorageEdit} from './ParcelStorageEdit.jsx';
import {OfficeTransferDesk} from './OfficeTransferDesk.jsx';
import {ParcelDocuments} from './ParcelDocuments.jsx';

const panelTitles={'office-transfers':'Transferts entre bureaux',declarations:'Registre des objets à signaler',contacts:'Carnet clients',cities:'Couleurs de tri',offices:'Coordonnées des bureaux',admin:'Comptes d’accès',tariffs:'Tarifs de transport',transport:'Transport et véhicules', 'proof-demo':'Preuve de remise fictive'};
const roleHeadings={agency:'Suivi des expéditions',carrier:'Colis à transporter',depot:'Réception des colis'};
const actions={received:'Confirmer le dépôt du colis',labelled:'Confirmer l’étiquetage',stored:'Confirmer le stockage',collected:'Confirmer l’enlèvement',transit:'Confirmer le départ vers la destination',depot:'Confirmer l’arrivée au dépôt',delivered:'Confirmer la remise'};
const verifiedActionHeading={received:'Dépôt au bureau',labelled:'Étiquetage du colis',stored:'Rangement en réserve',
 collected:'Enlèvement par le conducteur',transit:'Départ vers le bureau d’arrivée',depot:'Réception au bureau d’arrivée',delivered:'Retrait par le destinataire'};
const verifiedActionHint={transit:'Le conducteur confirme le départ.',depot:'Le bureau d’arrivée scanne le colis.',delivered:'Le bureau contrôle l’identité avant le retrait.'};
const scanActions={stored:'Scanner pour le stockage',collected:'Scanner pour l’enlèvement',depot:'Scanner pour la réception au dépôt',delivered:'Scanner pour le retrait'};
const scanStages={labelled:'stored',stored:'collected',transit:'depot',depot:'delivered'};
const places={stored:'Zone de stockage',depot:'Nom du point de dépôt'};
const dateFormat=new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'short'});
const labelOf=p=>p.data.ref||p.tracking_number||'Colis';
const printParcel=p=>({...p.data,ref:p.data.ref||'',trackingNumber:p.tracking_number,status:p.status,id:p.id,date:p.created_at.slice(0,10),items:[],notes:'',events:p.events,depositReceiptId:p.deposit_receipt_id||null,receiptPosition:p.receipt_position||null});
const batchScope=(p,actor)=>actor?.role==='agency'&&actor.site_id&&p?.source_site_id===actor.site_id;
function sameBatchOperator(expected,current){
 return Boolean(expected&&current&&expected.role==='agency'&&current.role==='agency'&&
  current.site_id===expected.site_id&&current.user_id===expected.user_id);
}
const transportName=p=>[p?.company,[p?.first_name,p?.last_name].filter(Boolean).join(' ')].filter(Boolean).join(' · ')||'Transporteur';
const snapshotVehicle=t=>({identifier:t?.vehicle_identifier||'',label:t?.vehicle_label||''});
const fleetVehicle=v=>({identifier:v.identifier,label:v.label||''});
const sameVehicleInfo=(a,b)=>a.identifier===b.identifier&&a.label===b.label;
const vehicleStage=status=>['draft','received','labelled','stored'].includes(status);
const vehicleConflict='Ce colis a changé entre-temps. Vérifiez le véhicule actuel avant de réessayer.';
const vehicleUnknown='Enregistrement non confirmé. Revérifiez le véhicule du colis avant de réessayer.';
const showError=e=>e?.message||'Impossible de joindre le suivi partagé. Réessayez.';
const streetFields={name:'Nom',address:'Adresse',city:'Ville',postalCode:'Code postal',country:'Pays',phone:'Téléphone'};

// History is a navigation hint only. The current server roles and the
// parcel visibility RPC, not browser state, decide which screen can reopen.
const parcelId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const scannerAccess=(actor,admin)=>actor?.role==='carrier'&&!admin;
function allowedPanel(view,actor,admin){
 if(scannerAccess(actor,admin))return view==='office-transfers';
 switch(view){
  case 'declarations':return Boolean(admin)||actor?.role==='agency';
  case 'contacts':return actor?.role==='agency';
  case 'office-transfers':return actor?.role==='agency'||actor?.role==='carrier';
  case 'my-access':return Boolean(actor&&!admin);
  case 'cities':case 'transport':return Boolean(admin)||actor?.role==='agency';
  case 'admin':case 'tariffs':return Boolean(admin);
  case 'offices':return Boolean(admin||actor);
  case 'proof-demo':return actor?.role==='depot';
  default:return false;
 }
}

function ConnectForm({submit,activate,busy}) {
 const [newAccount,setNewAccount]=useState(false);
 const [remembered,setRemembered]=useState(readLoginEmail);
 const [remember,setRemember]=useState(Boolean(remembered));
 const {language,dir,t}=usePublicLanguage();
 const tx=useTeamText(),emailInput=useRef(null);
 return <form className="flow cp-auth-form" lang={language==='ary'?'ary-MA':'fr'} dir={dir} onSubmit={e=>{
  e.preventDefault();const fields=new FormData(e.currentTarget);
  if(newAccount)activate(fields.get('email'),fields.get('password'));
  else submit(fields.get('email'),fields.get('password'),remember);
 }}>
  <p>{newAccount?t.authNewHelp:t.authHelp}</p>
  <label className="field">{t.email}<input ref={emailInput} dir="ltr" type="email" name="email" autoComplete="username" maxLength={254} defaultValue={remembered} required/></label>
  <label className="field">{t.password}<input dir="auto" type="password" name="password" autoComplete={newAccount?'new-password':'current-password'} minLength={newAccount?12:undefined} required/></label>
  <button className="btn primary" disabled={busy}>{newAccount?t.createAccount:t.signIn}</button>
  {!newAccount&&<div className="cp-login-preference">
   <label className="check"><input type="checkbox" checked={remember} onChange={event=>{
    const checked=event.target.checked;setRemember(checked);
    if(!checked){forgetLoginEmail();setRemembered('');}
   }}/>{tx("Mémoriser mon adresse sur cet appareil")}</label>
   <small>{tx("Appareil personnel uniquement. L’adresse est mémorisée 30 jours, pas le mot de passe ni la connexion.")}</small>
   {remembered&&<button type="button" className="btn text" onClick={()=>{
    forgetLoginEmail();setRemembered('');setRemember(false);
    if(emailInput.current){emailInput.current.value='';emailInput.current.focus();}
   }}>{tx("Oublier cette adresse")}</button>}
  </div>}
  <button type="button" className="btn secondary" disabled={busy} onClick={()=>setNewAccount(x=>!x)}>{newAccount?t.backSignIn:t.firstSignIn}</button>
 </form>;
}
function AddressFields({prefix,label,country,onDirty}) {
 const tx=useTeamText();
 const [address,setAddress]=useState({});
 return <fieldset className="flow cp-connected-address"><legend>{tx(label)}</legend><SelectContact kind={prefix} onSelect={value=>{setAddress(value);onDirty?.();}}/>
  <ClientNameFields prefix={prefix} value={address} onChange={setAddress}/>
  {Object.entries(streetFields).filter(([field])=>field!=='name').map(([field,text])=><label key={field} className="field">{tx(text)}<input
    name={prefix+'.'+field} required={['name','address','city','country'].includes(field)}
    maxLength={{address:64,name:64,city:40,postalCode:16,country:40,phone:32}[field]}
    value={address[field]??(field==='country'?country:'')} onChange={e=>setAddress(previous=>({...previous,[field]:e.target.value}))} type={field==='phone'?'tel':'text'}/></label>)}
 </fieldset>;
}
function Create({options,create,busy,cancel,configure,recheck,onDirty}) {
 const tx=useTeamText();
 const {depots=[],profiles=[],carriers=[]}=options||{};
 const [profileId,chooseProfile]=useState(''),[vehicleId,chooseVehicle]=useState('');
 const [count,setCount]=useState(1),[lockedRequest,setLockedRequest]=useState(null);
 const request=useRef(null),form=useRef(null);
 const [estimateVersion,invalidateEstimate]=useState(0);
 const markDirty=()=>{invalidateEstimate(v=>v+1);onDirty();};
 const [direction,setDirection]=useState('fr-ma');
 const profile=profiles.find(p=>p.id===profileId);
 const canCreate=depots.length>0&&profiles.length>0;
 return <form ref={form} className="flow cp-parcel-create" onChange={markDirty} onSubmit={e=>{
  e.preventDefault();if(lockedRequest){create(lockedRequest,true);return;}
  if(!canCreate||!profile)return;
  const fields=new FormData(e.currentTarget);
  const address=prefix=>Object.fromEntries([...Object.keys(streetFields),'firstName','lastName'].map(k=>[k,String(fields.get(prefix+'.'+k)??'').trim()]).filter(([k,v])=>v||['name','address','city','country'].includes(k)));
  const contacts={sender:address('sender'),recipient:address('recipient')};
  const items=Array.from({length:count},(_,i)=>{
   const key=i?'-'+i:'',ref=String(fields.get('ref'+key)||'').trim(),weight=fields.get('weight'+key);
   return {...(ref?{ref}:{}),...(weight?{weight:Number(weight)}:{}),handling:fields.getAll('handling'+key)};
  });
  const shared={p_depot_site_id:fields.get('depot'),p_profile_id:profileId,p_vehicle_id:vehicleId||null};
  if(count===1&&!lockedRequest){create({...shared,p_data:{...contacts,...items[0]}});return;}
  request.current={...shared,p_contacts:contacts,p_items:items,p_request_id:crypto.randomUUID()};
  create(request.current,true,()=>setLockedRequest(request.current));
 }}>
  <header className="cp-create-intro">
   <h2>{tx("Nouveau colis")}</h2>
   {canCreate&&<label className="field cp-create-count">{tx("Nombre de colis sur ce bon")}<select name="parcelCount" value={count} disabled={busy||!!lockedRequest} onChange={event=>setCount(Number(event.target.value))}>
    {[1,2,3,4,5,6].map(n=><option key={n} value={n}>{n}</option>)}
   </select></label>}
  </header>
  {!canCreate?<section className="cp-setup flow" aria-label={tx("Préparer le premier envoi")}>
   <h3>{tx("Préparer le trajet")}</h3>
   <p>{tx("Pour enregistrer un colis, choisissez un bureau d’arrivée et une fiche transporteur. Le compte du conducteur n’est pas nécessaire à ce stade.")}</p>
   <ul className="cp-setup-list">
    <li><div><strong>{tx("Bureau d’arrivée")}</strong><small>{depots.length?tx("Prêt à recevoir des colis."):tx("Choisissez où les colis seront réceptionnés.")}</small></div>
     {!depots.length&&configure&&<button type="button" className="btn primary" onClick={()=>configure('sites')}>{tx("Ajouter un bureau d’arrivée")}</button>}</li>
    <li><div><strong>{tx("Fiche transporteur")}</strong><small>{profiles.length?tx("Une fiche transporteur est disponible."):tx("Enregistrez le nom, les coordonnées et éventuellement le véhicule. Cela ne crée aucun compte.")}</small></div>
     {!profiles.length&&configure&&<button type="button" className="btn primary" onClick={()=>configure('transport')}>{tx("Ajouter une fiche transporteur")}</button>}</li>
   </ul>
   {configure?<button type="button" className="btn secondary" onClick={recheck} disabled={busy}>{tx("Actualiser la liste")}</button>:<p>{tx("Votre responsable peut configurer ces informations dans l’espace équipe.")}</p>}
  </section>:<fieldset disabled={busy||!!lockedRequest} style={{display:'contents'}}>
   <section className="cp-create-section flow" aria-labelledby="create-route"><h3 id="create-route"><span>1</span>{' '+tx("Trajet")}</h3>
    <div className="cp-connected-grid">
     <label className="field">{tx("Sens du trajet")}<select aria-describedby="cp-route-direction-hint" value={direction} onChange={event=>setDirection(event.target.value)}><option value="fr-ma">{tx("🇫🇷 France → 🇲🇦 Maroc")}</option><option value="ma-fr">{tx("🇲🇦 Maroc → 🇫🇷 France")}</option></select></label>
     <label className="field">{tx("Bureau d’arrivée")}<select required name="depot"><option value="">{tx("Choisir un bureau…")}</option>{depots.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
     <label className="field">{tx("Fiche transporteur")}<select required name="profile" value={profileId} onChange={e=>{chooseProfile(e.target.value);chooseVehicle('');}}><option value="">{tx("Choisir une fiche…")}</option>{profiles.map(p=><option key={p.id} value={p.id}>{transportName(p)}</option>)}</select></label>
     {profile&&<label className="field">{tx("Véhicule (peut être choisi plus tard)")}<select name="vehicle" value={vehicleId} onChange={e=>chooseVehicle(e.target.value)}>
      <option value="">{tx("Pas encore choisi")}</option>{(profile.vehicles??[]).map(v=><option key={v.id} value={v.id}>{v.identifier}{v.label?' · '+v.label:''}</option>)}
     </select></label>}
    </div>
    <p className="hint" id="cp-route-direction-hint">{tx("Le sens choisi préremplit les pays non renseignés. Vérifiez le bureau d’arrivée.")}</p>
    {profile&&!carriers.some(c=>c.user_id===profile.carrier_user_id)&&<p className="cp-route-hint">{tx("Le colis peut être créé et préparé. Un compte conducteur devra être associé avant l’enlèvement.")}</p>}
    {profile&&!vehicleId&&<p className="hint">{tx("Vous pouvez enregistrer le colis maintenant. Il faudra indiquer le véhicule avant l’enlèvement.")}</p>}
   </section>
   <section className="cp-create-section flow" aria-labelledby="create-clients"><h3 id="create-clients"><span>2</span>{' '+tx("Clients")}</h3>
    <div className="cp-connected-grid"><AddressFields prefix="sender" label={tx("Expéditeur")} country={direction==='ma-fr'?'Maroc':'France'} onDirty={markDirty}/><AddressFields prefix="recipient" label={tx("Destinataire")} country={direction==='ma-fr'?'France':'Maroc'} onDirty={markDirty}/></div>
   </section>
   <section className="cp-create-section flow" aria-labelledby="create-parcel"><h3 id="create-parcel"><span>3</span>{' '+tx("Colis")}</h3>
    {count>1&&<p className="hint">{tx("Un seul bon de dépôt. Chaque colis garde son étiquette, son suivi et ses scans.")}</p>}
    {Array.from({length:count},(_,i)=>{
     const key=i?'-'+i:'';
     return <div key={i} className="cp-setup flow">
      {count>1&&<h4>{tx('Colis')} {i+1}/{count}</h4>}
      <div className="cp-connected-grid">
       <label className="field">{tx("Référence")}<input name={'ref'+key} maxLength={64}/></label>
       <label className="field">{tx("Poids (kg)")}<input name={'weight'+key} type="number" step=".001" min=".001" max="100000"/></label>
      </div>
      <fieldset><legend>{tx("Mentions de manutention")}</legend>
       {Object.entries(handlingLabels).map(([code,text])=><label className="check" key={code}><input type="checkbox" name={'handling'+key} value={code}/>{tx(text)}</label>)}
      </fieldset>
     </div>;
    })}
   </section>
  </fieldset>}
  {canCreate&&!lockedRequest&&<TariffEstimate key={estimateVersion} form={form} count={count} busy={busy}/>}
  {lockedRequest&&<p role="status">{tx("Enregistrement non confirmé. Réessayez le même bon pour éviter les doublons.")}</p>}
  <div className="cp-create-actions">
   <button className="btn secondary" type="button" onClick={cancel} disabled={busy}>{tx("Annuler")}</button>
   {canCreate&&<button className="btn primary" disabled={busy}>{tx(lockedRequest?"Réessayer le même bon":count>1?"Créer le bon et les colis":"Enregistrer le colis")}</button>}
  </div>
 </form>;
}
function Stage({parcel,next,busy,advance,scannedId,startScan}) {
 const tx=useTeamText();
 const [location,locate]=useState(''),[receiptGiven,confirm]=useState(false),[proof,prove]=useState(null);
 const [catalogue,setCatalogue]=useState(null),[catalogueRetry,retryCatalogue]=useState(0);
 const storage=next==='stored',canChooseStorage=storage&&scannedId===parcel.id;
 useEffect(()=>{
  if(!canChooseStorage)return;
  let live=true;
  setCatalogue(null);locate('');
  cloudRPC('cp_my_office_reserves').then(result=>{
   if(typeof result?.configured!=='boolean'||!Array.isArray(result.reserves)||
    !result.reserves.every(r=>typeof r?.id==='string'&&typeof r.name==='string'))throw Error();
   if(live)setCatalogue(result);
  }).catch(()=>{if(live)setCatalogue(false);});
  return()=>{live=false;};
 },[canChooseStorage,parcel.id,catalogueRetry]);
 const namedStorage=storage&&catalogue?.configured;
 if(scanActions[next]&&scannedId!==parcel.id)return <div className="flow cp-detail-stage-content">
  <p className="cp-detail-instruction">{tx("Scannez le QR de ce colis pour confirmer le passage.")}</p><button className="btn primary cp-detail-step-button" onClick={startScan} disabled={busy}><QrCode size={18} aria-hidden="true"/>{tx(scanActions[next])}</button></div>;
 return <fieldset className="flow cp-detail-stage-content" disabled={busy}>
  <legend className="sr-only">{tx(verifiedActionHeading[next])}</legend>
  {storage&&catalogue===null&&<p role="status">{tx('Chargement des réserves…')}</p>}
  {storage&&catalogue===false&&<div className="flow"><p role="alert">{tx('Impossible de charger les réserves de ce bureau.')}</p>
   <button type="button" className="btn secondary" onClick={()=>retryCatalogue(n=>n+1)}>{tx('Recharger les réserves')}</button></div>}
  {namedStorage&&(catalogue.reserves.length?<label className="field">{tx(places[next])}<select value={location} required onChange={e=>locate(e.target.value)}>
   <option value="">{tx('Choisir une réserve')}</option>{catalogue.reserves.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
  </select></label>:<p>{tx('Aucune réserve active. Demandez au responsable d’en ajouter depuis Bureaux.')}</p>)}
  {places[next]&&(!storage||catalogue&&catalogue.configured===false)&&<label className="field">{tx(places[next])}<input maxLength={80} placeholder={storage?tx('Ex. A-02'):undefined} value={location} onChange={e=>locate(e.target.value)}/></label>}
  {next==='received'&&<>
   <p className="hint">{tx("Le bon rappelle les consignes de dépôt. Vérifiez le contenu et faites déclarer la valeur si nécessaire.")}</p>
   <label className="check"><input type="checkbox" checked={receiptGiven} onChange={e=>confirm(e.target.checked)}/>{tx("J’ai reçu le colis et remis le bon de dépôt à l’expéditeur.")}</label>
  </>}
  {scanActions[next]&&<p role="status">{tx("QR reconnu. Vérifiez le colis avant de continuer.")}</p>}
  {next==='delivered'&&<DeliveryProof shipmentId={parcel.id} onChange={prove}/>}
  <button className="btn primary cp-detail-step-button" type="button"
    disabled={(storage&&!catalogue)||(places[next]&&!location.trim())||(next==='received'&&!receiptGiven)||(next==='delivered'&&!proof)}
    onClick={()=>advance({p_id:parcel.id,p_expected_status:parcel.status,
      p_location:places[next]&&!namedStorage?location.trim():null,p_receipt_given:receiptGiven,
      ...(namedStorage?{p_reserve_id:location}:{}),
      p_scanned_id:scanActions[next]?scannedId:null,p_proof:next==='delivered'?proof:null})}>{tx(actions[next])}</button>
 </fieldset>;
}
function PickupRelease({parcel,busy,scanned,onScan,onRelease,expires}) {
 const tx=useTeamText();
 const [checked,check]=useState(false);
 const ready=Boolean(parcel.carrier_user_id&&parcel.transport?.vehicle_identifier);
 return <section className="cp-detail-section flow" aria-label={tx('Remise au conducteur')}>
  <h3>{tx('Remise au conducteur')}</h3>
  {!ready?<p>{tx('Affectez un conducteur et un véhicule avant la remise.')}</p>:
    expires?<p role="status">{tx('Remise autorisée jusqu’à')} <time dateTime={expires}>{dateFormat.format(new Date(expires))}</time></p>:
    !scanned?<button className="btn secondary" type="button" disabled={busy} onClick={onScan}><QrCode size={18} aria-hidden="true"/>{tx('Scanner pour préparer la remise')}</button>:
    <div className="flow">
     <p>{tx('Véhicule')} : <bdi>{parcel.transport.vehicle_identifier}</bdi></p>
     {parcel.pickup_driver_matricule&&<p>{tx('Conducteur')} : <bdi>{parcel.pickup_driver_matricule}</bdi></p>}
     <label className="check"><input type="checkbox" checked={checked} disabled={busy} onChange={e=>check(e.target.checked)}/>{tx('Le conducteur affecté prend ce colis devant moi.')}</label>
     <button className="btn primary" type="button" disabled={busy||!checked} onClick={onRelease}>{tx('Confirmer la remise au conducteur')}</button>
    </div>}
 </section>;
}
function ParcelDetail({parcel,actor,scannerOnly,busy,removal,advance,scannedId,startScan,print,attachCarrier,manageTransport,createTransport,chooseVehicle,openReceipt,goList,scanAgain,adminOperations,pickupRelease,contactActions,dispatchAction,statusAdmin,onStatusChanged,onInspectionChanged,onStorageChanged,transferAction}) {
 const tx=useTeamText(), id=useId();
 const next=parcel.status==='draft'?stages[0]:stages[stages.indexOf(parcel.status)+1];
 const authorized=next&&roleForStage(next)===actor.role;
 const held=parcel.operational_hold===true;
 const lang=usePublicLanguage()?.language||'fr';
 const events=parcel.events||[];
 const proof=events.at(-1)?.proof;
 const agency=actor.role==='agency', reference=parcel.data.ref, tracking=parcel.tracking_number;
 const inspectionNeeded=agency&&parcel.status==='received'&&parcel.inspection?.required&&
   !['accepted','object_removed'].includes(parcel.inspection?.outcome);
 const transferActive=['requested','dispatched'].includes(parcel.open_office_transfer?.state);
 const inReserve=parcel.status==='stored'&&agency&&!held;
 const heading=transferActive?'Transfert entre bureaux en cours':held?'Enlèvement bloqué':inspectionNeeded?'Vérification du contenu':inReserve?'Départ du samedi':verifiedActionHeading[next];
 const showTracking=tracking&&reference&&tracking!==reference;
 const canManageTransport=agency&&!parcel.archived&&!transferActive&&parcel.transport?.profile_id&&vehicleStage(parcel.status);
 const changeScanAccount=canManageTransport&&attachCarrier;
 const reserveEditor=agency&&statusAdmin&&!parcel.archived&&!transferActive&&(parcel.status==='stored'||parcel.storage_revision>0)?
  <ParcelStorageEdit key={parcel.id} {...{parcel,busy}} onChanged={onStorageChanged}/>:null;
 const hasAdminActions=Boolean(removal||adminOperations||dispatchAction), adminSection=useRef(null);
 return <section className="flow cp-parcel-detail" aria-label={tx("Colis partagé")}>
  <div className="row cp-detail-nav">
   <button type="button" className="btn secondary" disabled={busy} onClick={goList}><ArrowLeft size={17} aria-hidden="true" className="cp-op-back"/>{tx(scannerOnly?"Retour au scanner":"Tous les colis")}</button>
   {scanAgain&&<button type="button" className="btn secondary" disabled={busy} onClick={scanAgain}><QrCode size={17} aria-hidden="true"/>{tx("Scanner un autre colis")}</button>}
   {hasAdminActions&&<button type="button" className="btn secondary cp-detail-admin-jump" disabled={busy} onClick={()=>{
    adminSection.current?.focus({preventScroll:true});adminSection.current?.scrollIntoView({block:'start'});
   }}><ShieldCheck size={17} aria-hidden="true"/>{tx("Administration")}</button>}
  </div>
  <header className="cp-detail-identity">
   <div className="cp-detail-id-copy">
    <p>{tx(reference?"Référence du colis":tracking?"Numéro de suivi":"Colis")}</p>
    <h2><bdi className={reference||tracking?'cp-detail-code':''}>{labelOf(parcel)}</bdi></h2>
   </div>
   <ParcelStatusBadge key={parcel.id} {...{parcel,agency,busy}} admin={statusAdmin} onChanged={onStatusChanged}/>
   {showTracking&&<div className="cp-detail-tracking">
    <span>{tx("Numéro de suivi")}</span><bdi className="cp-detail-code" dir="ltr">{tracking}</bdi>
   </div>}
  </header>
  {scannerOnly&&<div className="cp-detail-section"><bdi>{parcel.data.sender?.city}</bdi> ↔ <bdi>{parcel.data.recipient?.city}</bdi><StorageSpot parcel={parcel}/></div>}
  {parcel.archived&&<p className="cp-archive-banner" role="status">{tx('Colis archivé. Le dossier et le suivi sont conservés.')}</p>}
  {!parcel.archived&&heading&&(held||authorized||inReserve||agency)&&<section className="cp-detail-section cp-detail-next" aria-labelledby={id+'-next'}>
   <h3 id={id+'-next'}>{tx(heading)}</h3>
   {inReserve&&!transferActive&&<WaitingForDeparture parcel={parcel} lang={lang}/>}
   {held?<p role="status">{tx("Ce colis est mis de côté. L’enlèvement est bloqué.")}</p>:authorized?<ParcelInspection key={parcel.id+':inspection:'+parcel.status} parcel={parcel} onSaved={onInspectionChanged} disabled={busy}>
     <Stage key={parcel.id+':'+parcel.status+':'+(parcel.status_revision||0)} {...{parcel,next,busy,advance,scannedId,startScan}}/>
    </ParcelInspection>:inReserve||!verifiedActionHint[next]?null:
    <p className="cp-detail-instruction">{tx(verifiedActionHint[next])}</p>}
  </section>}
  {pickupRelease}
  <ParcelJourney parcel={parcel}/>
  {(agency||hasAdminActions)&&<div className="cp-detail-support">
   {agency&&<ParcelDocuments id={id+'-docs'} busy={busy} print={print} openReceipt={openReceipt}/>}
   {hasAdminActions&&<section ref={adminSection} tabIndex={-1} className="cp-detail-section cp-detail-admin" aria-labelledby={id+'-admin'}>
    <h3 id={id+'-admin'}><ShieldCheck size={17} aria-hidden="true"/>{tx("Administration du colis")}</h3>
    <div className="row cp-detail-actions">
     {dispatchAction}
     {removal}
    </div>
    {adminOperations}

   </section>}
  </div>}
  {!scannerOnly&&<div className="cp-connected-grid cp-detail-contacts">{[['Expéditeur',parcel.data.sender],['Destinataire',parcel.data.recipient]].map(([label,address])=>
   <address key={label} className="cp-detail-address">
    <strong>{tx(label)}</strong><div dir="auto">{address?.name}</div><div dir="auto">{address?.address}</div>
    <div>{[address?.postalCode,address?.city,address?.country].filter(Boolean).join(' · ')}</div>{address?.phone&&<div dir="ltr">{address?.phone}</div>}
   </address>)}{contactActions}</div>}
  {parcel.transport&&<section className="cp-detail-section cp-detail-transport" aria-labelledby={id+'-transport'}>
   <h3 id={id+'-transport'}><Truck size={19} aria-hidden="true"/>{tx("Transport")}</h3>
   <div className="cp-detail-transport-data">
    {agency&&<div><small>{tx("Fiche transporteur")}</small><strong>{transportName(parcel.transport)}</strong></div>}
    <div><small>{tx("Véhicule")}</small><strong>{parcel.transport.vehicle_identifier||tx("Non renseigné")}</strong>{parcel.transport.vehicle_label&&<span dir="auto">{parcel.transport.vehicle_label}</span>}</div>
    {agency&&<div><small>{tx("Accès au scan d’enlèvement")}</small><strong>{parcel.carrier_user_id?tx("Compte conducteur associé"):tx("Aucun compte associé à ce colis")}</strong>{changeScanAccount&&<button type="button" className="btn secondary cp-link-scan-account" disabled={busy} onClick={attachCarrier}><Link2 size={17} aria-hidden="true"/>{parcel.carrier_user_id?tx("Mettre à jour le compte de scan"):tx("Associer le compte pour le scan")}</button>}</div>}
   </div>
   {agency&&(parcel.status==='stored'||reserveEditor)&&<div className="cp-reserve-row">{parcel.open_office_transfer?.state!=='dispatched'&&<StorageSpot parcel={parcel}/>} {reserveEditor}{transferAction}</div>}
   {canManageTransport&&(chooseVehicle||manageTransport)&&<div className="cp-detail-actions cp-vehicle-actions">
    {chooseVehicle&&<button type="button" className="btn secondary" disabled={busy} onClick={chooseVehicle}><Truck size={17} aria-hidden="true"/>{parcel.transport.vehicle_identifier?tx("Modifier le véhicule"):tx("Renseigner le véhicule")}</button>}
    {manageTransport&&<button type="button" className="btn secondary" disabled={busy} onClick={manageTransport}>{tx("Ouvrir la fiche transporteur")}</button>}
   </div>}
   {createTransport&&<button type="button" className="btn text cp-vehicle-create" disabled={busy} onClick={createTransport}><Plus size={17} aria-hidden="true"/>{tx("Créer une fiche transporteur")}</button>}
  </section>}
  {!parcel.transport&&agency&&(parcel.status==='stored'||reserveEditor)&&<section className="cp-detail-section cp-reserve-row">{parcel.open_office_transfer?.state!=='dispatched'&&<StorageSpot parcel={parcel}/>} {reserveEditor}{transferAction}</section>}
  {!parcel.transport&&createTransport&&<section className="cp-detail-section cp-detail-transport">
   <h3><Truck size={19} aria-hidden="true"/>{tx("Transport")}</h3>
   <button type="button" className="btn secondary cp-vehicle-create" disabled={busy} onClick={createTransport}><Plus size={17} aria-hidden="true"/>{tx("Créer une fiche transporteur")}</button>
  </section>}
  {actor.role==='agency'&&['received','labelled','stored'].includes(parcel.status)&&<ParcelDeclaration key={parcel.id} parcelId={parcel.id}/>}
  {!scannerOnly&&!!events.length&&<details className="cp-detail-history"><summary>{tx("Historique des passages")}</summary><ol>{events.map(e=><li key={e.status}>
   {tx(statuses[e.status])} · <bdi dir="ltr">{e.actorId}</bdi> · <time dateTime={e.at}>{dateFormat.format(new Date(e.at))}</time>{e.scannedId&&' '+tx('· QR lu')}
   {e.location&&' · '+e.location}</li>)}</ol></details>}
  {actor.role==='depot'&&proof&&<ProofReader key={proof.archiveSha256} proof={proof}/>}
 </section>;
}
export function Connected({navigationRef,mobileDock,externalParcel,onExternalParcelConsumed}) {
 const tx=useTeamText();
 const language=usePublicLanguage()?.language||'fr';
 const [session,setSession]=useState(null), [actor,setActor]=useState(null), [rows,setRows]=useState([]);
 const [notice,setNotice]=useState(''),[registerVersion,bumpRegister]=useState(0);
 const [resumeAttempt,setResumeAttempt]=useState(0),[resumeFailed,setResumeFailed]=useState(false);
 const [admin,setAdmin]=useState(null), [colors,setColors]=useState({}), [panel,setPanel]=useState(null);
 const [cursor,setCursor]=useState(null), [extraParcel,setExtraParcel]=useState(null);
 const elevated=session?.aal==='aal2';
 const scannerOnly=scannerAccess(actor,admin);
 const awaitingCode=Boolean(session?.mfaFactors?.length&&!elevated);
 const loginEmailPreference=useRef(null);
 function finishLoginEmail(){
  const preference=loginEmailPreference.current;loginEmailPreference.current=null;
  if(preference&&preference.id===getCloudSession()?.user?.id)saveLoginEmail(preference.email,preference.remember);
 }
 const [error,setError]=useState(''),[busy,setBusy]=useState(cloudConfigured),[selected,select]=useState(null);
 const [scanHelp,setScanHelp]=useState(false),[lastScannedId,setLastScannedId]=useState(null);
 const scanRequest=useRef(0);
 useEffect(()=>()=>{scanRequest.current++;},[]);
 const [scan,setScan]=useState(false),[scanError,setScanError]=useState(''),[scanAttempt,setScanAttempt]=useState(0),[scanProof,setScanProof]=useState(null);
 const [pickupExpiry,setPickupExpiry]=useState(null);
 useEffect(()=>{
  if(!pickupExpiry)return;
  const timer=setTimeout(()=>setPickupExpiry(null),Math.max(0,Date.parse(pickupExpiry.expires)-Date.now()));
  return ()=>clearTimeout(timer);
 },[pickupExpiry]);
 const [options,setOptions]=useState(null),[print,setPrint]=useState(null),[receipt,setReceipt]=useState(null);
 const [batch,setBatch]=useState(null),[batchPrint,setBatchPrint]=useState(null),batchEpoch=useRef(0);
 const [listFilter,setListFilter]=useState({opened:false,query:'',order:'recent',statusFilter:''});
 useEffect(()=>()=>{batchEpoch.current++;},[]);
 const activeRows=rows.filter(row=>!row.operational_hold);
 const displayRows=visibleParcels(activeRows,listFilter.query,listFilter.order,language,actor?.role==='agency'?listFilter.statusFilter:'');
 const selectedIds=new Set(batch??[]);
 const batchRows=batch?visibleParcels(activeRows.filter(p=>selectedIds.has(p.id)&&batchScope(p,actor)),'',listFilter.order,language):[];
 const displayedIds=new Set(displayRows.map(p=>p.id));
 const batchHidden=batchRows.filter(p=>!displayedIds.has(p.id)).length;
 const canBatch=activeRows.some(p=>batchScope(p,actor));
 const [adminStart,setAdminStart]=useState(null),[createDirty,setCreateDirty]=useState(false);
 const [editParcel,setEditParcel]=useState(null);
 const [transferParcel,setTransferParcel]=useState(null),[transferVersion,bumpTransfers]=useState(0);
 const [assignment,setAssignment]=useState(null),[parcelVehicle,setParcelVehicle]=useState(null),[returnTransportProfile,setReturnTransportProfile]=useState(null),[transportMode,setTransportMode]=useState(""),[leave,setLeave]=useState(null),[returnParcel,setReturnParcel]=useState(null),[transportCarry,setTransportCarry]=useState(null),[adminSite,setAdminSite]=useState(null);
 const wasInterior=useRef(false), droppingInterior=useRef(false), rail=useRef(null);
 const subpage=Boolean(panel||selected||options||scan||print||batch||batchPrint||assignment||parcelVehicle||editParcel);
 const routeKey=panel||(options?'create':selected||'list');
 function pinInterior(){
  if(location.hash!=='#equipe')return;
  if(!history.state?.cpTeamInterior)history.pushState({...history.state,cpTeamInterior:true},'');
  syncAppHistory();
  wasInterior.current=true;
 }
 function goBack(){
  if(batchPrint){setBatchPrint(null);return true;}
  if(batch){resetBatch();return true;}
  if(print){setPrint(null);setReceipt(null);return true;}
  if(assignment){setAssignment(null);return true;}
  if(editParcel){setEditParcel(null);return true;}
  if(parcelVehicle){closeVehicle();return true;}
  if(scan){closeScan();return true;}
  if(leave){setLeave(null);return true;}
  if(!subpage)return false;
  guard(()=>{
   if(panel==='office-transfers'){void perform(backFromTransfers);return;}
   if(panel==='transport'&&(returnParcel||adminStart==='transport')){void perform(backFromTransport);return;}
   if(panel==='admin'&&adminStart){
    if(adminStart==='carrier'){setPanel('transport');setAdminStart(transportCarry);}
    else void perform(startParcel);
    return;
   }
   openPanel(null);
  });
  return true;
 }
 useLayoutEffect(()=>{
  if(location.hash!=='#equipe'||awaitingCode)return;
  if(subpage){if(session)pinInterior();return;}
  if(!busy&&history.state?.cpTeamInterior&&wasInterior.current){
   wasInterior.current=false;
   droppingInterior.current=true;
   history.back();
  }else if(!busy&&history.state?.cpTeamInterior){
   const next={...history.state};delete next.cpTeamInterior;history.replaceState(next,'');
  }
 },[subpage,session,busy,awaitingCode]);
 useLayoutEffect(()=>{
  if(!navigationRef)return;
  const callbacks={leave:next=>guard(next),back:goBack};
  navigationRef.current=callbacks;
  function onPop(){
   if(droppingInterior.current){droppingInterior.current=false;syncAppHistory();return;}
   if(!wasInterior.current||!subpage||location.hash!=='#equipe'||history.state?.cpTeamInterior)return;
   // Restore the guard while closing an overlay or letting someone keep editing.
   pinInterior();goBack();
  }
  addEventListener('popstate',onPop);
  return ()=>{
   removeEventListener('popstate',onPop);
   if(navigationRef.current===callbacks)navigationRef.current=null;
  };
 });
 useEffect(()=>{
  if(!session||awaitingCode||!rail.current)return;
  const heading=rail.current.querySelector('.cp-work-bar h1');
  if(heading){heading.focus({preventScroll:true});rail.current.closest('main')?.scrollTo(0,0);window.scrollTo(0,0);}
 },[routeKey,session,awaitingCode]);
 useEffect(()=>{
  if(!options||!createDirty)return;
  const protect=e=>{e.preventDefault();e.returnValue='';};
  addEventListener('beforeunload',protect);
  return ()=>removeEventListener('beforeunload',protect);
 },[options,createDirty]);
 function guard(next){if(options&&createDirty){setLeave(()=>next);return;}next();}
 function clearCreate(){setOptions(null);setCreateDirty(false);}
 function resetBatch(){batchEpoch.current++;setBatch(null);setBatchPrint(null);}
 function toggleBatch(id){
  setBatch(ids=>ids?.includes(id)?ids.filter(item=>item!==id):
   ids&&ids.length<batchLimit?[...ids,id]:ids);
 }
 async function prepareBatch(){
  if(!batchRows.length||busy||actor?.role!=='agency')return;
  const ids=batchRows.map(row=>row.id), expectedActor=actor, request=++batchEpoch.current;
  await perform(async()=>{
   const fresh=await cloudRPC('cp_my_actor');
   if(request!==batchEpoch.current)return;
   if(!sameBatchOperator(expectedActor,fresh)){
    resetBatch();setRows([]);setCursor(null);
    throw new Error('Votre accès au bureau a changé. Actualisez la liste des colis.');
   }
   const parcels=[];
   for(let i=0;i<ids.length;i+=5){
    const chunk=ids.slice(i,i+5);
    const items=await Promise.all(chunk.map(id=>cloudRPC('cp_get_parcel',{p_id:id}).catch(e=>{
     if([403,404].includes(e?.status)||['42501','P0002'].includes(e?.code))return null;
     throw e;
    })));
    if(request!==batchEpoch.current)return;
    if(items.some((p,index)=>!batchScope(p,fresh)||p.id!==chunk[index]))
     throw new Error('Un colis de ce lot n’est plus disponible. Actualisez la liste avant de réessayer.');
    parcels.push(...items.map(printParcel));
   }
   const groupOrigins=new Map();
   for(const p of parcels)if(p.depositReceiptId&&!groupOrigins.has(p.depositReceiptId))groupOrigins.set(p.depositReceiptId,p.id);
   const groups=[];
   for(const [groupId,memberId] of groupOrigins){
    const group=await cloudRPC('cp_get_deposit_receipt',{p_parcel_id:memberId});
    if(request!==batchEpoch.current)return;
    if(group?.id!==groupId||!group.parcels?.some(p=>p.id===memberId)||!group.parcels.every(p=>batchScope(p,fresh)))
     throw new Error('Un colis de ce lot n’est plus disponible. Actualisez la liste avant de réessayer.');
    groups.push({...group,parcels:group.parcels.map(printParcel)});
   }
   if(request===batchEpoch.current)setBatchPrint({parcels,groups});
  });
 }
 async function logOut(){
  loginEmailPreference.current=null;
  setPickupExpiry(null);resetBatch();setListFilter({opened:false,query:'',order:'recent'});
  setRows([]);setExtraParcel(null);setCursor(null);setActor(null);setAdmin(null);setColors({});setPanel(null);closeScan();setLastScannedId(null);clearCreate();setPrint(null);setReceipt(null);select(null);setScanProof(null);setSession(null);await signOut();
 }
 async function startParcel(){
  resetBatch();setOptions(await cloudRPC('cp_dispatch_options'));setCreateDirty(false);setPanel(null);setAdminStart(null);setReturnParcel(null);
 }
 useEffect(()=>{
  if(!cloudConfigured)return;
  let live=true;
  (async()=>{try{
   const stored=await restoreCloudSession();if(!live||!stored)return;
   if(!stored.mfaFactors?.length)await refresh(()=>live,readTabView());
   if(live)setSession(stored);
  }catch(e){if(live){
   setError(showError(e));setActor(null);setAdmin(null);
   if(e?.status!==401)setResumeFailed(true);
  }}
  finally{if(live)setBusy(false);}})();
  return ()=>{live=false;};
 },[resumeAttempt]);
 useEffect(()=>{
  if(!session)return;
  let timer;
  function check(event){
   clearTimeout(timer);
   if(!idleRemaining()){
    setNotice('Session fermée après 15 minutes sans activité.');void logOut();return;
   }
   if(event?.type==='pointerdown'||event?.type==='keydown')markActivity();
   timer=setTimeout(check,idleRemaining());
  }
  check();
  window.addEventListener('keydown',check);window.addEventListener('pointerdown',check);
  window.addEventListener('pageshow',check);document.addEventListener('visibilitychange',check);
  return ()=>{
   clearTimeout(timer);window.removeEventListener('keydown',check);window.removeEventListener('pointerdown',check);
   window.removeEventListener('pageshow',check);document.removeEventListener('visibilitychange',check);
  };
 },[session]);
 useEffect(()=>{
  if(!scanProof)return;
  const timer=setTimeout(()=>setScanProof(null),Math.max(0,scanProof.expires-Date.now()));
  return ()=>clearTimeout(timer);
 },[scanProof]);
 async function perform(task,{clearRows=false}={}) {
  setBusy(true);setError('');
  try{await task();}catch(e){
   if(e?.status===401){setAssignment(null);setParcelVehicle(null);resetBatch();setPrint(null);setReceipt(null);setSession(null);setActor(null);setRows([]);setExtraParcel(null);setCursor(null);setOptions(null);closeScan();setLastScannedId(null);select(null);setScanProof(null);setAdmin(null);setColors({});setPanel(null);}
   else if(clearRows)setRows([]);setError(showError(e));
  }
  finally{setBusy(false);}
 }
 useLayoutEffect(()=>{
  if(!session||awaitingCode)return;
  saveTabView(allowedPanel(panel,actor,admin)?panel:
   scannerOnly?null:options?'create':selected&&parcelId.test(selected)?selected:null);
 },[session,awaitingCode,panel,actor,admin,options,selected,scannerOnly]);
 async function refresh(active=()=>true,view=null){
  setPickupExpiry(null);setScanProof(null);
  let [id,privileged]=await Promise.all([cloudRPC('cp_my_actor'),cloudRPC('cp_my_admin')]);
  if(!id&&await cloudRPC('cp_activate_my_agency'))id=await cloudRPC('cp_my_actor');
  if(!privileged&&await cloudRPC('cp_activate_my_admin'))privileged=await cloudRPC('cp_my_admin');
  if(!id&&!privileged&&active()){
   // The server alone can match a verified session to a pending staff invite.
   // Always read the current role afterwards, including concurrent claims.
   await cloudRPC('cp_activate_my_team');
   if(!active())return;
   id=await cloudRPC('cp_my_actor');
  }
  if(id&&!privileged&&active()){
   const activated=await cloudRPC('cp_activate_my_admin_invite').catch(e=>{
    if(e.status===401)throw e;
    if(e.code!=='PGRST202'&&active())setNotice('Les droits admin n’ont pas pu être vérifiés. Actualisez pour réessayer.');
    return false;
   });
   if(activated)privileged=await cloudRPC('cp_my_admin');
  }
  if(!active())return;
  setActor(id);setAdmin(privileged);
  const driverOnly=scannerAccess(id,privileged);
  const target=id&&(!driverOnly&&typeof view==='string'&&parcelId.test(view)?view:selected);
  const [page,palette,detail,dispatch]=await Promise.all([
   id&&!driverOnly?cloudRPC('cp_page_parcels'):{parcels:[],next_cursor:null},
   !driverOnly&&(id||privileged)?cloudRPC('cp_city_colors'):{},
   target?cloudRPC('cp_get_parcel',{p_id:target}).catch(e=>{
    if([403,404].includes(e.status)||e.code==='P0002'||e.code==='42501')return null;
    throw e;
   }):null,
   view==='create'&&id?.role==='agency'?cloudRPC('cp_dispatch_options'):null
  ]);
  if(!active())return;
  setRows(page.parcels);setCursor(page.next_cursor);setColors(palette||{});
  if(target&&detail?.id===target){setExtraParcel(detail);select(target);}
  else {
   setExtraParcel(null);
   if(target||selected){select(null);setNotice('Ce colis n’est plus disponible. Retour à la liste.');}
  }
  if(view){
   if(allowedPanel(view,id,privileged))setPanel(view);
   if(dispatch)setOptions(dispatch);
  }else if(panel&&!allowedPanel(panel,id,privileged))setPanel(null);
 }
 function openPanel(name){setTransferParcel(null);setAssignment(null);setEditParcel(null);setPickupExpiry(null);resetBatch();setAdminStart(null);setReturnParcel(null);setReturnTransportProfile(null);setTransportMode("");setTransportCarry(null);setAdminSite(null);setPanel(name);clearCreate();select(null);setLastScannedId(null);setScanProof(null);setError('');}
 function openTransfers(parcel=null){
  openPanel('office-transfers');
  if(parcel)setTransferParcel({id:parcel.id,tracking_number:parcel.tracking_number});
 }
 async function backFromTransfers(){
  const target=transferParcel?.id||null;
  openPanel(null);
  await refresh(undefined,target);
 }
 function openSetup(view){openPanel(view==='transport'?'transport':'admin');setAdminStart(view);}
 function openTransportFromParcel(parcel,mode=''){
  openPanel('transport');setReturnParcel(parcel.id);
  setReturnTransportProfile(mode==='profile'?null:parcel.transport?.profile_id||null);setTransportMode(mode);
 }
 function closeVehicle(){
  if(!busy){setParcelVehicle(null);setError('');}
 }
 function applyVehicleParcel(current){
  setRows(list=>list.map(row=>row.id===current.id?current:row));
  setExtraParcel(current);
 }
 async function chooseParcelVehicle(id){
  setNotice('');
  setParcelVehicle({id,loading:true});
  const fresh=await cloudRPC('cp_get_parcel',{p_id:id});
  if(fresh?.id!==id||!fresh.data){
   setParcelVehicle({id,blocked:'Impossible de vérifier le véhicule de ce colis. Réessayez.'});return;
  }
  applyVehicleParcel(fresh);
  if(!vehicleStage(fresh.status)||!fresh.transport?.profile_id){
   setParcelVehicle({id,blocked:'Ce véhicule ne peut plus être modifié pour ce colis.'});return;
  }
  const options=await cloudRPC('cp_dispatch_options');
  if(!Array.isArray(options?.profiles))throw Error('Impossible de charger les véhicules. Réessayez.');
  const profile=options.profiles.find(p=>p.id===fresh.transport.profile_id);
  const current=fresh.transport.vehicle_id||'';
  const eligible=(profile?.vehicles??[]).filter(v=>v?.id&&v.identifier);
  const vehicles=eligible.filter(v=>v.id!==current), same=eligible.find(v=>v.id===current);
  const update=same&&!sameVehicleInfo(snapshotVehicle(fresh.transport),fleetVehicle(same))?fleetVehicle(same):null;
  setParcelVehicle({id,parcel:fresh,vehicles,value:'',update,canOpenFleet:Boolean(profile&&!vehicles.length),blocked:!profile?'La fiche transporteur liée au colis n’est plus disponible.':!vehicles.length&&!update?
   same?'Le véhicule de cette fiche est déjà affecté à ce colis.':'Aucun véhicule disponible pour ce transporteur.':null});
 }
 async function saveParcelVehicle(choice,refreshCurrent=false){
  const before=choice.parcel,vehicleId=refreshCurrent?before.transport.vehicle_id:choice.value;
  if(refreshCurrent?!choice.update:!choice.vehicles.some(v=>v.id===vehicleId))return;
  try {
   // Don't replace a colleague's already-confirmed choice from a stale dialog.
   const fresh=await cloudRPC('cp_get_parcel',{p_id:before.id});
   if(fresh?.id!==before.id||!fresh.data)throw Error(vehicleConflict);
   applyVehicleParcel(fresh);
   if(fresh.status!==before.status||fresh.transport?.profile_id!==before.transport.profile_id||
    (fresh.transport.vehicle_id||'')!==(before.transport.vehicle_id||'')||
    !sameVehicleInfo(snapshotVehicle(fresh.transport),snapshotVehicle(before.transport)))throw Error(vehicleConflict);
   const expected={p_parcel_id:before.id,p_vehicle_id:vehicleId,p_expected_status:before.status,p_expected_profile_id:before.transport.profile_id};
   const changed=refreshCurrent?await cloudRPC('cp_refresh_parcel_vehicle',{...expected,p_before:snapshotVehicle(before.transport),p_target:choice.update}):
    await cloudRPC('cp_set_parcel_vehicle_checked',{...expected,p_expected_vehicle_id:before.transport.vehicle_id||null});
   if(changed?.id!==before.id||!changed.data||changed.transport?.profile_id!==before.transport.profile_id||
    changed.transport?.vehicle_id!==vehicleId||!changed.transport.vehicle_identifier||
    (refreshCurrent&&!sameVehicleInfo(snapshotVehicle(changed.transport),choice.update)))throw Error(vehicleUnknown);
   applyVehicleParcel(changed);setPickupExpiry(null);setScanProof(null);setParcelVehicle(null);setNotice('Véhicule enregistré pour ce colis.');
  }catch(e){
   if(e?.status===401)throw e;
   setParcelVehicle({id:before.id,recheck:true});
   if(e.reason==='assignment_unavailable'||e.code==='40001')throw Error(vehicleConflict);
   if(e.reason==='vehicle_unavailable')throw Error('Ce véhicule n’est plus disponible pour ce transporteur. Revérifiez la liste.');
   if(e.status===0)throw Error(vehicleUnknown);
   throw e;
  }
 }
 async function backFromTransport(){
  if(adminStart==='transport'){await startParcel();return;}
  if(returnParcel){const id=returnParcel;openPanel(null);select(id);setExtraParcel(await cloudRPC('cp_get_parcel',{p_id:id}));return;}
  openPanel(null);
 }
 function closeAssignment(){if(!busy){setAssignment(null);setError('');}}
 async function attachTransportAccount(id){
  setNotice('');setAssignment({id,loading:true});
  const fresh=await cloudRPC('cp_get_parcel',{p_id:id});
  if(fresh?.id!==id||!fresh.data||fresh.source_site_id!==actor?.site_id){
   setAssignment({id,blocked:'Ce colis n’est plus accessible depuis ce bureau.'});return;
  }
  if(fresh.archived||!vehicleStage(fresh.status)||!fresh.transport?.profile_id){
   setAssignment({id,blocked:'Ce colis ne permet plus de modifier le compte de scan.'});return;
  }
  applyVehicleParcel(fresh);
  const directory=await cloudRPC('cp_dispatch_options');
  if(!Array.isArray(directory?.profiles)||!Array.isArray(directory?.carriers))throw Error('Impossible de charger les comptes conducteurs. Réessayez.');
  const profile=directory.profiles.find(p=>p.id===fresh.transport.profile_id);
  const carrier=directory.carriers.find(c=>c.user_id&&c.user_id===profile?.carrier_user_id&&c.site_id===actor.site_id);
  const current=directory.carriers.find(c=>c.user_id===fresh.carrier_user_id);
  if(!profile){setAssignment({id,blocked:'La fiche transporteur liée au colis n’est plus disponible.'});return;}
  if(!carrier){
   let available=[];
   if(!profile.carrier_user_id&&directory.carriers.some(c=>c.site_id===actor.site_id)){
    const options=await cloudRPC('cp_available_scan_accounts',{p_parcel_id:id});
    if(!Array.isArray(options))throw Error('Impossible de charger les comptes conducteurs. Réessayez.');
    available=options.filter(c=>c.user_id&&c.operator_id&&c.site_id===actor.site_id);
   }
   setAssignment({id,fresh,current,available,selected:'',manage:!available.length,blocked:available.length?null:directory.carriers.length?
    'Aucun compte conducteur actif n’est lié à cette fiche.':'Aucun compte conducteur actif dans ce bureau.'});return;
  }
  setAssignment({id,fresh,current,carrier,blocked:fresh.carrier_user_id===carrier.user_id?'Ce colis utilise déjà ce compte conducteur.':null});
 }
 async function linkExistingScanAccount(choice){
  const fresh=choice?.fresh,carrier=choice?.available?.find(c=>c.user_id===choice.selected);
  if(!fresh||!carrier||choice.blocked)return;
  try{
   const result=await cloudRPC('cp_link_existing_scan_account',{p_parcel_id:fresh.id,p_profile_id:fresh.transport.profile_id,
    p_carrier_user_id:carrier.user_id,p_expected_status:fresh.status,p_expected_status_revision:fresh.status_revision||0});
   if(result?.profile_id!==fresh.transport.profile_id||result.carrier_user_id!==carrier.user_id)throw Error('Lien non confirmé. Revérifiez le compte avant de recommencer.');
   setAssignment({id:choice.id,fresh,current:choice.current,carrier,linkedNow:true,
    blocked:fresh.carrier_user_id===carrier.user_id?'Ce colis utilise déjà ce compte conducteur.':null});
  }catch(e){
   if(e?.status===401)throw e;
   setAssignment({id:choice.id,fresh,current:choice.current});
   if(e?.code==='40001')throw Error('Ce colis a changé entre-temps. Revérifiez le compte de scan.');
   if(e?.reason==='carrier_linked'||e?.reason==='carrier_unavailable')throw Error('Ce compte n’est plus disponible pour cette fiche. Revérifiez le compte.');
   if(e?.reason==='assignment_unavailable')throw Error('Ce colis ne permet plus de modifier le compte de scan.');
   if(e?.reason==='CP_CARRIER_MFA_REQUIRED')throw Error('La double vérification administrateur est requise pour associer un compte.');
   if(e?.status===0)throw Error('Lien non confirmé. Revérifiez le compte avant de recommencer.');
   throw e;
  }
 }
 async function saveTransportAccount(choice){
  if(!choice?.fresh||!choice.carrier||choice.blocked)return;
  try{
   const fresh=choice.fresh,carrier=choice.carrier;
   const result=await cloudRPC('cp_admin_assign_carrier_checked',{p_parcel_id:fresh.id,p_carrier_user_id:carrier.user_id,
    p_expected_carrier_id:fresh.carrier_user_id||null,p_expected_profile_id:fresh.transport.profile_id,p_expected_status:fresh.status});
   if(result?.id!==fresh.id||!result.data||result.status!==fresh.status||
      result.carrier_user_id!==carrier.user_id||result.transport?.profile_id!==fresh.transport.profile_id||
      result.source_site_id!==fresh.source_site_id)throw Error('Association non confirmée. Revérifiez le compte avant de recommencer.');
   applyVehicleParcel(result);setPickupExpiry(null);setScanProof(null);setAssignment(null);
   setNotice('Compte conducteur associé à ce colis.');
  }catch(e){
   if(e?.status===401)throw e;
   setAssignment({id:choice.id,fresh:choice.fresh,current:choice.current});
   if(e?.code==='40001')throw Error('Ce colis a changé entre-temps. Revérifiez le compte de scan.');
   if(e?.reason==='carrier_unavailable')throw Error('Ce compte n’est plus lié à cette fiche ou n’est plus actif. Revérifiez le compte.');
   if(e?.reason==='assignment_unavailable')throw Error('Ce colis ne permet plus de modifier le compte de scan.');
   if(e?.reason==='CP_CARRIER_MFA_REQUIRED')throw Error('La double vérification administrateur est requise pour associer un compte.');
   if(e?.status===0)throw Error('Association non confirmée. Revérifiez le compte avant de recommencer.');
   throw e;
  }
 }
 async function loadMore(){
  if(!cursor)return;
  const page=await cloudRPC('cp_page_parcels',{p_before_created_at:cursor.created_at,p_before_id:cursor.id});
  setRows(current=>[...current,...page.parcels.filter(item=>!current.some(old=>old.id===item.id))]);setCursor(page.next_cursor);
 }
 const parcel=(extraParcel?.id===selected?extraParcel:null)||rows.find(p=>p.id===selected);
 function closeScan(){scanRequest.current++;setScan(false);setScanHelp(false);setScanError('');}
 function beginScan(requiredId=null,previousId=null,purpose=null){
  scanRequest.current++;
  setScanHelp(false);setScanProof(null);setScanError('');setScanAttempt(k=>k+1);setScan({requiredId,previousId,purpose});
 }
 async function scanParcel(code,id){
  if(!id)return;
  if(scan?.requiredId&&scan.requiredId!==id){setScanError('Le QR ne correspond pas au colis sélectionné.');setScanAttempt(k=>k+1);return;}
  if(scan?.previousId===id){setScanError('Ce colis vient d’être scanné. Présentez le QR d’un autre colis.');setScanAttempt(k=>k+1);return;}
  const request=scanRequest.current;
  try{
   const found=await cloudRPC('cp_get_parcel',{p_id:id});
   if(request!==scanRequest.current)return;
   if(!found){setScanError('Ce QR ne correspond à aucun colis auquel vous avez accès.');setScanAttempt(k=>k+1);return;}
   const next=scanStages[found.status];
   const release=scan?.purpose==='pickup-release'&&actor.role==='agency'&&found.status==='stored'&&found.pickup_control_required&&!found.operational_hold;
   if(scan?.purpose==='pickup-release'&&!release){setScanError('Ce colis ne peut plus être remis au conducteur.');setScanAttempt(k=>k+1);return;}
   setExtraParcel(found);select(found.id);setLastScannedId(found.id);
   setScanProof(release||(next&&roleForStage(next)===actor.role)?{id,status:found.status,statusRevision:found.status_revision||0,expires:Date.now()+120000,purpose:scan?.purpose}:null);
   closeScan();
  }catch(e){
   if(request!==scanRequest.current)return;
   if(e.status===401){setSession(null);setActor(null);setAdmin(null);setRows([]);setExtraParcel(null);setLastScannedId(null);closeScan();setError(showError(e));return;}
   setScanError(showError(e));setError(showError(e));setScanAttempt(k=>k+1);
  }
 }
 // External camera/browser links look up a parcel with the normal visibility
 // RPC, but must never take the scanner path or leave prior scan proof active.
 const consumedParcelLink=useRef(null);
 useEffect(()=>{
  if(!externalParcel||externalParcel===consumedParcelLink.current||!session||awaitingCode||busy)return;
  consumedParcelLink.current=externalParcel;
  onExternalParcelConsumed?.(externalParcel);
  if(!actor){setNotice('Ce QR ne correspond à aucun colis auquel vous avez accès.');return;}
  guard(()=>perform(async()=>{
   const request=++scanRequest.current;
   setScanProof(null);setLastScannedId(null);setPickupExpiry(null);setNotice('');
   const found=await cloudRPC('cp_get_parcel',{p_id:externalParcel.id}).catch(e=>{
    if([403,404].includes(e.status)||e.code==='P0002'||e.code==='42501')return null;
    throw e;
   });
   if(request!==scanRequest.current||getCloudSession()?.user.id!==session.user.id)return;
   openPanel(null);closeScan();setAssignment(null);setParcelVehicle(null);setPrint(null);setReceipt(null);setExtraParcel(null);
   if(!found||found.id!==externalParcel.id||!found.data){
    setNotice('Ce QR ne correspond à aucun colis auquel vous avez accès.');return;
   }
   setExtraParcel(found);select(found.id);
  }));
 },[externalParcel,session,awaitingCode,busy,actor,onExternalParcelConsumed]);
 if(awaitingCode)return <section className="cp-connected body flow" aria-label={tx("Connexion à l’espace équipe")}>
  <header className="cp-team-head"><div><p className="cp-team-kicker">{tx("TATA GOLDEN · TRANSPORT FRANCE ↔ MAROC")}</p><h1>{tx("Vérifier la connexion")}</h1></div></header>
  <AdminMfa loginFactors={session.mfaFactors} onVerified={()=>perform(async()=>{
   await refresh();finishLoginEmail();setSession(getCloudSession());
  },{clearRows:true})}/>
  {error&&<p role="alert">{tx(error)}</p>}
  {busy&&<p role="status">{tx("Ouverture de l’espace équipe…")}</p>}
  {error&&!busy&&getCloudSession()?.aal==='aal2'&&<button type="button" className="btn primary" onClick={()=>perform(async()=>{
   await refresh();finishLoginEmail();setSession(getCloudSession());
  },{clearRows:true})}>{tx("Réessayer d’ouvrir l’espace équipe")}</button>}
  <button type="button" className="btn secondary" disabled={busy} onClick={()=>perform(async()=>{
   loginEmailPreference.current=null;setSession(null);setActor(null);setAdmin(null);setRows([]);setColors({});setNotice('');await signOut();
  })}>{tx("Annuler la connexion")}</button>
 </section>;
 if(batchPrint&&session&&actor?.role==='agency')
  return <Preview connected parcels={batchPrint.parcels} depositGroups={batchPrint.groups} cityColors={colors} initialFormat="a4" close={()=>setBatchPrint(null)}/>;
 if(session&&print&&(parcel||receipt)){
  const printGroup=receipt&&{...receipt,parcels:receipt.parcels.map(printParcel)};
  const memberOnly=Boolean(receipt?.memberOnly);
  return <Preview connected documentScope={printGroup&&!memberOnly?'group':parcel?.deposit_receipt_id?'member':'single'}
   parcels={printGroup?memberOnly?printGroup.parcels.filter(p=>p.id===receipt.memberOnly):printGroup.parcels:[printParcel(parcel)]}
   depositReceipt={printGroup&&!memberOnly?printGroup:null} depositGroups={memberOnly?[printGroup]:null}
   cityColors={colors} initialFormat={print} close={()=>{setPrint(null);setReceipt(null);}}/>;
 }
 const heading=panelTitles[panel]||(session?(roleHeadings[actor?.role]||(admin?'Espace d’administration':'Mon accès')):'Connexion à l’espace équipe');
 const teamNav=Boolean(session&&(actor||admin));
 const onPanel=name=>{if(name===null||allowedPanel(name,actor,admin))guard(()=>openPanel(name));};
 const onSignOut=()=>guard(()=>perform(logOut));
 const onScan=()=>guard(()=>{resetBatch();if(options||panel)openPanel(null);beginScan();});
 return <section ref={rail} className="cp-connected body flow" aria-label={tx("Suivi partagé")}>
  {teamNav?<TeamNavigation mobileDock={mobileDock} helpTopic={scannerOnly?'scan':panel||(options?'create':parcel?'parcel':'parcels')} actor={actor} admin={admin} elevated={elevated} panel={panel} busy={busy} onPanel={onPanel} onScan={onScan}
   onRefresh={()=>{if(panel==='office-transfers'){bumpTransfers(n=>n+1);return;}resetBatch();bumpRegister(version=>version+1);void perform(refresh,{clearRows:true})}} onSignOut={onSignOut} onAccount={actor&&!admin&&!scannerOnly?()=>onPanel('my-access'):undefined}/>:<header className="cp-team-head">
    <div><p className="cp-team-kicker">{tx("TATA GOLDEN · TRANSPORT FRANCE ↔ MAROC")}</p><h1>{tx(heading)}</h1>
     {session&&!busy&&!error&&<p>{tx("Aucun accès actif pour ce compte.")}</p>}</div>
    {session&&<button className="btn secondary" disabled={busy} onClick={onSignOut}>{tx("Se déconnecter")}</button>}
   </header>}
  {!cloudConfigured&&<p role="status">{tx("Le suivi partagé n’est pas encore configuré. Aucun colis partagé ne sera enregistré sur cet appareil.")}</p>}
  {notice&&<p role="status">{tx(notice)}</p>}
  {resumeFailed&&!busy&&<div className="row">
   <button className="btn primary" onClick={()=>{setBusy(true);setError('');setResumeFailed(false);setResumeAttempt(n=>n+1);}}>{tx("Réessayer d’ouvrir l’espace équipe")}</button>
   <button className="btn secondary" onClick={()=>perform(async()=>{setResumeFailed(false);await logOut();})}>{tx("Retour à la connexion")}</button>
  </div>}
  {cloudConfigured&&!session&&!busy&&!resumeFailed&&<ConnectForm busy={busy} activate={(email,password)=>perform(async()=>{
   setNotice('');await register(email,password);setNotice('Si vous avez déjà un compte, connectez-vous directement. Sinon, confirmez votre adresse depuis le courriel reçu, puis revenez vous connecter ici. Pensez à vérifier les indésirables.');
  })} submit={(email,password,remember)=>perform(async()=>{
   setNotice('');loginEmailPreference.current=null;
   const next=await signIn(email,password);
   loginEmailPreference.current={email,remember,id:next.user.id};
   setSession(next);if(!next.mfaFactors?.length){await refresh();finishLoginEmail();}
  },{clearRows:true})}/>}
  {busy&&<p role="status">{tx("Communication avec le serveur…")}</p>}
  {error&&<p role="alert">{tx(error)}</p>}
  {session&&<>
   {panel==='my-access'&&actor&&!admin&&<section className="cp-setup flow" aria-label={tx('Mon compte d’équipe')}>
    <h2>{tx('Mon compte d’équipe')}</h2>
    <p>{tx('Matricule')} : <bdi dir="ltr">{actor.operator_id}</bdi></p>
    <details><summary>{tx("J’ai un code d’invitation")}</summary><ClaimTeamInvite onClaim={()=>perform(async()=>{
     await refresh();
     setPanel(null);
     setNotice('Invitation activée. Retrouvez vos droits dans le menu.');
    },{clearRows:true})}/></details>
    <button className="btn secondary" type="button" onClick={()=>openPanel(null)}>{tx('Retour aux colis')}</button>
   </section>}
   {admin&&!elevated&&!panel&&!options&&!parcel&&!busy&&<div className="cp-team-callout">
    <div><h2>{tx("Sécuriser ton accès administrateur")}</h2><p>{tx("Ton compte est reconnu. Configure la double authentification pour gérer les bureaux, les opérateurs et les invitations.")}</p></div>
    <button type="button" className="btn primary" onClick={()=>openPanel('admin')}>{tx("Sécuriser mon accès")}</button>
   </div>}
   {!admin&&!actor&&!busy&&!panel&&<section className="cp-setup flow" aria-label={tx("Vérification de mon accès")}>
    {!error&&<p>{tx("Vérifiez avec votre responsable que l’invitation est toujours valable et correspond à votre adresse de connexion. Si elle vient d’être créée, vérifiez à nouveau votre accès.")}</p>}
    <button className="btn primary" type="button" onClick={()=>perform(refresh,{clearRows:true})}>{tx("Vérifier mon accès")}</button>
    <details><summary>{tx("J’ai un code d’invitation")}</summary><ClaimTeamInvite onClaim={()=>perform(refresh,{clearRows:true})}/></details>
   </section>}
   {panel==='admin'&&admin&&(elevated?<TeamAdmin admin={admin} originSiteId={adminSite||actor?.site_id} initialView={adminStart} onClose={()=>adminStart==='carrier'?(setPanel('transport'),setAdminStart(transportCarry)):adminStart?perform(startParcel):openPanel(null)}/>:<AdminMfa onVerified={()=>setSession(getCloudSession())}/>)}
   {panel==='tariffs'&&admin&&(elevated?<TariffAdmin/>:<AdminMfa onVerified={()=>setSession(getCloudSession())}/>)}
   {panel==='offices'&&(admin||actor)&&(admin&&!elevated?<AdminMfa onVerified={()=>setSession(getCloudSession())}/>:<OfficeProfiles owner={admin?.role==='dev_admin'&&elevated} admin={Boolean(admin&&elevated)} onClose={()=>openPanel(null)}/>)}
   {panel==='transport'&&(admin||actor?.role==='agency')&&(admin&&!elevated?<AdminMfa onVerified={()=>setSession(getCloudSession())}/>:<TransportProfiles actor={actor} admin={admin} canEdit={Boolean(admin&&elevated)} originSiteId={adminSite||actor?.site_id} returnToParcel={adminStart==='transport'||Boolean(returnParcel)} returnToExisting={Boolean(returnParcel)} initialProfileId={returnTransportProfile} initialMode={transportMode}
    onClose={()=>perform(backFromTransport)} onManageAccounts={admin&&elevated?siteId=>{setAdminSite(siteId);setTransportCarry(adminStart);setPanel('admin');setAdminStart('carrier');clearCreate();}:undefined}/>)}
   {panel==='declarations'&&(actor?.role==='agency'||(admin&&elevated))&&<DeclarationRegister refreshKey={registerVersion} agencySiteId={actor?.role==='agency'?actor.site_id:null} onClose={()=>openPanel(null)}/>}
   {panel==='declarations'&&admin&&!elevated&&actor?.role!=='agency'&&<AdminMfa onVerified={()=>setSession(getCloudSession())}/>}
   {!panel&&!actor&&admin&&elevated&&<button type="button" className="btn secondary" onClick={()=>openPanel('declarations')}>{tx('Registre des objets à signaler')}</button>}
   {panel==='contacts'&&actor?.role==='agency'&&<ContactBook onClose={()=>openPanel(null)}/>}
   {panel==='office-transfers'&&['agency','carrier'].includes(actor?.role)&&<OfficeTransferDesk key={actor.user_id+':'+actor.site_id}
    actor={actor} canRequest={Boolean(actor.role==='agency'&&admin&&elevated)} focusedParcel={transferParcel} refreshKey={transferVersion}
    onBack={()=>perform(backFromTransfers)} onTransport={()=>openPanel('transport')} onChanged={()=>{setScanProof(null);setPickupExpiry(null);}}/>}
   {panel==='proof-demo'&&actor?.role==='depot'&&<IdentityProofDemo/>}
   {panel==='cities'&&(admin||actor?.role==='agency')&&<CitySettings colors={colors}
     destinations={rows.map(p=>p.data.recipient?.city).filter(Boolean)}
     onSave={async({city,color,expectedColor})=>{
      try{setColors(await cloudRPC('cp_set_city_color',{p_city:city,p_color:color,p_expected_color:expectedColor}));}
      catch(e){if(e.code==='40001')setColors(await cloudRPC('cp_city_colors'));throw e;}
     }}/>}
   {!panel&&actor&&(options?<Create options={options} busy={busy} configure={admin?openSetup:undefined} recheck={()=>perform(startParcel)} onDirty={()=>setCreateDirty(true)} cancel={()=>guard(clearCreate)} create={(args,grouped,onUncertain)=>perform(async()=>{
    let result;
    try{result=await cloudRPC(grouped?'cp_create_deposit_receipt':'cp_create_profile_parcel',args);}
    catch(e){if(grouped&&(e?.status===0||e?.status>=500))onUncertain?.();throw e;}
    const created=grouped?result?.parcels?.[0]:result;
    if(!created?.id){if(grouped)onUncertain?.();throw Error(tx("Enregistrement non confirmé. Réessayez le même bon pour éviter les doublons."));}
    clearCreate();
    select(created.id);setExtraParcel(created);
    if(grouped){setReceipt(result);setPrint('receipt');}
    try{await refresh(undefined,created.id);}catch(e){if(e?.status===401)throw e;setNotice('Enregistrement confirmé. Actualisez pour recharger la liste.');}

   },{clearRows:true})}/>:parcel?<>
    <ParcelDetail {...{actor,parcel,busy,scannerOnly,scannedId:!scanProof?.purpose&&scanProof?.status===parcel.status&&scanProof?.statusRevision===(parcel.status_revision||0)?scanProof.id:null,print:setPrint}}
     statusAdmin={Boolean(admin&&elevated&&!parcel.archived&&!parcel.open_office_transfer)}
     transferAction={actor.role==='agency'&&parcel.source_site_id===actor.site_id&&!parcel.archived&&parcel.status==='stored'&&
      (parcel.open_office_transfer||admin&&elevated&&!parcel.operational_hold&&!parcel.deposit_receipt_id)?
       <button type="button" className="btn secondary cp-transfer-swap" disabled={busy} onClick={()=>openTransfers(parcel)}>
        <ArrowRightLeft size={17} aria-hidden="true"/>{tx(parcel.open_office_transfer?'Voir le transfert':'Transférer vers un autre bureau')}
       </button>:null}
     onStatusChanged={next=>{applyVehicleParcel(next);setScanProof(null);setPickupExpiry(null);setNotice('');}}
     onStorageChanged={next=>{applyVehicleParcel(next);setScanProof(null);setPickupExpiry(null);}}
     onInspectionChanged={next=>{applyVehicleParcel(next);setNotice('');bumpRegister(version=>version+1);}}
     goList={()=>{select(null);setLastScannedId(null);setScanProof(null);setError('')}}
     scanAgain={lastScannedId===parcel.id?()=>beginScan(null,parcel.id):undefined}
     pickupRelease={actor.role==='agency'&&parcel.status==='stored'&&!parcel.operational_hold&&!parcel.open_office_transfer&&parcel.pickup_control_required?
      <PickupRelease key={parcel.id+':'+(scanProof?.expires||'pending')} parcel={parcel} busy={busy}
       scanned={scanProof?.purpose==='pickup-release'&&scanProof.id===parcel.id&&scanProof.statusRevision===(parcel.status_revision||0)&&scanProof.expires>Date.now()}
       expires={pickupExpiry?.id===parcel.id&&pickupExpiry?.vehicle===parcel.transport?.vehicle_id&&pickupExpiry?.driver===parcel.carrier_user_id&&Date.parse(pickupExpiry.expires)>Date.now()?pickupExpiry.expires:null}
       onScan={()=>{setPickupExpiry(null);setError('');beginScan(parcel.id,null,'pickup-release');}}
       onRelease={()=>perform(async()=>{
        if(scanProof?.purpose!=='pickup-release'||scanProof.id!==parcel.id||scanProof.statusRevision!==(parcel.status_revision||0)||scanProof.expires<=Date.now()){
         setScanProof(null);throw Error('Le scan a expiré. Scannez de nouveau ce colis.');
        }
        const expires=await cloudRPC('cp_confirm_pickup_release_v1',{p_parcel:parcel.id,p_scanned_parcel:scanProof.id});
        if(typeof expires!=='string'||!Number.isFinite(Date.parse(expires)))throw Error('La confirmation du bureau n’a pas été reçue. Réessayez.');
        setScanProof(null);setPickupExpiry({id:parcel.id,driver:parcel.carrier_user_id,vehicle:parcel.transport?.vehicle_id,expires});
       })}/>:null}
     contactActions={!parcel.archived&&<ParcelContactButtons {...{parcel,actor,busy}} admin={Boolean(admin&&elevated)} onOpen={kind=>{setNotice('');setEditParcel({id:parcel.id,kind});}}/>}
     dispatchAction={!parcel.archived&&admin&&elevated&&actor.role==='agency'&&parcel.source_site_id===actor.site_id&&vehicleStage(parcel.status)?
      <ParcelDispatchButton {...{parcel,actor,busy}} admin onOpen={()=>{setNotice('');setEditParcel({id:parcel.id,kind:'dispatch'});}}/>:null}
     adminOperations={!parcel.archived&&admin&&elevated&&actor.role==='agency'&&parcel.source_site_id===actor.site_id&&
      ['draft','received','labelled','stored','collected','transit','depot','delivered'].includes(parcel.status)?
      <div key={parcel.id} className="flow">{!['draft','received'].includes(parcel.status)&&<AdminParcelOperations parcelId={parcel.id} editable={['labelled','stored'].includes(parcel.status)} operationalHold={parcel.operational_hold}
       onChanged={result=>{
        const update=p=>p?.id===parcel.id?{...p,operational_hold:result.held}:p;
        setRows(list=>list.map(update));setExtraParcel(current=>update(current));setScanProof(null);
       }}/>}
       {!parcel.deposit_receipt_id&&['draft','received','labelled','stored'].includes(parcel.status)&&<ParcelDestination parcelId={parcel.id} onChanged={next=>{
        const update=p=>p?.id===parcel.id?{...p,depot_site_id:next.id}:p;
        setRows(list=>list.map(update));setExtraParcel(current=>update(current));setScanProof(null);
       }}/>}
      </div>:null}
     openReceipt={actor.role==='agency'&&parcel.deposit_receipt_id?(format='receipt',singleMember=false)=>perform(async()=>{
      const result=await cloudRPC('cp_get_deposit_receipt',{p_parcel_id:parcel.id});
      const children=result?.parcels;
      if(result?.id!==parcel.deposit_receipt_id||!Array.isArray(children)||children.length<2||children.length>6||
       new Set(children.map(child=>child?.id)).size!==children.length||
       !children.some(child=>child?.id===parcel.id)||
       children.some((child,i)=>!child?.id||child.deposit_receipt_id!==result.id||child.receipt_position!==i+1||child.source_site_id!==actor.site_id))
       throw Error(tx("Le bon de dépôt est indisponible."));
      setReceipt(singleMember?{...result,memberOnly:parcel.id}:result);setPrint(format);
     }):undefined}
     removal={admin&&elevated&&actor.role==='agency'&&parcel.source_site_id===actor.site_id?
      <ParcelRemoval key={parcel.id} parcel={parcel} busy={busy} onChanged={action=>{
       setSession(getCloudSession());setExtraParcel(null);select(null);setScanProof(null);setPickupExpiry(null);
       setRows(list=>list.filter(row=>row.id!==parcel.id));
       setNotice(action==='delete'?'Brouillon supprimé.':action==='archive'?'Colis archivé.':'Colis restauré.');
       if(action==='restore')void perform(async()=>{
        const page=await cloudRPC('cp_page_parcels');
        if(!Array.isArray(page?.parcels))throw Error('Colis restauré. Actualisez pour recharger la liste.');
        setRows(page.parcels);setCursor(page.next_cursor||null);
       });
      }}/>:null}
     attachCarrier={!parcel.archived&&admin&&elevated?()=>perform(()=>attachTransportAccount(parcel.id)):undefined}
     chooseVehicle={actor.role==='agency'?()=>perform(()=>chooseParcelVehicle(parcel.id)):undefined}
     manageTransport={actor.role==='agency'?()=>openTransportFromParcel(parcel):undefined}
     createTransport={!parcel.archived&&admin&&elevated&&actor.role==='agency'&&vehicleStage(parcel.status)?()=>openTransportFromParcel(parcel,'profile'):undefined}
     startScan={()=>beginScan(parcel.id)} advance={args=>perform(async()=>{
      if(args.p_scanned_id&&(!scanProof||scanProof.id!==args.p_id||scanProof.status!==args.p_expected_status||scanProof.statusRevision!==(parcel.status_revision||0)||scanProof.expires<=Date.now())){
       setScanProof(null);throw Error('Le scan a expiré. Scannez de nouveau ce colis.');
      }
      setScanProof(null);
      try{
       if(args.p_reserve_id)await cloudRPC('cp_advance_parcel_to_reserve',{p_id:args.p_id,p_expected_revision:parcel.status_revision||0,
        p_reserve_id:args.p_reserve_id,p_scanned_id:args.p_scanned_id});
       else if(parcel.status==='draft'&&args.p_receipt_given===true)
        await cloudRPC('cp_advance_parcel',{p_id:args.p_id,p_expected_status:parcel.status,p_expected_revision:parcel.status_revision||0,
         p_receipt_given:true,p_receipt_terms:RECEIPT_VERSION});
       else await cloudRPC('cp_advance_parcel',parcel.status_revision>0?{...args,p_expected_revision:parcel.status_revision}:args);
      }catch(e){
       if(e?.reason==='CP_INSPECTION_REQUIRED')throw Error('Vérifiez et acceptez le contenu avant de confirmer l’étiquetage.');
       if(e?.reason==='CP_WITHDRAWAL_QR_REQUIRED')throw Error('Scannez à nouveau le QR du colis avant le retrait.');
       if(e?.code==='CPR01')throw Error('Le bureau doit confirmer la remise en votre présence. Scannez de nouveau après sa confirmation.');
       throw e;
      }
      await refresh();
     },{clearRows:true})}/>
   </>:scannerOnly?<div className="cp-team-empty"><button className="btn primary cp-new-parcel" disabled={busy} onClick={onScan}><QrCode size={19} aria-hidden="true"/>{tx('Scanner un colis')}</button></div>:<>
    <div className="cp-team-action-header">
     <div><h2>{actor.role==='agency'?tx("Colis du bureau"):tx("Colis affectés")}</h2></div>
     <div className="row cp-connected-top">
     {actor.role==='agency'?
      <button className="btn primary cp-new-parcel" disabled={busy} onClick={()=>perform(startParcel)}><PackagePlus size={19} aria-hidden="true"/>{tx("Créer un colis")}</button>:
      <button className="btn primary cp-new-parcel" disabled={busy} onClick={onScan}><QrCode size={19} aria-hidden="true"/>{tx('Scanner un colis')}</button>}
     {actor.role==='agency'&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>openTransfers()}>
      <ArrowRightLeft size={17} aria-hidden="true"/>{tx('Transferts entre bureaux')}
     </button>}
     {actor.role==='agency'&&<button type="button" className="btn secondary" disabled={busy} aria-label={tx('Registre des objets à signaler')} onClick={()=>openPanel('declarations')}><FileText size={17} aria-hidden="true"/>{tx('Objets à signaler')}</button>}
     </div>
    </div>
    {admin&&elevated&&actor.role==='agency'&&<ArchivedParcels onOpen={p=>{
     resetBatch();setExtraParcel(p);select(p.id);setLastScannedId(null);setScanProof(null);setError('');
    }}/>}
    {admin&&elevated&&actor.role==='agency'&&<HeldParcels onOpen={p=>{
     resetBatch();setExtraParcel(p);select(p.id);setLastScannedId(null);setScanProof(null);setError('');
    }}/>}
    {!!activeRows.length&&<ParcelListTools {...listFilter} partial={Boolean(cursor)} canBatch={canBatch} batch={batch?batchRows:null} hiddenCount={batchHidden} busy={busy}
     onToggle={()=>setListFilter(current=>({...current,opened:!current.opened}))}
     onQuery={query=>setListFilter(current=>({...current,query}))}
     onOrder={order=>setListFilter(current=>({...current,order}))}
     onStatusFilter={actor.role==='agency'?statusFilter=>setListFilter(current=>({...current,statusFilter})):undefined}
     onStart={()=>setBatch([])} onCancel={resetBatch} onPreview={prepareBatch}/>}
    {displayRows.length?<ul className="records cp-parcel-list">{displayRows.map(p=><li key={p.id}>{batch?
     <BatchParcelRow parcel={p} label={labelOf(p)} checked={selectedIds.has(p.id)}
      disabled={busy||!batchScope(p,actor)||(!selectedIds.has(p.id)&&batchRows.length>=batchLimit)} onChange={()=>toggleBatch(p.id)}/>:
     <button className="record cp-parcel-row" disabled={busy} onClick={()=>{setExtraParcel(null);select(p.id);setLastScannedId(null);setScanProof(null);setError('')}}>
      <span className="cp-parcel-copy"><strong dir="auto">{p.data.recipient?.city||tx('Colis')}</strong><bdi className="cp-parcel-reference">{labelOf(p)}</bdi><StorageSpot parcel={p}/></span>
      <ParcelStatusSummary parcel={p}/><ChevronRight size={18} aria-hidden="true" className="cp-op-chevron"/></button>}</li>)}</ul>:
     !busy&&!error&&(activeRows.length?<p role="status">{tx('Aucun colis affiché ne correspond à la recherche.')}</p>:
     <div className="cp-team-empty"><strong>{actor.role==='agency'?tx("Aucun envoi dans ce bureau"):tx("Aucun colis affecté")}</strong><p>{actor.role==='agency'?tx("Les envois apparaîtront ici au fur et à mesure."):tx("Actualisez la liste après un passage à l’étape précédente.")}</p></div>)}
    {cursor&&<button className="btn secondary" disabled={busy} onClick={()=>perform(loadMore)}>{tx("Charger les colis suivants")}</button>}
   </>)}
  </>}
  {session&&actor?.role==='agency'&&parcel&&editParcel&&editParcel.id===parcel.id&&
   <ParcelCorrectionDialog key={parcel.id+':'+editParcel.kind} kind={editParcel.kind} parcel={parcel} onClose={()=>setEditParcel(null)}
    onChanged={(next,message)=>{applyVehicleParcel(next);setEditParcel(null);setScanProof(null);setPickupExpiry(null);setNotice(message);}}/>}
  {parcelVehicle&&<Dialog title={tx("Véhicule du colis")} close={closeVehicle} className="cp-vehicle-dialog"><form className="body flow cp-vehicle-form" onSubmit={event=>{
   event.preventDefault();
   if(!busy&&parcelVehicle.value)void perform(()=>saveParcelVehicle(parcelVehicle));
  }}>
   {parcelVehicle.loading&&!error&&<p role="status">{tx("Chargement des véhicules…")}</p>}
   {parcelVehicle.parcel&&<p className="cp-vehicle-current"><span>{tx("Véhicule actuel :")}</span> <strong dir="auto">{parcelVehicle.parcel.transport.vehicle_identifier||tx("Non renseigné")}</strong></p>}
   {parcelVehicle.update&&<div className="cp-vehicle-current cp-vehicle-refresh">
    <span>{tx("Dans la fiche transporteur :")}</span><strong dir="auto">{parcelVehicle.update.identifier}{parcelVehicle.update.label?' · '+parcelVehicle.update.label:''}</strong>
    <small>{tx("Le même véhicule a été modifié. Tu peux reprendre ses nouvelles informations pour ce colis.")}</small>
   </div>}
   {parcelVehicle.blocked&&<p role="status" className="cp-vehicle-hint">{tx(parcelVehicle.blocked)}</p>}
   {Boolean(parcelVehicle.vehicles?.length)&&<><label className="field">{tx("Véhicule")}<select name="parcelVehicle" value={parcelVehicle.value} required disabled={busy}
    onChange={event=>{const value=event.target.value;setParcelVehicle(old=>({...old,value}));}}>
    <option value="">{tx("Choisir un véhicule…")}</option>{parcelVehicle.vehicles.map(v=><option key={v.id} value={v.id}>{v.identifier}{v.label?' · '+v.label:''}</option>)}
   </select></label><small>{tx("Modifiable jusqu’au scan d’enlèvement.")}</small></>}
   {error&&<p role="alert" className="cp-vehicle-hint">{tx(error)}</p>}
   <div className="cp-vehicle-actions">
    {parcelVehicle.update&&<button type="button" className="btn primary" disabled={busy} onClick={()=>perform(()=>saveParcelVehicle(parcelVehicle,true))}>{tx("Mettre à jour sur ce colis")}</button>}
    {Boolean(parcelVehicle.vehicles?.length)&&<button className={"btn "+(parcelVehicle.update?"secondary":"primary")} disabled={busy||!parcelVehicle.value}>{tx(busy?"Enregistrement…":"Enregistrer le véhicule")}</button>}
    {parcelVehicle.canOpenFleet&&admin&&<button type="button" className={"btn "+(parcelVehicle.update?"secondary":"primary")} disabled={busy} onClick={()=>{
     const current=parcelVehicle.parcel;closeVehicle();openTransportFromParcel(current);
    }}>{tx("Ouvrir la fiche transporteur")}</button>}
    <button type="button" className="btn secondary" disabled={busy} onClick={closeVehicle}>{tx("Annuler")}</button>
    {(parcelVehicle.recheck||parcelVehicle.blocked||error)&&<button type="button" className="btn secondary" disabled={busy}
     onClick={()=>perform(()=>chooseParcelVehicle(parcelVehicle.id))}>{tx("Revérifier les véhicules")}</button>}
   </div>
  </form></Dialog>}
  {assignment&&<ParcelScanAccount {...{assignment,busy,error}} onClose={closeAssignment}
   onPick={selected=>setAssignment(current=>current?{...current,selected}:current)}
   onLink={()=>perform(()=>linkExistingScanAccount(assignment))}
   onConfirm={()=>perform(()=>saveTransportAccount(assignment))}
   onCheck={()=>perform(()=>attachTransportAccount(assignment.id))}
   onManage={()=>{if(!busy&&assignment.manage)openTransportFromParcel(assignment.fresh,'account');}}/>}
  {leave&&<Dialog title={tx("Quitter le nouveau colis ?")} close={()=>setLeave(null)}><div className="body flow">
   <p>{tx("Les informations saisies dans ce formulaire ne sont pas encore enregistrées.")}</p>
   <div className="row"><button type="button" className="btn primary" onClick={()=>setLeave(null)}>{tx("Continuer la saisie")}</button>
    <button type="button" className="btn secondary" onClick={()=>{const pending=leave;setLeave(null);pending();}}>{tx("Quitter sans enregistrer")}</button></div>
  </div></Dialog>}
  {scan&&scanHelp&&<TeamTutorialDialog topic="scan" close={()=>setScanHelp(false)}/>}
  {scan&&!scanHelp&&<Dialog title={tx(scan.purpose==='pickup-release'?"Scanner pour préparer la remise":scan.previousId?"Scanner un autre colis":"Scanner un colis partagé")} close={closeScan}><div className="body">
   <div className="row"><TeamTutorial topic="scan" onOpen={()=>setScanHelp(true)}/></div>
   {scanError&&<p role="alert">{tx(scanError)}</p>}
   <Scanner key={scanAttempt} onRead={scanParcel} connected/>
  </div></Dialog>}
 </section>;
}
