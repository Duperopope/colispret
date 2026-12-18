// Run against a local Vite server only. Uses a fresh, disposable Chromium context.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {initialState,blankAddress,newId,validateState} from '../src/model.js';

const base=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(base).hostname));
const sender={...blankAddress(),name:'Test Départ',address:'1 rue Fictive',postalCode:'42000',city:'Saint-Étienne'};
const parcel={
  id:newId(),ref:'CP-TEST',createdAt:'2020-01-01T10:00:00.000Z',date:'2020-01-01',sender,
  recipient:{...sender,name:'Test Arrivée',city:'Rabat',country:'Maroc',postalCode:''},
  order:'',tracking:'',carrier:'',clientId:'',notes:'',items:[],weight:1,status:'draft',events:[]
};
const state=validateState({...initialState(),parcels:[parcel]});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const p=await browser.newPage({viewport:{width:390,height:850},locale:'fr-FR'});
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
p.setDefaultTimeout(6000);
const btn=name=>p.getByRole('button',{name,exact:true});
const click=name=>btn(name).click();
const step=async(actor,action)=>{
  await p.getByLabel(/Matricule ·/).fill(actor);
  await click(action);
  await btn(action).waitFor({state:'detached'});
};
try{
  await p.goto(base+'#local');
  await btn('Nouveau colis').first().waitFor();
  await p.evaluate(data=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('colispret-local-v1',1);
    req.onsuccess=()=>{
      const tx=req.result.transaction('state','readwrite');
      tx.objectStore('state').put(data,'current');
      tx.oncomplete=()=>{req.result.close();resolve()};
      tx.onabort=()=>reject(tx.error);
    };
    req.onerror=()=>reject(req.error);
  }),state);
  await p.reload();
  await p.locator('.record').click();
  const url=await p.getByAltText('QR du colis CP-TEST').getAttribute('src');
  const qr={name:'qr.png',mimeType:'image/png',buffer:Buffer.from(url.split(',')[1],'base64')};
  await p.getByLabel(/vérifié le contenu/).check();
  await step('TG-0042','Confirmer la réception');
  await step('TG-0042','Étiquette apposée');
  await p.getByLabel('Zone de stockage').fill('Rayon B');
  await step('TG-0042','Confirmer le stockage');
  await click('Scanner pour l’enlèvement');
  await p.locator('#cp-scan-reference').fill(parcel.id);
  await click('Retrouver');
  await click('Scanner pour l’enlèvement'); // Manual UUID did not authorize pickup.
  await p.locator('.cp-scan input[type=file]').setInputFiles(qr);
  await step('TR-0021','Confirmer l’enlèvement');
  await step('TR-0021','En route vers la destination');
  await p.getByLabel('Point de dépôt à destination').fill('Rabat');
  await step('DP-0004','Confirmer l’arrivée au dépôt');
  const proof=p.locator('.cp-proof');
  await proof.getByRole('checkbox').check();
  // Synthetic image, no real identification data.
  await proof.locator('input[type=file]').setInputFiles(qr);
  await proof.getByAltText('Colis photographié').waitFor();
  const canvas=proof.locator('canvas');
  await canvas.scrollIntoViewIfNeeded();
  const {x,y}=await canvas.boundingBox();
  await p.mouse.move(x+18,y+28);await p.mouse.down();
  await p.mouse.move(x+48,y+12,{steps:10});await p.mouse.move(x+90,y+45,{steps:10});
  await p.mouse.up();
  const pass='clé de test temporaire';
  for(const field of await proof.locator('[type=password]').all())await field.fill(pass);
  const downloading=p.waitForEvent('download');
  await click('Enregistrer la preuve chiffrée');
  const file=await downloading;
  await proof.getByRole('checkbox').check();
  await step('DP-0005','Confirmer la remise au destinataire');
  await p.reload();
  await p.locator('.record').click();
  await p.getByText('Historique des passages').click();
  assert.equal(await p.locator('section[aria-label="Suivi du colis"] ol li').count(),7);
  await proof.getByText('Consulter la preuve chiffrée').click();
  await proof.locator('input[type=file]').setInputFiles(await file.path());
  await proof.locator('input[type=password]').fill(pass);
  await click('Afficher la preuve');
  await proof.getByAltText('Signature de réception').waitFor();
  await proof.getByAltText('Photo du colis remis').waitFor();
  assert.deepEqual(errors,[]);
  console.log('7 passages vérifiés, QR réel, remise chiffrée et relecture après rechargement.');
} catch(e) {
  console.error(errors,await p.locator('[role=alert]').allTextContents().catch(()=>[]));
  throw e;
} finally { await browser.close(); }
