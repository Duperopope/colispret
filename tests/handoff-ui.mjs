import {chromium} from 'playwright';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
import {initialState,blankAddress,newId} from '../src/model.js';
import {advanceParcel} from '../src/workflow.js';

const server=await createServer({server:{host:'127.0.0.1',port:0}});
await server.listen();
const base=server.resolvedUrls.local[0];
const password='mot de passe de démonstration';
const a={...blankAddress(),name:'Essai',address:'1 rue Fictive',city:'Saint-Étienne',postalCode:'42000'};
const draft={id:newId(),ref:'CP-TEST',createdAt:'2020-01-01T10:00:00.000Z',date:'2020-01-01',sender:a,
 recipient:{...a,city:'Rabat',country:'Maroc',postalCode:''},order:'',tracking:'',carrier:'',clientId:'',notes:'',items:[],weight:1,status:'draft',events:[]};
let shipment=advanceParcel(draft,{status:'received',actorId:'TG-0001',receiptGiven:true});
shipment=advanceParcel(shipment,{status:'labelled',actorId:'TG-0001'});
shipment=advanceParcel(shipment,{status:'stored',actorId:'TG-0001',location:'A-1'});
const browser=await chromium.launch();
const first=await browser.newPage(), second=await browser.newPage();
const btn=(page,name)=>page.getByRole('button',{name,exact:true});
try{
 await first.goto(base+'#local'); await btn(first,'Importer un colis').waitFor();
 await first.evaluate(data=>new Promise((resolve,reject)=>{
  const req=indexedDB.open('colispret-local-v1',1);
  req.onsuccess=()=>{
   const tx=req.result.transaction('state','readwrite');
   tx.objectStore('state').put(data,'current');tx.oncomplete=()=>{req.result.close();resolve()};tx.onabort=()=>reject(tx.error);
  };
  req.onerror=()=>reject(req.error);
 }),{...initialState(),parcels:[shipment]});
 await first.reload();await first.locator('.record').click();
 await btn(first,'Exporter le colis').click();
 await first.locator('input[type=password]').fill(password);
 const downloaded=first.waitForEvent('download');
 await btn(first,'Télécharger le transfert chiffré').click();
 const file=await downloaded;
 await second.goto(base+'#local');await btn(second,'Importer un colis').click();
 await second.locator('input[type=file]').setInputFiles(await file.path());
 await second.locator('input[type=password]').fill(password);
 await btn(second,'Vérifier le transfert').click();
 await btn(second,'Importer sans remplacer mes autres colis').click();
 await btn(second,'Scanner pour l’enlèvement').waitFor();
 await second.getByText('Historique des passages').click();
 assert.equal(await second.locator('section[aria-label="Suivi du colis"] ol li').count(),3);
 console.log('Transfert chiffré vérifié entre deux contextes sans données partagées.');
} finally {await browser.close();await server.close();}
