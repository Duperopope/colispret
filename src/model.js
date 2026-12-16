import {validateEvents} from './workflow.js'
import {validateCityColors,validateHandling} from './labels.js'
export const limits = Object.freeze({name:64,company:64,address:64,address2:64,postalCode:16,city:40,region:40,country:40,phone:32,email:100,ref:64,order:64,tracking:64,carrier:40,itemName:80,sku:40,notes:2000})
const addressFields = ['name','company','address','address2','postalCode','city','region','country','phone','email']
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const statuses = new Set(['draft','ready','sent','delivered','returned','received','labelled','stored','collected','transit','depot'])
const postalCountries = new Set(['france','belgique','suisse','allemagne','espagne','italie','portugal','luxembourg','pays-bas','autriche','canada','états-unis','etats-unis','royaume-uni','australie','japon','pologne','suède','suede','norvège','norvege','finlande','danemark'])
function fail(message) { throw new Error(message) }
function list(value,max) {return Array.isArray(value)&&value.length<=max&&Object.keys(value).length===value.length&&Object.keys(value).every((key,index)=>key===String(index))}
function object(value, keys, label, optional=[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype,null].includes(Object.getPrototypeOf(value))) fail(`${label} : objet invalide.`)
  if (Object.keys(value).some(key => !keys.includes(key) && !optional.includes(key))) fail(`${label} : champ non reconnu.`)
  if (keys.some(key => !Object.hasOwn(value,key))) fail(`${label} : champ manquant.`)
}
function text(value, field, label = field) {
  if (typeof value !== 'string') fail(`${label} : texte attendu.`)
  const cleaned=value.trim()
  if (cleaned.length > limits[field]) fail(`${label} : ${limits[field]} caractères maximum.`)
  if ((field==='notes' ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/ : /[\u0000-\u001f\u007f]/).test(cleaned)) fail(`${label} : caractère de contrôle interdit.`)
  return cleaned
}
function validId(value,label) { if(typeof value!=='string' || !uuid.test(value)) fail(`${label} : identifiant invalide.`);return value.toLowerCase() }
function iso(value,label) {
  if(typeof value!=='string' || value.length>35 || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value))) fail(`${label} : date ISO invalide.`)
  // Date.parse normalises 30 February; reject impossible calendar dates first.
  validDay(value.slice(0,10),label)
  return new Date(value).toISOString()
}
function validDay(value,label) {
  if(typeof value!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(`${value}T00:00:00Z`)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0,10)!==value) fail(`${label} : date invalide.`)
  return value
}
export function blankAddress() { return Object.fromEntries(addressFields.map(key=>[key,key==='country'?'France':''])) }
export function initialState() {return {revision:0,clients:[],parcels:[],sender:blankAddress(),sequence:1}}
export function newId() {
  if (!globalThis.crypto?.getRandomValues) fail('La génération sécurisée des identifiants est indisponible.')
  if(globalThis.crypto.randomUUID) return globalThis.crypto.randomUUID()
  const bytes=globalThis.crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128
  const hex=[...bytes].map(b=>b.toString(16).padStart(2,'0')).join('')
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`
}
export function validateAddress(address) {
  object(address,addressFields,'Adresse')
  const clean=Object.fromEntries(addressFields.map(key=>[key,text(address[key],key)]))
  if(!clean.name && !clean.company) fail('Indiquez un nom ou une société pour cette adresse.')
  for(const key of ['address','city','country']) if(!clean[key]) fail(`Adresse : le champ ${key} est obligatoire.`)
  if(postalCountries.has(clean.country.toLocaleLowerCase('fr')) && !clean.postalCode) fail('Le code postal est obligatoire pour ce pays.')
  if(clean.country.toLocaleLowerCase('fr')==='france' && !/^\d{5}$/.test(clean.postalCode)) fail('Le code postal français doit contenir 5 chiffres.')
  if(clean.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean.email)) fail('Adresse e-mail invalide.')
  return clean
}
export function validateState(state) {
  object(state,['revision','clients','parcels','sender','sequence'],'Sauvegarde',['cityColors'])
  if(!Number.isSafeInteger(state.revision)||state.revision<0||state.revision>=Number.MAX_SAFE_INTEGER) fail('Révision invalide.')
  if(!Number.isSafeInteger(state.sequence)||state.sequence<1||state.sequence>=Number.MAX_SAFE_INTEGER) fail('Compteur des envois invalide.')
  object(state.sender,addressFields,'Expéditeur')
  const senderValues=Object.fromEntries(addressFields.map(key=>[key,text(state.sender[key],key)]))
  const sender=addressFields.filter(key=>key!=='country').every(key=>!senderValues[key]) ? senderValues : validateAddress(senderValues)
  if(!sender.country) fail('Pays de l’expéditeur manquant.')
  if(!list(state.clients,10000)) fail('Liste de clients invalide (10 000 maximum).')
  if(!list(state.parcels,50000)) fail('Liste d’envois invalide (50 000 maximum).')
  const clientIds=new Set(), parcelIds=new Set()
  const clients=state.clients.map(client=>{
    object(client,[...addressFields,'id','createdAt','updatedAt'],'Client')
    const id=validId(client.id,'Client');if(clientIds.has(id)) fail('Identifiant client en double.');clientIds.add(id)
    const address=validateAddress(Object.fromEntries(addressFields.map(key=>[key,client[key]])))
    const createdAt=iso(client.createdAt,'Création client'),updatedAt=iso(client.updatedAt,'Modification client')
    if(updatedAt<createdAt) fail('La modification du client précède sa création.')
    return {...address,id,createdAt,updatedAt}
  })
  const parcels=state.parcels.map(parcel=>{
    object(parcel,['id','ref','order','createdAt','date','recipient','clientId','carrier','tracking','weight','items','notes','status'],'Envoi',['events','handling','sender'])
    const id=validId(parcel.id,'Envoi');if(parcelIds.has(id)) fail('Identifiant envoi en double.');parcelIds.add(id)
    if(typeof parcel.status!=='string'||!statuses.has(parcel.status)) fail('Statut de l’envoi invalide.')
    const weight=parcel.weight
    if(weight!==null && (typeof weight!=='number'||!Number.isFinite(weight)||weight<=0||weight>100000||Math.abs(weight*1000-Math.round(weight*1000))>1e-7)) fail('Poids invalide : nombre positif en kg, 3 décimales maximum (100 000 kg maximum).')
    if(!list(parcel.items,100)) fail('Articles invalides (100 maximum par envoi).')
    const items=parcel.items.map(item=>{
      object(item,['name','sku','quantity'],'Article')
      if(!Number.isInteger(item.quantity)||item.quantity<1||item.quantity>999999) fail('Quantité invalide : entier entre 1 et 999999.')
      return {name:text(item.name,'itemName','Nom de l’article'),sku:text(item.sku,'sku'),quantity:item.quantity}
    })
    const events=validateEvents({...parcel,id})
    const extra={
      ...(Object.hasOwn(parcel,'events')?{events}:{}),
      ...(Object.hasOwn(parcel,'handling')?{handling:validateHandling(parcel.handling)}:{}),
      ...(Object.hasOwn(parcel,'sender')?{sender:validateAddress(parcel.sender)}:{})
    }
    return {...extra,id,ref:text(parcel.ref,'ref'),order:text(parcel.order,'order'),createdAt:iso(parcel.createdAt,'Création envoi'),date:validDay(parcel.date,'Date de l’envoi'),recipient:validateAddress(parcel.recipient),clientId:parcel.clientId===''?'':validId(parcel.clientId,'Client associé'),carrier:text(parcel.carrier,'carrier'),tracking:text(parcel.tracking,'tracking'),weight,items,notes:text(parcel.notes,'notes'),status:parcel.status}
  })
  return {revision:state.revision,clients,parcels,sender,sequence:state.sequence,...(Object.hasOwn(state,'cityColors')?{cityColors:validateCityColors(state.cityColors)}:{})}
}
