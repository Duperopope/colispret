import {useEffect,useState} from 'react';
import {cloudRPC} from './cloud';
import {useTeamText} from './TeamLanguage';

export function PickupPolicy({office}) {
 const tx=useTeamText();
 const [open,setOpen]=useState(false),[state,setState]=useState(null),[confirmed,confirm]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[attempt,retry]=useState(0);
 useEffect(()=>{
  if(!open)return;
  let live=true;
  setState(null);setBusy(true);setError('');confirm(false);
  cloudRPC('cp_pickup_policy_v1',{p_site:office.id}).then(result=>{
   if(live)setState(result);
  }).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setBusy(false);});
  return()=>{live=false;};
 },[open,office.id,attempt]);
 if(office.kind==='depot')return null;
 async function apply(){
  if(!state||!confirmed||busy)return;
  setBusy(true);setError('');
  try{
   const next=await cloudRPC('cp_configure_pickup_v1',{p_site:office.id,p_required:!state.required,p_expected_revision:state.revision});
   if(next?.required!==!state.required||typeof next.revision!=='string')throw Error('Le réglage n’a pas été confirmé. Rechargez avant de réessayer.');
   setState(next);
  }catch(e){setError(e.message);setState(null);}
  finally{confirm(false);setBusy(false);}
 }
 return <section className="cp-setup flow" aria-label={tx('Remise à deux comptes')}>
  <button type="button" className="btn secondary" disabled={busy} aria-expanded={open} onClick={()=>setOpen(!open)}>{tx('Remise à deux comptes')}</button>
  {open&&<>
   <h4>{office.name}</h4>
   {busy&&<p role="status">{tx('Communication avec le serveur…')}</p>}
   {error&&<p role="alert">{tx(error)}</p>}
   {!busy&&error&&<button type="button" className="btn secondary" onClick={()=>retry(i=>i+1)}>{tx('Recharger le réglage')}</button>}
   {state&&<>
    <p role="status">{tx(state.required?'Double confirmation active':'Double confirmation inactive')}</p>
    <p>{tx(state.required?'La désactivation rétablit l’enlèvement habituel pour les prochains scans de ce bureau. L’historique ne change pas.':'Avant d’activer : mettez l’application à jour et testez les appareils du bureau et des conducteurs. Une ancienne version ne pourra pas confirmer la remise.')}</p>
    <label className="check"><input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>confirm(e.target.checked)}/>{tx(state.required?'Je confirme la désactivation pour ce bureau.':'Les appareils sont prêts. Je confirme l’activation pour ce bureau.')}</label>
    <button type="button" className="btn primary" disabled={!confirmed||busy} onClick={apply}>{tx(state.required?'Désactiver la double confirmation':'Activer la double confirmation')}</button>
   </>}
  </>}
 </section>;
}
