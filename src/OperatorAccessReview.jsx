import {Dialog} from './common.jsx';
import {useTeamText} from './TeamLanguage';

export function OperatorAccessReview({account,edit,roleLabel,previousOffice,nextOffice,busy,onConfirm,onCancel}){
 const tx=useTeamText();
 return <Dialog title={tx('Appliquer les droits à ce compte ?')} close={()=>{if(!busy)onCancel();}}>
  <section className="body flow cp-operator-review">
   <strong dir="auto">{[account.first_name,account.last_name].filter(Boolean).join(' ')||account.operator_id}</strong>
   <div><small>{tx('Accès actuel')}</small><p>{tx(roleLabel[account.role])} · {previousOffice} · {tx(account.active?'Actif':'Inactif')}</p></div>
   <div><small>{tx('Nouvel accès')}</small><p>{tx(roleLabel[edit.role])} · {nextOffice} · {tx(edit.active?'Actif':'Inactif')}</p></div>
   <p>{tx('Le compte et son adresse e-mail restent les mêmes. Les accès précédents sont remplacés, sans ajouter de droit administrateur.')}</p>
   <div className="cp-account-actions">
    <button className="btn secondary" type="button" disabled={busy} onClick={onCancel}>{tx('Annuler')}</button>
    <button className="btn primary" type="button" disabled={busy} onClick={onConfirm}>{tx('Appliquer les droits')}</button>
   </div>
  </section>
 </Dialog>;
}
