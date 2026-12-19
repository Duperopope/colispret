import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,MapPin,PackageCheck,QrCode,RefreshCw} from 'lucide-react';
import {Dialog} from './common.jsx';
import {cloudRPC} from './cloud.js';
import {Scanner} from './Scanner.jsx';
import {useTeamText} from './TeamLanguage';
import './OfficeTransferDesk.css';

const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const isID=v=>typeof v==='string'&&uuid.test(v);
const validText=v=>typeof v==='string'&&v.trim().length>0;
const states={requested:'Demandé',awaiting_pickup:'Prêt pour le conducteur',dispatched:'En route entre bureaux',received:'Réceptionné',cancelled:'Annulé'};
const titles={dispatch:'Expédier vers le bureau',collect:'Prendre en charge le transfert',receive:'Réceptionner le transfert',cancel:'Annuler la demande de transfert'};
const pendingStates=['requested','awaiting_pickup','dispatched'];
const blockedReasons={
 no_storage:'Enregistrez d’abord la réserve actuelle du colis dans le bureau de départ.',
 no_target:'Aucun bureau intermédiaire n’est prêt à réceptionner ce colis.',
 source_country:'Renseignez le pays du bureau de départ dans Réglages → Bureaux.',
 transfer_transport_required:'Associez un conducteur actif et un véhicule sur la fiche du colis avant le transfert international.',
 grouped:'Les colis d’un bon groupé ne peuvent pas être transférés individuellement.',
 hold_active:'Un colis mis de côté ne peut pas être transféré.',
 stage_locked:'Seul un colis en réserve peut être transféré entre bureaux.',
 admin_required:'La demande nécessite un administrateur avec double vérification.',
};
const summaryError='Impossible de charger les transferts. Actualisez pour réessayer.';
const unknownWrite='Le résultat n’a pas été confirmé. Actualisez les transferts avant de refaire l’action.';
const trim=v=>typeof v==='string'?v.trim():'';
function validTransfer(row,office){
 if(!row||!isID(row.id)||!isID(row.parcel_id)||!isID(row.source_site_id)||!isID(row.target_site_id)
  ||row.source_site_id===row.target_site_id||!Number.isSafeInteger(row.revision)||row.revision<1
  ||!validText(row.source_name)||!validText(row.target_name)||!validText(row.tracking_number)
  ||!Object.hasOwn(states,row.state))return false;
 return row.side==='carrier'&&row.international===true&&row.source_site_id===office||row.side==='source'&&row.source_site_id===office||row.side==='target'&&row.target_site_id===office;
}
function optionsOK(value,parcel,office){
 return value&&typeof value.eligible==='boolean'&&Number.isSafeInteger(value.status_revision)&&value.status_revision>=0&&Number.isSafeInteger(value.transfer_revision)&&value.transfer_revision>=0&&
  Array.isArray(value.targets)&&value.targets.every(site=>isID(site.id)&&site.id!==office&&validText(site.name))&&
  (!value.transfer||value.transfer.parcel_id===parcel.id&&validTransfer(value.transfer,office));
}
function errorText(error){
 if(error?.reason==='CP_TRANSFER_CARRIER_UNREADY')return 'Le conducteur ou le véhicule du transfert a changé. Vérifiez la fiche du colis avant de continuer.';
 if(error?.reason==='CP_TRANSFER_JOURNEY_REQUIRED')return 'Saisissez la référence du transport, sans coordonnées personnelles.';
 if(error?.reason==='CP_TRANSFER_TARGET_UNREADY')return 'Le bureau destinataire ne peut plus réceptionner ce colis. Le colis n’a pas été expédié.';
 if(error?.code==='40001')return 'Ce transfert a changé entre-temps. Actualisez avant de réessayer.';
 if(error?.code==='42501')return 'Votre compte ne peut pas effectuer cette action pour ce bureau.';
 if(error?.code==='22023'||error?.code==='55000')return 'Cette action n’est plus possible. Vérifiez le transfert, le bureau ou le QR.';
 if(error?.status===401)return 'Reconnectez-vous à l’espace équipe.';
 return unknownWrite;
}

function TransferRow({item,admin,busy,onAction}){
 const tx=useTeamText(),send=item.side==='source',driver=item.side==='carrier',requested=item.state==='requested',ready=item.state==='awaiting_pickup';
 return <li className="cp-transfer-row">
  <div className="cp-transfer-route">
   <strong dir="auto">{item.source_name}</strong><ArrowRight size={17} aria-hidden="true" className="cp-transfer-arrow"/><strong dir="auto">{item.target_name}</strong>
  </div>
  <div className="cp-transfer-meta">
   <bdi>{item.tracking_number}</bdi><span>{tx(states[item.state])}</span>{item.international&&<span>{tx('International')}</span>}
  </div>
  {item.international&&<small>{tx('Référence du transport')} : <bdi>{item.journey_ref}</bdi> · {tx('Véhicule')} : <bdi>{item.vehicle_identifier}</bdi></small>}
  {driver&&ready&&<button type="button" className="btn primary" disabled={busy} onClick={()=>onAction(item,'collect')}><QrCode size={18} aria-hidden="true"/>{tx('Scanner pour prendre en charge')}</button>}
  {send&&requested&&<button type="button" className="btn primary" disabled={busy} onClick={()=>onAction(item,'dispatch')}><QrCode size={18} aria-hidden="true"/>{tx(item.international?'Scanner pour préparer la remise':'Scanner pour expédier')}</button>}
  {!send&&item.state==='dispatched'&&<button type="button" className="btn primary" disabled={busy} onClick={()=>onAction(item,'receive')}><PackageCheck size={18} aria-hidden="true"/>{tx('Préparer la réception')}</button>}
  {send&&(requested||ready)&&admin&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>onAction(item,'cancel')}>{tx('Annuler la demande')}</button>}
  {send&&item.state==='dispatched'&&<small>{tx('Le bureau destinataire doit scanner le colis à son arrivée pour confirmer la réception.')}</small>}
  {ready&&!driver&&<small>{tx('Le conducteur doit scanner le colis avant qu’il puisse partir.')}</small>}
  {!send&&!driver&&requested&&<small>{tx('En attente d’expédition par le bureau de départ.')}</small>}
 </li>;
}

export function OfficeTransferDesk({actor,canRequest,focusedParcel,onBack,onChanged,onTransport,refreshKey}){
 const tx=useTeamText();
 const office=actor.site_id;
 const epoch=useRef(0),mutation=useRef(false),mounted=useRef(true);
 const driver=actor.role==='carrier';
 const [journey,setJourney]=useState('');
 const [history,setHistory]=useState(false),[truncated,setTruncated]=useState(false);
 const [list,setList]=useState(null),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const [pending,setPending]=useState(false),[reload,recheck]=useState(0);
 const [available,setAvailable]=useState(null),[target,setTarget]=useState(''),[requestReason,setRequestReason]=useState('');
 const [selected,setSelected]=useState(null),[phase,setPhase]=useState(''),[ticket,setTicket]=useState(null),[problem,setProblem]=useState('');
 const [storage,setStorage]=useState(''),[reserve,setReserve]=useState(''),[profile,setProfile]=useState(''),[vehicle,setVehicle]=useState(''),[fleet,setFleet]=useState(null);
 const [cancelReason,setCancelReason]=useState(''),[attempt,retryCamera]=useState(0);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;epoch.current++;};},[]);
 useEffect(()=>{
  let alive=true;
  setList(null);setTruncated(false);setAvailable(null);setError('');setTarget('');
  cloudRPC('cp_office_transfer_queue',history?{p_include_closed:true}:{}).then(r=>{
   if(!Array.isArray(r?.transfers)||r.transfers.some(t=>!validTransfer(t,office)))throw Error();
   if(alive){setList(r.transfers.filter(t=>history?!pendingStates.includes(t.state):pendingStates.includes(t.state)));setTruncated(r.truncated===true);}
  }).catch(()=>{if(alive)setError(summaryError);});
  if(canRequest&&focusedParcel?.id)cloudRPC('cp_office_transfer_options',{p_parcel_id:focusedParcel.id}).then(r=>{
   if(!optionsOK(r,focusedParcel,office))throw Error();
   if(alive)setAvailable(r);
  }).catch(()=>{if(alive)setAvailable({unavailable:true});});
  return()=>{alive=false;};
 },[canRequest,office,focusedParcel?.id,reload,refreshKey,history]);
 useEffect(()=>{
  if(!ticket)return;
  const timer=setTimeout(()=>{setTicket(null);setPhase('camera');retryCamera(n=>n+1);setProblem('Le scan a expiré. Présentez à nouveau l’étiquette.');},Math.max(0,Date.parse(ticket.expires_at)-Date.now()));
  return()=>clearTimeout(timer);
 },[ticket]);
 const selectedTarget=available?.targets.find(site=>site.id===target&&site.available!==false);
 const validJourney=/^[A-Za-z0-9][A-Za-z0-9 ./_-]{2,79}$/.test(trim(journey));
 function clearAction(){
  epoch.current++;setSelected(null);setPhase('');setTicket(null);setProblem('');setFleet(null);
 }
 function closeAction(){if(!pending)clearAction();}
 async function request(event){
  event.preventDefault();
  if(pending||mutation.current||!canRequest||!focusedParcel||!available?.eligible||available.transfer||
   !selectedTarget||selectedTarget.international&&!validJourney||trim(requestReason).length<3)return;
  mutation.current=true;setPending(true);setError('');setNotice('');
  try{
   const next=await cloudRPC('cp_request_office_transfer',{p_parcel_id:focusedParcel.id,p_target_site:target,
    p_expected_status_revision:available.status_revision,p_expected_transfer_revision:available.transfer_revision,p_reason:trim(requestReason),...(selectedTarget.international?{p_journey_ref:trim(journey)}:{})});
   if(!validTransfer(next,office)||next.side!=='source'||next.parcel_id!==focusedParcel.id||next.target_site_id!==target||next.state!=='requested')throw Error();
   if(!mounted.current)return;
   setRequestReason('');setJourney('');setNotice('Demande enregistrée. Le bureau de départ doit encore scanner le colis pour l’expédier.');
   recheck(n=>n+1);onChanged?.();
  }catch(e){if(mounted.current){setError(errorText(e));setAvailable(null);}}
  finally{mutation.current=false;if(mounted.current)setPending(false);}
 }
 function mayAct(item,action){
  return validTransfer(item,office)&&(driver?
   item.side==='carrier'&&item.state==='awaiting_pickup'&&action==='collect':
   actor.role==='agency'&&(item.side==='source'&&(
    item.state==='requested'&&action==='dispatch'||pendingStates.includes(item.state)&&item.state!=='dispatched'&&action==='cancel'&&canRequest)||
    item.side==='target'&&item.state==='dispatched'&&action==='receive'));
 }
 async function start(item,action){
  if(pending||mutation.current||!mayAct(item,action))return;
  const call=++epoch.current;
  setSelected({item,action});setProblem('');setTicket(null);setFleet(null);setStorage('');setReserve('');setProfile('');setVehicle('');setCancelReason('');
  setPhase(action==='receive'?'setup':action==='cancel'?'cancel':'camera');
  retryCamera(n=>n+1);
  if(action!=='receive')return;
  try{
   const r=await cloudRPC('cp_office_transfer_receiving_options',{p_transfer_id:item.id});
   if(typeof r?.configured!=='boolean'||!Array.isArray(r.reserves)||r.reserves.some(v=>!isID(v.id)||!validText(v.name))||
    !Array.isArray(r.profiles)||r.profiles.some(f=>!isID(f.id)||!Array.isArray(f.vehicles)||f.vehicles.some(v=>!isID(v.id)||!validText(v.identifier))))throw Error();
   if(call===epoch.current&&mounted.current)setFleet(r);
  }catch(e){if(call===epoch.current&&mounted.current)setProblem(e?.code?errorText(e):'Impossible de charger les transporteurs du bureau.');}
 }
 const activeProfile=fleet?.profiles.find(p=>p.id===profile),activeReserve=fleet?.reserves.find(r=>r.id===reserve);
 const canReceive=(fleet?.configured?activeReserve:trim(storage).length>0)&&activeProfile&&(!vehicle||activeProfile.vehicles.some(v=>v.id===vehicle));
 async function scan(_value,id){
  const active=selected;
  if(!active||!mayAct(active.item,active.action)||phase!=='camera'||pending||mutation.current)return;
  if(!isID(id)||String(id).toLowerCase()!==active.item.parcel_id.toLowerCase()){
   setProblem('Ce QR ne correspond pas au colis de ce transfert.');retryCamera(n=>n+1);return;
  }
  mutation.current=true;setPending(true);setProblem('');
  const call=epoch.current;
  try{
   const proof=await cloudRPC('cp_scan_office_transfer',{p_transfer_id:active.item.id,p_action:active.action,p_scanned_parcel:id});
   const lifetime=Date.parse(proof?.expires_at)-Date.now();
   if(!isID(proof?.scan_ticket)||proof.revision!==active.item.revision||!Number.isFinite(lifetime)||lifetime<=0||lifetime>180000)throw Error();
   if(call===epoch.current&&mounted.current){setTicket(proof);setPhase('review');}
  }catch(e){if(call===epoch.current&&mounted.current){setProblem(errorText(e));retryCamera(n=>n+1);}}
  finally{mutation.current=false;if(call===epoch.current&&mounted.current)setPending(false);}
 }
 async function confirmAction(){
  const active=selected;
  if(!active||!mayAct(active.item,active.action)||pending||mutation.current)return;
  const {item,action}=active;
  if(action==='cancel'?phase!=='cancel'||trim(cancelReason).length<3:
   phase!=='review'||!ticket||Date.parse(ticket.expires_at)<=Date.now()||action==='receive'&&!canReceive)return;
  mutation.current=true;setPending(true);setProblem('');setNotice('');
  const call=epoch.current;
  try{
   const next=await cloudRPC('cp_act_office_transfer',{p_transfer_id:item.id,p_expected_revision:item.revision,p_action:action,
    ...(action==='cancel'?{p_reason:trim(cancelReason)}:{p_scan_ticket:ticket.scan_ticket}),
    ...(action==='receive'?{...(fleet.configured?{p_reserve_id:reserve}:{p_storage_location:trim(storage)}),p_profile_id:profile,p_vehicle_id:vehicle||null}:{})});
   const expected={dispatch:item.international?'awaiting_pickup':'dispatched',collect:'dispatched',receive:'received',cancel:'cancelled'}[action];
   if(!validTransfer(next,office)||next.id!==item.id||next.parcel_id!==item.parcel_id||next.state!==expected||next.revision!==item.revision+1)throw Error();
   if(call!==epoch.current||!mounted.current)return;
   clearAction();
   setNotice(action==='dispatch'?(item.international?'Remise préparée. Le conducteur doit maintenant scanner le colis.':'Expédition confirmée. La réception reste à valider au bureau destinataire.'):
    action==='collect'?'Prise en charge confirmée. Le bureau destinataire scannera le colis à l’arrivée.':
    action==='receive'?'Réception confirmée. Le colis figure maintenant dans les colis de ce bureau.':'Demande annulée. Le colis reste dans son bureau de départ.');
   recheck(n=>n+1);onChanged?.();
  }catch(e){
   if(call===epoch.current&&mounted.current){setTicket(null);setPhase('blocked');setProblem(errorText(e));}
  }finally{mutation.current=false;if(mounted.current)setPending(false);}
 }
 function refresh(){if(!pending){setNotice('');recheck(n=>n+1);}}
 const focus=isID(focusedParcel?.id)?focusedParcel:null;
 const action=selected?.action;
 const explanation='Un transfert déplace le colis physiquement. Il ne change pas le bureau d’arrivée prévu pour le client.';
 return <section className="cp-transfer-desk flow" aria-label={tx('Transferts entre bureaux')}>
  <div className="cp-transfer-bar">
   <button type="button" className="btn secondary" disabled={pending} onClick={onBack}><ArrowLeft size={18} aria-hidden="true"/>{tx(driver?'Retour au scanner':'Retour aux colis')}</button>
   <button type="button" className="btn secondary" disabled={pending} onClick={refresh}><RefreshCw size={17} aria-hidden="true"/>{tx('Actualiser les transferts')}</button>
   <button type="button" className="btn secondary" disabled={pending} aria-pressed={history} onClick={()=>{setNotice('');setHistory(value=>!value);}}>{tx('Historique des transferts')}</button>
  </div>
  <p>{tx(driver?'Scannez uniquement les colis qui vous sont remis pour un transfert.':explanation)}</p>
  {!driver&&<small>{tx('Pour livrer au bureau prévu sur le bon de dépôt, utilisez le transport habituel.')}</small>}
  {notice&&<p role="status" className="cp-transfer-note">{tx(notice)}</p>}
  {error&&<p role="alert" className="cp-transfer-note">{tx(error)}</p>}
  {!history&&canRequest&&focus&&<section className="cp-transfer-box" aria-label={tx('Demander un transfert')}>
   <h2>{tx('Demander un transfert')}</h2>
   <bdi>{focus.tracking_number}</bdi>
   {!available&&!error&&<p role="status">{tx('Recherche des bureaux possibles…')}</p>}
   {available?.unavailable&&<p role="alert">{tx('Impossible de vérifier ce colis. Actualisez les transferts.')}</p>}
   {available?.transfer&&pendingStates.includes(available.transfer.state)&&<p>{tx('Ce colis a déjà un transfert en cours.')}</p>}
   {available&&!available.unavailable&&!available.transfer&&!available.eligible&&<>
    <p>{tx(blockedReasons[available.blocked]||'Ce colis ne peut pas être transféré dans son état actuel.')}</p>
    {available.blocked==='no_target'&&<small>{tx('Vérifiez le pays de chaque bureau. Le bureau qui reçoit doit avoir un employé actif et une fiche transporteur.')}</small>}
   </>}
   {available?.eligible&&!available.transfer&&(available.targets.length?<form className="flow" onSubmit={request}>
    <label className="field">{tx('Bureau qui recevra le colis')}<select aria-label={tx('Bureau qui recevra le colis')} value={target} onChange={e=>{setTarget(e.target.value);setJourney('');}} required disabled={pending}>
     <option value="">{tx('Choisir un bureau')}</option>{available.targets.map(site=><option key={site.id} value={site.id} disabled={site.available===false}>{site.name}{site.international?' · '+tx('International'):''}{site.available===false?' · '+tx('Conducteur et véhicule requis'):''}</option>)}
    </select></label>
    {selectedTarget?.international&&<>
     <label className="field">{tx('Référence du transport')}<input value={journey} onChange={e=>setJourney(e.target.value)} minLength={3} maxLength={80} required disabled={pending}/></label>
     <small>{tx('Utilisez la référence du document de transport, sans nom ni coordonnées. Le conducteur associé au colis devra confirmer la prise en charge.')}</small>
    </>}
    {available.targets.some(site=>site.available===false)&&<small>{tx(blockedReasons.transfer_transport_required)}</small>}
    <label className="field">{tx('Motif du transfert')}<input value={requestReason} onChange={e=>setRequestReason(e.target.value)} minLength={3} maxLength={120} required disabled={pending}/></label>
    <button className="btn primary" disabled={pending||!selectedTarget||selectedTarget.international&&!validJourney||trim(requestReason).length<3}>{tx('Enregistrer la demande')}</button>
   </form>:<p>{tx('Aucun bureau intermédiaire ne peut recevoir ce transfert.')}</p>)}
  </section>}
  {!list&&!error&&<p role="status">{tx('Chargement des transferts…')}</p>}
  {truncated&&<p role="status" className="cp-transfer-note">{tx('Seuls les 100 transferts les plus récents de cette liste sont affichés.')}</p>}
  {list&&(history?['closed']:pendingStates).map(state=>{
   const rows=state==='closed'?list:list.filter(item=>item.state===state);
   const name=state==='closed'?'Transferts terminés':state==='requested'?'Demandes en attente':state==='awaiting_pickup'?'Prêts pour le conducteur':'Colis en route';
   if(driver&&state==='requested')return null;
   return <section className="cp-transfer-box" key={state} aria-label={tx(name)}>
    <h2>{tx(name)} <small>{rows.length}</small></h2>
    {!rows.length?<p>{tx('Aucun transfert dans cette liste.')}</p>:<ul className="cp-transfer-list">
     {rows.map(item=><TransferRow key={item.id} {...{item}} admin={canRequest} busy={pending} onAction={start}/>)}
    </ul>}
   </section>;
  })}
  {selected&&<Dialog title={tx(titles[action])} close={closeAction} className="cp-transfer-dialog">
   <div className="body flow" aria-busy={pending}>
    <p className="cp-transfer-note"><bdi>{selected.item.tracking_number}</bdi> · <bdi>{selected.item.source_name}</bdi> → <bdi>{selected.item.target_name}</bdi></p>
    {problem&&<p role="alert">{tx(problem)}</p>}
    {phase==='setup'&&<div className="flow">
     <p>{tx('Choisissez où ranger le colis et la fiche transporteur pour la suite. Associez ensuite le compte de scan depuis la fiche du colis, si nécessaire.')}</p>
     {!fleet&&!problem&&<p role="status">{tx('Chargement des fiches…')}</p>}
     {fleet&&!fleet.profiles.length&&<>
      <p>{tx('Aucune fiche transporteur disponible dans ce bureau. Faites-en préparer une avant de réceptionner le colis.')}</p>
      {canRequest&&onTransport&&<button type="button" className="btn secondary" onClick={()=>{clearAction();onTransport();}}>{tx('Ouvrir les fiches transporteurs')}</button>}
     </>}
     {fleet?.profiles.length>0&&<>
      {fleet.configured?<label className="field">{tx('Réserve au bureau destinataire')}<select aria-label={tx('Réserve au bureau destinataire')} value={reserve} onChange={e=>setReserve(e.target.value)}>
       <option value="">{tx('Choisir une réserve')}</option>{fleet.reserves.map(r=><option key={r.id} value={r.id}>{r.name}</option>)}
      </select></label>:<label className="field">{tx('Réserve au bureau destinataire')}<input value={storage} onChange={e=>setStorage(e.target.value)} maxLength={80}/></label>}
      {fleet.configured&&!fleet.reserves.length&&<p>{tx('Aucune réserve n’est disponible. Demandez à un responsable de configurer ce bureau.')}</p>}
      <label className="field">{tx('Fiche transporteur')}<select aria-label={tx('Fiche transporteur')} value={profile} onChange={e=>{setProfile(e.target.value);setVehicle('');}}>
       <option value="">{tx('Choisir un transporteur')}</option>{fleet.profiles.map(p=><option key={p.id} value={p.id}>{[p.company,[p.first_name,p.last_name].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</option>)}
      </select></label>
      {activeProfile&&<label className="field">{tx('Véhicule (facultatif)')}<select aria-label={tx('Véhicule (facultatif)')} value={vehicle} onChange={e=>setVehicle(e.target.value)}>
       <option value="">{tx('Aucun véhicule pour le moment')}</option>{activeProfile.vehicles.map(v=><option key={v.id} value={v.id}>{v.identifier}{v.label?' · '+v.label:''}</option>)}
      </select></label>}
      <button type="button" className="btn primary" disabled={!canReceive||pending} onClick={()=>{setProblem('');setPhase('camera');}}><QrCode size={18} aria-hidden="true"/>{tx('Scanner pour réceptionner')}</button>
     </>}
    </div>}
    {phase==='camera'&&(!pending?<Scanner key={attempt} connected cameraOnly onRead={scan}/>:<p role="status">{tx('Vérification du scan…')}</p>)}
    {phase==='review'&&ticket&&<>
     <p role="status">{tx('QR vérifié. Confirmez uniquement si le colis est bien remis ou reçu physiquement.')}</p>
     {action==='dispatch'&&selected.item.international&&<p>{tx('Ce scan prépare la remise. Le conducteur doit scanner à son tour avant de partir.')}</p>}
     {action==='collect'&&<p>{tx('Confirmez uniquement après avoir chargé le colis dans le véhicule indiqué.')}</p>}
     {action==='receive'&&<p><MapPin size={16} aria-hidden="true"/> {tx('Réserve au bureau destinataire')} : <bdi>{activeReserve?.name||trim(storage)}</bdi></p>}
     <button type="button" className="btn primary" disabled={pending} onClick={confirmAction}>{tx(action==='dispatch'?(selected.item.international?'Confirmer la préparation':'Confirmer l’expédition'):action==='collect'?'Confirmer la prise en charge':'Confirmer la réception')}</button>
    </>}
    {phase==='cancel'&&<>
     <p>{tx('N’annulez que si le colis est encore dans son bureau de départ.')}</p>
     <label className="field">{tx('Motif de l’annulation')}<input value={cancelReason} onChange={e=>setCancelReason(e.target.value)} minLength={3} maxLength={120} disabled={pending}/></label>
     <button type="button" className="btn danger" disabled={pending||trim(cancelReason).length<3} onClick={confirmAction}>{tx('Confirmer l’annulation du transfert')}</button>
    </>}
    {phase==='blocked'&&<button type="button" className="btn secondary" onClick={()=>{clearAction();refresh();}}>{tx('Actualiser les transferts')}</button>}
    <button type="button" className="btn text" disabled={pending} onClick={closeAction}>{tx('Fermer')}</button>
   </div>
  </Dialog>}
 </section>;
}
