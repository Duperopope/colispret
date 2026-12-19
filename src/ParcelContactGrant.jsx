import {useState} from 'react';
import {ShieldCheck} from 'lucide-react';
import {useTeamText} from './TeamLanguage';
import {cloudRPC} from './cloud.js';

export function ParcelContactGrant({account,disabled}){
 const tx=useTeamText();
 const [value,setValue]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(false),[saved,setSaved]=useState(false);
 const [pending,setPending]=useState(false);
 async function manage(update){
  if(disabled||busy)return;
  setBusy(true);setError(false);setSaved(false);
  try{
   const next=await cloudRPC(update?'cp_admin_set_parcel_contact_permission':'cp_admin_parcel_contact_permission',{
    p_user_id:account.user_id,
    ...(update?{p_site_id:value.site_id,p_enabled:pending,p_expected:value.correct_contacts}:{})
   });
   if(typeof next?.correct_contacts!=='boolean'||next.site_id!==account.site_id||update&&next.correct_contacts!==pending)throw Error();
   setValue(next);setPending(next.correct_contacts);setSaved(update);
  }catch{setValue(null);setError(true);}
  finally{setBusy(false);}
 }
 return <div className="cp-person-permissions" role="group" aria-label={tx('Droits sur les colis')}>
  <strong><ShieldCheck size={17} aria-hidden="true"/> {tx('Droits sur les colis')}</strong>
  <small>{tx('Ce réglage concerne uniquement les brouillons de ce bureau. Il ne donne aucun droit administrateur.')}</small>
  {value===null?<button className="btn secondary" type="button" disabled={disabled||busy} onClick={()=>manage(false)}>{tx(error?'Revérifier les droits':'Voir les droits sur les colis')}</button>:
   <>
    <label><input type="checkbox" checked={pending} disabled={disabled||busy} onChange={event=>{setPending(event.target.checked);setSaved(false);}}/>{' '+tx('Autoriser la correction des coordonnées')}</label>
    <button className="btn secondary" type="button" disabled={disabled||busy||pending===value.correct_contacts} onClick={()=>manage(true)}>{tx('Enregistrer les droits sur les colis')}</button>
   </>}
  {saved&&<p role="status">{tx('Droits sur les colis enregistrés.')}</p>}
  {error&&<p role="alert">{tx('Droits non confirmés. Revérifiez le compte et le bureau avant de réessayer.')}</p>}
 </div>;
}
