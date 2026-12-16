import {useCallback,useEffect,useId,useRef,useState} from 'react';
import {enrollmentView,otpCode,totpFactors} from './admin-mfa.js';
import * as cloud from './cloud.js';
import './admin-mfa.css';

export function AdminMfa({onVerified}){
 return <AdminMfaView onVerified={onVerified} list={cloud.listMfaFactors} enroll={cloud.enrollMfaFactor}
  verify={cloud.verifyMfaFactor} remove={cloud.removeMfaFactor}/>;
}

export function AdminMfaView({onVerified,list,enroll,verify,remove}){
 const heading=useId(), codeId=useId(), selectId=useId(), codeRef=useRef(null), active=useRef(0);
 const [factors,setFactors]=useState(null), [factor,setFactor]=useState(''), [setup,setSetup]=useState(null);
 const [busy,setBusy]=useState('list'), [error,setError]=useState(''), [code,setCode]=useState(''), [accepted,setAccepted]=useState(false);
 const load=useCallback(async generation=>{
  setBusy('list');setError('');
  try{
   const next=totpFactors(await list());
   if(generation!==active.current)return;
   setFactors(next);setFactor(next.find(item=>item.status==='verified')?.id||'');
  }catch{if(generation===active.current)setError('Impossible de vérifier la configuration. Réessayez.');}
  finally{if(generation===active.current)setBusy('');}
 },[list]);
 useEffect(()=>{void load(++active.current);return ()=>{active.current++;};},[load]);
 async function start(){
  if(busy)return;
  const generation=active.current;
  setBusy('setup');setError('');setCode('');
  try{
   const current=totpFactors(await list());
   if(generation!==active.current)return;
   const verified=current.find(item=>item.status==='verified');
   if(verified){setFactors(current);setFactor(verified.id);return;}
   // Supprimer uniquement les préparations inachevées, après le clic de reprise.
   for(const f of current.filter(item=>item.status==='unverified')){
    if(generation!==active.current)return;
    await remove(f.id);
   }
   if(generation!==active.current)return;
   const data=await enrollmentView(await enroll());
   if(generation===active.current)setSetup(data);
  }catch{
   if(generation===active.current){
    // Recharger à la prochaine tentative : l’inscription peut avoir abouti malgré une erreur d’affichage.
    setFactors(null);
    setError('Impossible de préparer la double vérification. Vérifiez la connexion, puis réessayez.');
   }
  }finally{if(generation===active.current)setBusy('');}
 }
 async function submit(event){
  event.preventDefault();
  const id=setup?.id||factor;
  if(busy||!id||code.length!==6)return;
  const generation=active.current;
  setBusy('verify');setError('');
  try{
   await verify(id,code);
  }catch{
   if(generation===active.current){
    setError('Vérification impossible. Entrez le nouveau code à 6 chiffres de votre application, puis réessayez.');
    setCode('');setBusy('');requestAnimationFrame(()=>codeRef.current?.focus());
   }
   return;
  }
  if(generation!==active.current)return;
  setCode('');setSetup(null);setAccepted(true);
  try{await onVerified();}
  catch{if(generation===active.current)setError('Code accepté, mais accès indisponible. Rechargez la page pour continuer.');}
  finally{if(generation===active.current)setBusy('');}
 }
 const verified=factors?.filter(f=>f.status==='verified')??[], unfinished=factors?.some(f=>f.status==='unverified');
 return <section className="cp-admin-mfa box" aria-labelledby={heading}>
  <h2 id={heading}>Double vérification administrateur</h2>
  {accepted&&!error&&<p role="status">Code accepté. Ouverture de l’espace…</p>}
  {!accepted&&!factors&&<>{busy==='list'?<p role="status">Vérification de la configuration…</p>:
    !busy&&<button type="button" className="btn secondary" onClick={()=>void load(active.current)}>Réessayer</button>}</>}
  {!accepted&&factors&&!verified.length&&!setup&&<>
   <p>{unfinished?'Une configuration est restée inachevée. Reprenez-la pour obtenir un nouveau QR code.':'Protégez cet accès avec une application d’authentification sur votre téléphone.'}</p>
   <button type="button" className="btn primary" disabled={!!busy} onClick={start}>
    {busy==='setup'?'Préparation…':unfinished?'Reprendre la configuration':'Configurer mon application'}
   </button>
  </>}
  {setup&&<>
   <p>Dans votre application d’authentification, ajoutez un compte et scannez ce QR code. Ne le partagez pas.</p>
   <img src={setup.image} width="240" height="240" alt="QR code de configuration pour l’application d’authentification"/>
   <details><summary>Je ne peux pas scanner le QR code</summary>
    <p>Ajoutez un compte en mode manuel. Choisissez un code basé sur l’heure et saisissez cette clé sans espaces.</p>
    <code className="cp-mfa-key" dir="ltr">{setup.secret}</code>
   </details>
  </>}
  {!accepted&&(setup||verified.length>0)&&<form onSubmit={submit}>
   {verified.length>1&&<label htmlFor={selectId}>Application enregistrée
    <select id={selectId} value={factor} disabled={!!busy} onChange={event=>{setFactor(event.target.value);setCode('');setError('');}}>
     {verified.map((item,i)=><option value={item.id} key={item.id}>{item.friendly_name||'Compte '+(i+1)}</option>)}
    </select>
   </label>}
   <label htmlFor={codeId}>Code à 6 chiffres de l’application</label>
   <input ref={codeRef} id={codeId} dir="ltr" inputMode="numeric" autoComplete="one-time-code"
    type="text" required pattern="[0-9]{6}" value={code} disabled={!!busy} onChange={event=>setCode(otpCode(event.target.value))}/>
   <button type="submit" className="btn primary" disabled={!!busy||code.length!==6}>{busy==='verify'?'Vérification…':'Valider le code'}</button>
  </form>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
