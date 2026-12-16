import {useState} from 'react';
import {Dialog,download} from './common';
import {exportHandoff,openHandoff,mergeHandoff,MAX_HANDOFF_BYTES} from './handoff';

export function Handoff({parcel,state,save,open,close,notify}){
 const [password,setPassword]=useState(''),[file,setFile]=useState(null),[candidate,setCandidate]=useState(null),[busy,wait]=useState(false),[error,fail]=useState('');
 async function run(fn){if(busy)return;wait(true);fail('');try{await fn()}catch(e){fail(e.message)}finally{wait(false)}}
 function submit(e){
  e.preventDefault();
  run(async()=>{
   if(parcel){
    const value=await exportHandoff(parcel,password);
    await download('colispret-transfert-'+parcel.id+'.json',value);notify('Téléchargement du transfert chiffré demandé.');close();
   }else{
    if(!file||file.size>MAX_HANDOFF_BYTES)throw Error('Sélectionnez un fichier de transfert de 256 Kio maximum.');
    setCandidate(await openHandoff(await file.text(),password));setPassword('');
   }
  });
 }
 return <Dialog title={parcel?'Exporter ce colis':'Importer un colis'} close={()=>{if(!busy)close()}}>
 <div className="body flow">
 <p>Ce transfert chiffré contient un seul colis et son historique. Il ne contient pas les photos ni les signatures. Transmettez le mot de passe par un autre canal.</p>
 <p className="hint">Les appareils ne se synchronisent pas. Une seule équipe doit faire avancer le colis à la fois, puis transmettre sa version à l’équipe suivante.</p>
 {!candidate?<form className="flow" onSubmit={submit}>
 {!parcel&&<label className="field"><span>Fichier de transfert</span><input type="file" accept=".json,application/json" required disabled={busy} onChange={e=>setFile(e.target.files?.[0]||null)}/></label>}
 <label className="field"><span>Mot de passe (12 caractères minimum)</span><input type="password" autoComplete={parcel?'new-password':'off'} required minLength={12} maxLength={1024} value={password} onChange={e=>setPassword(e.target.value)}/></label>
 <button className="btn primary" disabled={busy}>{parcel?'Télécharger le transfert chiffré':'Vérifier le transfert'}</button>
 </form>:<>
 <p><strong>{candidate.ref}</strong> · {candidate.recipient.city} · {candidate.events.length} étapes</p>
 <button className="btn primary" disabled={busy} onClick={()=>run(async()=>{
  const next=mergeHandoff(state,candidate);
  if(next)await save(next);
  notify(next?'Colis importé.':'Ce colis est déjà à jour sur cet appareil.');
  open({type:'parcel',id:candidate.id});
 })}>Importer sans remplacer mes autres colis</button>
 </>}
 {error&&<p role="alert">{error}</p>}
 </div></Dialog>;
}
