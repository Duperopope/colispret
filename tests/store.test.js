import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {chromium} from 'playwright'
import {blankAddress,initialState,validateAddress,validateState,newId,limits} from '../src/model.js'
import {encryptBackup,decryptBackup} from '../src/store.js'

const address=()=>({...blankAddress(),name:'Personne fictive',address:'12 rue Exemple',postalCode:'69001',city:'Lyon',email:'exemple@example.invalid'})
const parcel=()=>({id:newId(),ref:'TEST-001',order:'COMMANDE-FICTIVE',createdAt:'2026-12-15T12:00:00.000Z',date:'2026-12-15',recipient:address(),clientId:'',carrier:'Transporteur fictif',tracking:'',weight:1.234,items:[{name:'Objet fictif',sku:'TEST',quantity:1}],notes:'Données fictives uniquement',status:'draft'})
function fixture(){const state=initialState();state.parcels.push(parcel());return state}

test('validation nettoie sans muter et accepte société seule, expéditeur vide et client supprimé',()=>{
 const raw=fixture();raw.parcels[0].recipient.name='  Test fictif  ';raw.parcels[0].clientId=newId()
 assert.equal(validateState(raw).parcels[0].recipient.name,'Test fictif');assert.equal(raw.parcels[0].recipient.name,'  Test fictif  ')
 assert.equal(validateAddress({...address(),name:'',company:'Société fictive'}).company,'Société fictive')
 assert.deepEqual(validateState(initialState()),initialState())
 assert.match(newId(),/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/)
})
test('validation stricte refuse données invalides, champs inattendus, doublons et dépassements',()=>{
 const cases=[s=>s.parcels[0].weight=1.2345,s=>s.parcels[0].weight=0,s=>s.parcels[0].weight='1',s=>s.parcels[0].weight=Infinity,s=>s.parcels[0].items[0].quantity=0,s=>s.parcels[0].items[0].quantity=1000000,s=>s.parcels[0].recipient.name='a'.repeat(limits.name+1),s=>s.parcels[0].date='2026-02-30',s=>s.parcels[0].createdAt='2026-02-30T12:00:00Z',s=>s.parcels[0].createdAt='2026-12-15T24:00:00Z',s=>s.parcels[0].status='unknown',s=>s.revision=-1,s=>s.sequence=0,s=>s.parcels.push({...s.parcels[0]}),s=>s.parcels[0].recipient.postalCode='',s=>s.parcels[0].id='not-a-uuid',s=>s.parcels[0].extra='field',s=>s.parcels[0].recipient.email='invalid',s=>s.parcels[0].recipient.name='line\nbreak']
 for(const mutate of cases){const s=fixture();mutate(s);assert.throws(()=>validateState(s))}
 const sparse=fixture();sparse.parcels.length=2;assert.throws(()=>validateState(sparse))
 const clients=initialState(),now='2026-12-15T12:00:00.000Z';clients.clients=[{...address(),id:newId(),createdAt:now,updatedAt:now}];assert.equal(validateState(clients).clients.length,1);clients.clients.push({...clients.clients[0]});assert.throws(()=>validateState(clients),/double/)
 assert.throws(()=>validateState(JSON.parse('{"__proto__":{},"revision":0}')))
 assert.throws(()=>validateState({...initialState(),sender:{...address(),city:''}}))
 assert.equal(validateAddress({...address(),country:'Hong Kong',postalCode:''}).postalCode,'')
})
test('sauvegarde chiffrée, aléatoire, intègre et réversible, sans écriture implicite',async()=>{
 const state=fixture(),password='Mot de passe fictif long'
 const a=await encryptBackup(state,password),b=await encryptBackup(state,password)
 assert.notEqual(a,b);assert.equal(a.includes('Personne fictive'),false)
 assert.deepEqual(await decryptBackup(a,password),validateState(state))
 await assert.rejects(decryptBackup(a,'Autre mot de passe fictif'),/mot de passe incorrect/)
 const tampered=JSON.parse(a);tampered.data=(tampered.data[0]==='A'?'B':'A')+tampered.data.slice(1)
 await assert.rejects(decryptBackup(JSON.stringify(tampered),password),/fichier modifié/)
 const weak=JSON.parse(a);weak.iterations=1;await assert.rejects(decryptBackup(JSON.stringify(weak),password),/Format/)
 await assert.rejects(encryptBackup(state,'court'),/12/)
 await assert.rejects(decryptBackup(JSON.stringify(state),password),/Format/)
 // Authenticated encryption does not replace schema validation after decryption.
 const env=JSON.parse(a),salt=Buffer.from(env.salt,'base64'),iv=Buffer.from(env.iv,'base64')
 const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey'])
 const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:env.iterations,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt'])
 const invalid={...state,revision:-1}
 env.data=Buffer.from(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:new TextEncoder().encode('ColisPret backup version 1'),tagLength:128},key,new TextEncoder().encode(JSON.stringify(invalid)))).toString('base64')
 await assert.rejects(decryptBackup(JSON.stringify(env),password),/Révision/)
})
test('IndexedDB réel : conflit multi-onglets, transaction atomique, refus indisponibilité et corruption',async()=>{
 const server=createServer(async(req,res)=>{
  if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html'});res.end('<!doctype html><title>Test isolé ColisPrêt</title>');return}
  if(!['/src/store.js','/src/model.js','/src/workflow.js','/src/operators.js','/src/labels.js','/src/proof.js','/src/receipt.js'].includes(req.url)){res.writeHead(404);res.end();return}
  res.writeHead(200,{'Content-Type':'text/javascript'});res.end(await readFile(new URL('..'+req.url,import.meta.url)))
 })
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 let browser
 try{
  browser=await chromium.launch({headless:true})
  const context=await browser.newContext(),a=await context.newPage(),b=await context.newPage(),url=`http://127.0.0.1:${server.address().port}`
  await Promise.all([a.goto(url),b.goto(url)])
  for(const page of [a,b])await page.evaluate(async()=>{window.store=await import('/src/store.js');window.model=await import('/src/model.js')})
  assert.deepEqual(await a.evaluate(()=>store.loadState()),initialState())
  // Both readers start with revision zero; only one concurrent writer may succeed.
  const values=await Promise.all([a,b].map((page,i)=>page.evaluate(async i=>{const state=model.initialState();state.sequence=i+2;try{return {ok:true,state:await store.saveState(state)}}catch(error){return {ok:false,message:error.message}}},i)))
  assert.equal(values.filter(v=>v.ok).length,1);assert.match(values.find(v=>!v.ok).message,/autre onglet/)
  const saved=values.find(v=>v.ok).state;assert.equal(saved.revision,1);assert.deepEqual(await b.evaluate(()=>store.loadState()),saved)
  const quota=await a.evaluate(async()=>{const s=await store.loadState(),original=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){throw new DOMException('Full','QuotaExceededError')};try{await store.saveState({...s,sequence:99});return 'BAD'}catch(e){return e.message}finally{IDBObjectStore.prototype.put=original}})
  assert.notEqual(quota,'BAD');assert.deepEqual(await b.evaluate(()=>store.loadState()),saved)
  const fresh=await a.evaluate(async()=>store.saveState({...await store.loadState(),sequence:10}));assert.equal(fresh.revision,2)
  await a.evaluate(async()=>{const s=await store.loadState();const encrypted=await store.encryptBackup(s,'Mot de passe fictif long');const restored=await store.decryptBackup(encrypted,'Mot de passe fictif long');if(restored.revision!==s.revision)throw new Error('revision');})
  assert.deepEqual(await b.evaluate(()=>store.loadState()),fresh)
  await a.evaluate(()=>new Promise((resolve,reject)=>{const r=indexedDB.open('colispret-local-v1',1);r.onsuccess=()=>{const db=r.result,tx=db.transaction('state','readwrite');tx.objectStore('state').put({invalid:true},'current');tx.oncomplete=()=>{db.close();resolve()};tx.onerror=reject}}))
  assert.match(await b.evaluate(async()=>{try{await store.loadState();return 'BAD'}catch(e){return e.message}}),/Données locales invalides/)
  assert.match(await b.evaluate(async()=>{try{await store.saveState(model.initialState());return 'BAD'}catch(e){return e.message}}),/refusé/)
  assert.match(await a.evaluate(async()=>{Object.defineProperty(window,'indexedDB',{value:undefined});try{await store.loadState();return 'BAD'}catch(e){return e.message}}),/indisponible/)
  await context.close()
 }finally{if(browser)await browser.close();await new Promise(resolve=>server.close(resolve))}
})
