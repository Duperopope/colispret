import {useState} from 'react';
import {ScanLine} from 'lucide-react';
import {advanceParcel,nextStage,stages} from './workflow.js';
import {operatorHint,roleForStage} from './operators.js';
import {DeliveryProof,ProofReader} from './DeliveryProof.jsx';
import {statuses,statusLabel} from './common.jsx';

const action = {
  received:'Confirmer la réception', labelled:'Étiquette apposée', stored:'Confirmer le stockage',
  collected:'Confirmer l’enlèvement', transit:'En route vers la destination',
  depot:'Confirmer l’arrivée au dépôt', delivered:'Confirmer la remise au destinataire'
};
const team = {agency:'Tata Golden',carrier:'Transporteur',depot:'Agent du dépôt'};
const places = {stored:'Zone de stockage',depot:'Point de dépôt à destination'};
const dateFormat = new Intl.DateTimeFormat('fr-FR',{dateStyle:'short',timeStyle:'medium'});

function Step({parcel,status,save,state,open,scannedId}) {
  const [actorId,setActor]=useState(''), [location,setPlace]=useState('');
  const [receiptGiven,check]=useState(false), [proof,setProof]=useState(null);
  const [error,setError]=useState(''), [busy,setBusy]=useState(false);
  const role=roleForStage(status);
  async function commit() {
    setError(''); setBusy(true);
    try {
      const updated=advanceParcel(parcel,{status,actorId,location,receiptGiven,scannedId,proof});
      await save({...state,parcels:state.parcels.map(p=>p.id===parcel.id?updated:p)});
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  if (status==='received' && !parcel.sender)
    return <p>Utilisez « Modifier » pour renseigner l’expéditeur avant de réceptionner ce colis.</p>;
  if (status==='collected' && scannedId!==parcel.id)
    return <>
      <p>Pour l’enlèvement, le transporteur doit scanner le QR de l’étiquette. La saisie manuelle ne valide pas cette étape.</p>
      <button type="button" className="btn primary" onClick={()=>open({type:'scan'})}><ScanLine/>Scanner pour l’enlèvement</button>
    </>;
  return <fieldset className="flow" disabled={busy}>
    {status==='collected' && <p role="status">QR du colis reconnu. Vérifiez le destinataire avant de confirmer.</p>}
    <label className="field">
      <span>Matricule · {team[role]}</span>
      <input value={actorId} onChange={e=>setActor(e.target.value)} maxLength={24}
        placeholder={operatorHint(role)} autoComplete="off" spellCheck={false} required/>
    </label>
    {places[status] && <label className="field"><span>{places[status]}</span>
      <input value={location} onChange={e=>setPlace(e.target.value)} maxLength={80} required/>
    </label>}
    {status==='received' && <>
      <p className="hint">Conditions générales en projet. Ne pas utiliser pour des envois réels.</p>
      <label className="check"><input type="checkbox" checked={receiptGiven} onChange={e=>check(e.target.checked)}/> J’ai vérifié le contenu et remis le bon à l’expéditeur.</label>
    </>}
    {status==='delivered' && <DeliveryProof shipmentId={parcel.id} onChange={setProof}/>}
    {error && <p role="alert">{error}</p>}
    <button type="button" className="btn primary" disabled={busy} onClick={commit}>{action[status]}</button>
    <p className="hint">Suivi sur cet appareil. Le matricule est déclaré, sans authentification.</p>
  </fieldset>;
}

export function Workflow(props) {
  const {parcel}=props;
  const status=nextStage(parcel), events=parcel.events || [];
  const proof=events.at(-1)?.proof;
  return <section className="flow section" aria-label="Suivi du colis">
    <p className="hint"><strong>Pilote Tata Golden :</strong> utilisez des données fictives. Les opérateurs ne sont pas authentifiés et les appareils ne se synchronisent pas automatiquement.</p>
    <div className="row" aria-live="polite">
      <strong>Suivi du colis</strong>{statusLabel(parcel.status)}
      {!!events.length && <span>{events.length} / {stages.length}</span>}
    </div>
    {!!events.length && <details>
      <summary>Historique des passages</summary>
      <ol>{events.map(e=><li key={e.status}>
        <strong>{statuses[e.status]}</strong>{e.location && ' · '+e.location}
        {e.scannedId && ' · QR lu'}{e.receiptGiven && ' · Bon remis'}
        <p><time dateTime={e.at}>{dateFormat.format(new Date(e.at))}</time> · {team[e.role]} · {e.actorId}</p>
      </li>)}</ol>
    </details>}
    {!events.length && !status && <p className="hint">Ancien envoi sans historique des passages.</p>}
    {status && <Step key={parcel.id+status} {...props} status={status}/>}
    {proof && <ProofReader key={proof.archiveSha256} proof={proof}/>}
  </section>;
}
