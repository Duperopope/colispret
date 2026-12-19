import {Dialog} from './common.jsx';
import {useTeamText} from './TeamLanguage';

export function ParcelScanAccount({assignment,busy,error,onClose,onCheck,onConfirm,onManage,onPick,onLink}){
 const tx=useTeamText(),replace=Boolean(assignment.fresh?.carrier_user_id);
 const current=assignment.current?.operator_id;
 return <Dialog title={tx('Compte de scan du colis')} close={onClose} className="cp-vehicle-dialog">
  <div className="body flow cp-vehicle-form" aria-busy={busy}>
   <small>{tx('La fiche transporteur décrit le transport. Le compte du conducteur lui permet de scanner ce colis.')}</small>
   {assignment.loading&&!error&&<p role="status">{tx('Recherche du compte conducteur…')}</p>}
   {current&&<p className="cp-vehicle-current"><span>{tx('Compte déjà associé :')}</span> <bdi>{current}</bdi></p>}
   {assignment.carrier&&!assignment.blocked&&<p className="cp-vehicle-current"><span>{tx('Compte lié à la fiche :')}</span> <bdi>{assignment.carrier.operator_id}</bdi></p>}
   {assignment.linkedNow&&<p role="status">{tx('Compte lié à la fiche. Confirmez maintenant pour ce colis.')}</p>}
   {Boolean(assignment.available?.length)&&<><label className="field">{tx('Compte conducteur existant')}
    <select aria-label={tx('Compte conducteur existant')} value={assignment.selected} onChange={event=>onPick(event.target.value)} disabled={busy}>
     <option value="">{tx('Choisir un compte')}</option>
     {assignment.available.map(c=><option key={c.user_id} value={c.user_id}>{c.name?c.name+' · ':''}{c.operator_id}</option>)}
    </select></label>
    <small>{tx('Le lien devient le choix par défaut des futurs colis de cette fiche. Les colis déjà créés ne changent pas.')}</small></>}
   {assignment.carrier&&!assignment.blocked&&replace&&<small>{tx('Le conducteur précédent n’aura plus accès à ce colis.')}</small>}
   {assignment.blocked&&<p className="cp-vehicle-hint" role="status">{tx(assignment.blocked)}</p>}
   {assignment.manage&&<small>{tx('Dans la fiche transporteur, lie un compte actif du bureau. Puis reviens sur ce colis pour confirmer.')}</small>}
   {error&&<p className="cp-vehicle-hint" role="alert">{tx(error)}</p>}
   <div className="cp-vehicle-actions">
    {Boolean(assignment.available?.length)&&<button type="button" className="btn primary" disabled={busy||!assignment.selected} onClick={onLink}>{tx('Lier à cette fiche')}</button>}
    {assignment.carrier&&!assignment.blocked&&!error&&<button type="button" className="btn primary" disabled={busy} onClick={onConfirm}>
     {tx(busy?'Enregistrement…':replace?'Confirmer le remplacement':'Confirmer l’association')}
    </button>}
    {assignment.manage&&<button type="button" className="btn primary" disabled={busy} onClick={onManage}>{tx('Ouvrir la fiche transporteur')}</button>}
    {error&&<button type="button" className="btn secondary" disabled={busy} onClick={onCheck}>{tx('Revérifier le compte')}</button>}
    <button type="button" className="btn secondary" disabled={busy} onClick={onClose}>{tx('Fermer')}</button>
   </div>
  </div>
 </Dialog>;
}
