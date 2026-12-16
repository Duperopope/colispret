// The parcel record holds only the receipt. Media never enter the parcel database.
const keys=['shipmentId','identityChecked','photoSha256','signatureSha256','archiveSha256']
const hashes=keys.slice(2)
export function validProof(value,id){
 return !!value && typeof value==='object' && !Array.isArray(value) &&
   typeof id==='string' && !!id.trim() && value.shipmentId===id && value.identityChecked===true &&
   Object.keys(value).length===keys.length && keys.every(k=>Object.hasOwn(value,k)) &&
   hashes.every(k=>typeof value[k]==='string' && /^[a-f0-9]{64}$/.test(value[k])) &&
   new Set(hashes.map(k=>value[k])).size===3
}
const encoder=new TextEncoder()
const format='colispret-proof-v1'
const header=encoder.encode(format)
export const archiveLimit=8*1024*1024
async function digest(text){
 const bytes=await crypto.subtle.digest('SHA-256',encoder.encode(text))
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
}
function encode(bytes){
 let s=''
 for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768))
 return btoa(s)
}
async function derive(password,salt,usage){
 if(typeof password!=='string'||password.trim().length<12||password.length>1024)throw Error('Choisissez un mot de passe de 12 à 1 024 caractères.')
 const material=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveKey'])
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},material,{name:'AES-GCM',length:256},false,[usage])
}
function validMedia(photo,signature){
 return typeof photo==='string' && photo.length<=5000000 && /^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(photo)
    && typeof signature==='string' && signature.length<=500000 && /^data:image\/png;base64,iVBORw0KGgo[a-zA-Z0-9+/]+={0,2}$/.test(signature)
}
export async function sealProof({shipmentId,identityChecked,photo,signature},password){
 if(!globalThis.crypto?.subtle)throw Error('Chiffrement indisponible. Utilisez HTTPS ou localhost.')
 if(!shipmentId||typeof shipmentId!=='string'||!shipmentId.trim()||shipmentId.length>128||identityChecked!==true||!validMedia(photo,signature))throw Error('Vérifiez l’identité, la photo du colis et la signature.')
 const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12))
 const key=await derive(password,salt,'encrypt')
 const payload=encoder.encode(JSON.stringify({shipmentId,identityChecked,photo,signature}))
 const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:header},key,payload)
 const archive=JSON.stringify({format,salt:encode(salt),iv:encode(iv),data:encode(new Uint8Array(encrypted))})
 const proof={shipmentId,identityChecked,photoSha256:await digest(photo),signatureSha256:await digest(signature),archiveSha256:await digest(archive)}
 return {archive,proof}
}
export async function readProof(archive,password,proof){
 if(typeof archive!=='string'||archive.length>archiveLimit||!validProof(proof,proof?.shipmentId)||await digest(archive)!==proof.archiveSha256)
  throw Error('Ce fichier ne correspond pas à la remise enregistrée.')
 try{
  const envelope=JSON.parse(archive)
  if(envelope.format!==format)throw Error()
  const decode=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
  const key=await derive(password,decode(envelope.salt),'decrypt')
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(envelope.iv),additionalData:header},key,decode(envelope.data))
  const {shipmentId,identityChecked,photo,signature}=JSON.parse(new TextDecoder().decode(plain))
  if(shipmentId!==proof.shipmentId||identityChecked!==true||!validMedia(photo,signature)||
    await digest(photo)!==proof.photoSha256||await digest(signature)!==proof.signatureSha256)throw Error()
  return {photo,signature}
 }catch{throw Error('Mot de passe incorrect ou preuve invalide.')}
}
