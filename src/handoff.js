import {initialState} from './model.js';
import {encryptBackup,decryptBackup} from './store.js';

export const MAX_HANDOFF_BYTES=256*1024;
const format='colispret-transfert-v1';

export async function exportHandoff(parcel,password) {
 if(!parcel?.events?.length) throw Error('Enregistrez d’abord la réception du colis.');
 const encrypted=await encryptBackup({...initialState(),parcels:[{...parcel,clientId:''}]},password);
 const content=JSON.stringify({format,encrypted});
 if(new TextEncoder().encode(content).length>MAX_HANDOFF_BYTES) throw Error('Le transfert est trop volumineux.');
 return content;
}
export async function openHandoff(content,password) {
 if(typeof content!=='string'||new TextEncoder().encode(content).length>MAX_HANDOFF_BYTES) throw Error('Fichier de transfert invalide ou trop volumineux.');
 let doc;
 try{doc=JSON.parse(content)}catch{throw Error('Fichier de transfert illisible.')}
 if(!doc||typeof doc!=='object'||Object.keys(doc).length!==2||doc.format!==format||typeof doc.encrypted!=='string') throw Error('Ce fichier n’est pas un transfert ColisPrêt.');
 const state=await decryptBackup(doc.encrypted,password);
 if(state.parcels.length!==1||state.clients.length!==0||!state.parcels[0].events?.length||state.parcels[0].clientId) throw Error('Transfert de colis invalide.');
 return state.parcels[0];
}
function payload(parcel) {
 const {events,status,clientId,...fields}=parcel;
 return JSON.stringify(fields);
}
function equalEvent(a,b) { return JSON.stringify(a)===JSON.stringify(b); }
export function mergeHandoff(state,received) {
 const current=state.parcels.find(p=>p.id===received.id);
 if(!current)return {...state,parcels:[received,...state.parcels]};
 if(!current.events?.length||payload(current)!==payload(received)||current.events.some((event,i)=>i<received.events.length&&!equalEvent(event,received.events[i]))) {
  throw Error('Historique différent : le colis local est conservé. Rapprochez les deux dossiers avant de poursuivre.');
 }
 if(current.events.length>=received.events.length)return null;
 return {...state,parcels:state.parcels.map(p=>p.id===current.id?{...received,clientId:current.clientId}:p)};
}
