import {RECEIPT_VERSION,knownReceiptVersion} from './receipt.js';
import {roleForStage,validateOperatorId} from './operators.js';
import {validProof} from './proof.js';

export const stages = Object.freeze(['received','labelled','stored','collected','transit','depot','delivered']);
const legacy = new Set(['draft','ready','sent','returned','delivered']);

function locationFor(status, location) {
  if (!['stored','depot'].includes(status)) return '';
  if (typeof location !== 'string' || !location.trim() || location.length > 80 || /[\u0000-\u001f\u007f]/.test(location))
    throw new Error('Précisez la zone de stockage ou le point de dépôt (80 caractères maximum).');
  return location.trim();
}

function makeEvent(parcel, {status, actorId, location, at, scannedId, receiptGiven, proof}) {
  const role = roleForStage(status);
  const event = {status, at, actorId:validateOperatorId(actorId, role), role, location:locationFor(status, location)};
  if (status === 'received') {
    if (!parcel.sender) throw new Error('Renseignez l’expéditeur du colis avant sa réception.');
    if (receiptGiven !== true) throw new Error('Confirmez la remise du bon et le contrôle du contenu.');
    event.receiptGiven = true;
    event.termsVersion = RECEIPT_VERSION;
  }
  if (status === 'collected') {
    if (!scannedId || scannedId !== parcel.id) throw new Error('Scannez le QR de ce colis pour confirmer son enlèvement.');
    event.scannedId = scannedId;
  }
  if (status === 'delivered') {
    if (!validProof(proof, parcel.id)) throw new Error('La preuve de remise complète est obligatoire.');
    event.proof = proof;
  }
  return event;
}

// Older local backups include only a manual status. Never invent custody records.
export function validateEvents(parcel) {
  if (!Object.hasOwn(parcel,'events') && legacy.has(parcel.status)) return [];
  const {events} = parcel;
  if (!Array.isArray(events) || events.length > stages.length ||
      Object.keys(events).length !== events.length || parcel.status !== (stages[events.length-1] ?? 'draft'))
    throw new Error('Historique incompatible avec le statut du colis.');
  let previous = Date.parse(parcel.createdAt);
  const timeline = [];
  for (const [index, raw] of events.entries()) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.status !== stages[index])
      throw new Error('Ordre des étapes de suivi invalide.');
    const time = typeof raw.at === 'string' ? Date.parse(raw.at) : NaN;
    if (!Number.isFinite(time) || new Date(time).toISOString() !== raw.at || time < previous)
      throw new Error('Horodatage du suivi invalide. Vérifiez la date de votre appareil.');
    previous = time;
    const event = makeEvent(parcel, raw);
    if (event.status === "received" && knownReceiptVersion(raw.termsVersion)) event.termsVersion = raw.termsVersion;
    if (Object.keys(raw).length !== Object.keys(event).length ||
        Object.keys(event).some(key=> !Object.hasOwn(raw,key) || event[key] !== raw[key]))
      throw new Error('Événement de suivi invalide.');
    timeline.push(event);
  }
  return timeline;
}

export function nextStage(parcel) {
  if (parcel.status === 'draft' || parcel.status === 'ready') return 'received';
  return parcel.events?.length ? stages[parcel.events.length] : undefined;
}

export function advanceParcel(parcel, input) {
  const events = validateEvents(parcel);
  const status = nextStage(parcel);
  if (!status || input.status !== status) throw new Error('Cette étape ne correspond pas au statut actuel du colis.');
  const event = makeEvent(parcel, {...input, at:new Date().toISOString()});
  const updated = {...parcel, status, events:[...events,event]};
  validateEvents(updated);
  return updated;
}
