import {initialState,validateState} from './model.js'

const DB_NAME='colispret-local-v1', TABLE='state', KEY='current'
const ITERATIONS=600000, MAX_BYTES=25*1024*1024
const storageError=()=>new Error('Le stockage local est indisponible. Vos modifications ne sont pas enregistrées. Autorisez le stockage de ce site et vérifiez l’espace disponible.')
const conflictError=()=>new Error('Un autre onglet a enregistré des modifications. Rechargez les données avant de réessayer ; vos changements n’ont pas écrasé les siens.')
function openDatabase() {
  return new Promise((resolve,reject)=>{
    if(!globalThis.indexedDB) {reject(storageError());return}
    let request, settled=false
    const timer=setTimeout(()=>{settled=true;reject(storageError())},5000)
    const fail=()=>{clearTimeout(timer);settled=true;reject(storageError())}
    try {request=indexedDB.open(DB_NAME,1)}catch{fail();return}
    request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains(TABLE))request.result.createObjectStore(TABLE)}
    request.onerror=fail
    request.onblocked=fail
    request.onsuccess=()=>{
      clearTimeout(timer)
      if(settled){request.result.close();return}
      settled=true
      request.result.onversionchange=()=>request.result.close()
      resolve(request.result)
    }
  })
}
export async function loadState() {
  const db=await openDatabase()
  return new Promise((resolve,reject)=>{
    let transaction,result,error
    try {
      transaction=db.transaction(TABLE,'readonly')
      const request=transaction.objectStore(TABLE).get(KEY)
      request.onsuccess=()=>{try{result=request.result===undefined?initialState():validateState(request.result)}catch(e){error=new Error(`Données locales invalides : ${e.message}`);transaction.abort()}}
      transaction.oncomplete=()=>{db.close();resolve(result)}
      transaction.onabort=transaction.onerror=()=>{db.close();reject(error||storageError())}
    } catch {db.close();reject(storageError())}
  })
}
export async function saveState(next) {
  const clean=validateState(next)
  const db=await openDatabase()
  return new Promise((resolve,reject)=>{
    let transaction,result,error
    try {
      // IndexedDB serialises readwrite transactions across tabs on this store.
      // Reading the revision and writing the complete snapshot stay in this transaction.
      transaction=db.transaction(TABLE,'readwrite')
      const table=transaction.objectStore(TABLE),request=table.get(KEY)
      request.onsuccess=()=>{
        try {
          const current=request.result===undefined?initialState():validateState(request.result)
          if(current.revision!==clean.revision){error=conflictError();transaction.abort();return}
          if(current.revision>=Number.MAX_SAFE_INTEGER-1)throw new Error('Limite de révision atteinte.')
          result={...clean,revision:current.revision+1}
          table.put(result,KEY)
        }catch(e){error=new Error(`Enregistrement refusé : ${e.message}`);transaction.abort()}
      }
      transaction.oncomplete=()=>{db.close();resolve(result)}
      transaction.onabort=transaction.onerror=()=>{db.close();reject(error||storageError())}
    }catch{db.close();reject(storageError())}
  })
}
function cryptography(){if(!globalThis.crypto?.subtle||!globalThis.crypto?.getRandomValues)throw new Error('Le chiffrement sécurisé est indisponible. Ouvrez l’application en HTTPS ou sur localhost.');return globalThis.crypto}
function checkPassword(password){if(typeof password!=='string'||password.length<12||password.length>1024)throw new Error('Le mot de passe doit contenir entre 12 et 1024 caractères. Il ne peut pas être récupéré en cas d’oubli.')}
function base64(bytes){let text='';for(let i=0;i<bytes.length;i+=32768)text+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(text)}
function decode(value){if(typeof value!=='string'||!value||value.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(value))throw new Error('Encodage invalide.');const text=atob(value),bytes=Uint8Array.from(text,c=>c.charCodeAt(0));if(base64(bytes)!==value)throw new Error('Encodage invalide.');return bytes}
async function keyFrom(password,salt,usage){const crypto=cryptography();const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:ITERATIONS,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,[usage])}
const aad=new TextEncoder().encode('ColisPret backup version 1')
export async function encryptBackup(state,password) {
  checkPassword(password)
  const plain=new TextEncoder().encode(JSON.stringify(validateState(state)))
  if(plain.byteLength>MAX_BYTES)throw new Error('Sauvegarde trop volumineuse (25 Mio maximum avant chiffrement).')
  const crypto=cryptography(),salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12))
  const key=await keyFrom(password,salt,'encrypt')
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128},key,plain)
  return JSON.stringify({format:'colispret-backup',version:1,kdf:'PBKDF2-SHA256',iterations:ITERATIONS,cipher:'AES-256-GCM',salt:base64(salt),iv:base64(iv),data:base64(new Uint8Array(encrypted))})
}
export async function decryptBackup(text,password) {
  checkPassword(password);cryptography()
  if(typeof text!=='string'||text.length>Math.ceil((MAX_BYTES+16)*4/3)+2048)throw new Error('Fichier de sauvegarde invalide ou trop volumineux.')
  let envelope,salt,iv,data
  try {
    envelope=JSON.parse(text)
    const keys=['format','version','kdf','iterations','cipher','salt','iv','data']
    if(!envelope||Array.isArray(envelope)||Object.keys(envelope).length!==keys.length||keys.some(k=>!Object.hasOwn(envelope,k))||envelope.format!=='colispret-backup'||envelope.version!==1||envelope.kdf!=='PBKDF2-SHA256'||envelope.iterations!==ITERATIONS||envelope.cipher!=='AES-256-GCM')throw new Error()
    salt=decode(envelope.salt);iv=decode(envelope.iv);data=decode(envelope.data)
    if(salt.length!==16||iv.length!==12||data.length<17||data.length>MAX_BYTES+16)throw new Error()
  }catch{throw new Error('Format de sauvegarde non reconnu ou fichier endommagé.')}
  let decrypted
  try {const key=await keyFrom(password,salt,'decrypt');decrypted=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:aad,tagLength:128},key,data)}catch{throw new Error('Impossible de déchiffrer : mot de passe incorrect ou fichier modifié.')}
  let state
  try{state=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(decrypted))}catch{throw new Error('Le contenu déchiffré n’est pas une sauvegarde valide.')}
  // Restoring never writes. Caller reviews then explicitly saveState({...restored,revision:current.revision}).
  return validateState(state)
}
