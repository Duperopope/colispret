import {useTeamText} from './TeamLanguage';
import {useCallback,useEffect,useId,useRef,useState} from 'react';
import {enrollmentView,otpCode,totpFactors} from './admin-mfa.js';
import * as cloud from './cloud.js';
import './admin-mfa.css';

export function AdminMfa({onVerified,loginFactors}){
 return <AdminMfaView onVerified={onVerified} loginFactors={loginFactors} list={cloud.listMfaFactors} enroll={cloud.enrollMfaFactor}
  verify={cloud.verifyMfaFactor} remove={cloud.removeMfaFactor}/>;
}

export function AdminMfaView({onVerified,list,enroll,verify,remove,loginFactors}){
 const tx=useTeamText();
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
 useEffect(()=>{
  const generation=++active.current;
  if(loginFactors){
   const next=totpFactors(loginFactors).filter(item=>item.status==='verified');
   setFactors(next);setFactor(next[0]?.id||'');setBusy('');
   requestAnimationFrame(()=>codeRef.current?.focus());
  }else void load(generation);
  return ()=>{active.current++;};
 },[load,loginFactors]);
 async function start(){
  if(busy||loginFactors)return;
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
    setError('Le code n’a pas pu être vérifié. Ouvrez le compte ColisPrêt dans votre application, attendez le nouveau code à 6 chiffres, puis réessayez ici.');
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
  <h2 id={heading}>{tx("Double vérification administrateur")}</h2>
  {accepted&&!error&&<p role="status">{tx("Code accepté. Ouverture de l’espace…")}</p>}
  {!accepted&&!factors&&<>{busy==='list'?<p role="status">{tx("Vérification de la configuration…")}</p>:
    !busy&&<button type="button" className="btn secondary" onClick={()=>void load(active.current)}>{tx("Réessayer")}</button>}</>}
  {!accepted&&factors&&!verified.length&&!setup&&!loginFactors&&<>
   <p>{tx("Configurez votre application d’authentification une seule fois. Ensuite, il suffira de saisir son code à chaque nouvelle connexion à l’espace administrateur.")}</p>
   <ol className="cp-mfa-steps">
    <li><strong>{tx("Sur votre téléphone")}</strong>{tx(", ouvrez une application d’authentification, par exemple Google Authenticator ou Microsoft Authenticator.")}</li>
    <li><strong>{tx("Sur cette page")}</strong>{tx(", lancez la configuration. Dans l’application du téléphone, ajoutez un compte en scannant le QR code qui s’affiche.")}</li>
    <li><strong>{tx("Revenez sur cette page")}</strong>{' '+tx("et entrez les 6 chiffres affichés dans l’application du téléphone. Vous ne recevrez ni SMS ni e-mail pour cette étape.")}</li>
   </ol>
   {unfinished&&<p>{tx("Une configuration est restée inachevée. Reprenez-la pour obtenir un nouveau QR code.")}</p>}
   <button type="button" className="btn primary" disabled={!!busy} onClick={start}>
    {busy==='setup'?tx("Préparation…"):unfinished?tx("Reprendre la configuration"):tx("Configurer mon application")}
   </button>
  </>}
  {setup&&<>
   <p><strong>{tx("2. Ajoutez le compte sur votre téléphone.")}</strong>{' '+tx("Dans votre application d’authentification, choisissez « Ajouter un compte » ou « + », puis scannez ce QR code. Ne le partagez pas.")}</p>
   <img src={setup.image} width="240" height="240" alt="QR code de configuration pour l’application d’authentification"/>
   <details><summary>{tx("Je ne peux pas scanner le QR code")}</summary>
    <p>{tx("Si vous êtes sur le même téléphone, choisissez « Saisir une clé » dans l’application d’authentification. Nommez le compte « ColisPrêt », choisissez le type « Basé sur l’heure » et saisissez cette clé sans espaces. Gardez cette clé privée.")}</p>
    <code className="cp-mfa-key" dir="ltr">{setup.secret}</code>
   </details>
  </>}
  {!accepted&&!setup&&verified.length>0&&<p>{tx("Ouvrez le compte ColisPrêt dans votre application d’authentification et saisissez ici son code actuel. Il ne vous sera pas envoyé par SMS ou par e-mail.")}</p>}
  {!accepted&&(setup||verified.length>0)&&<form onSubmit={submit}>
   {setup&&<p><strong>{tx("3. Saisissez ici le code affiché sur votre téléphone.")}</strong></p>}
   {verified.length>1&&<label htmlFor={selectId}>{tx("Application enregistrée")}<select id={selectId} value={factor} disabled={!!busy} onChange={event=>{setFactor(event.target.value);setCode('');setError('');}}>
     {verified.map((item,i)=><option value={item.id} key={item.id}>{item.friendly_name||'Compte '+(i+1)}</option>)}
    </select>
   </label>}
   <label htmlFor={codeId}>{tx("Code à 6 chiffres de l’application")}</label>
   <input ref={codeRef} id={codeId} dir="ltr" inputMode="numeric" autoComplete="one-time-code"
    type="text" required pattern="[0-9]{6}" value={code} disabled={!!busy} onChange={event=>setCode(otpCode(event.target.value))}/>
   <button type="submit" className="btn primary" disabled={!!busy||code.length!==6}>{busy==='verify'?tx("Vérification…"):tx("Valider le code")}</button>
  </form>}
  {error&&<p role="alert">{tx(error)}</p>}
 </section>;
}
