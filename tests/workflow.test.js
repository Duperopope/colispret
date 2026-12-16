import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceParcel,nextStage,validateEvents} from '../src/workflow.js';
import {RECEIPT_VERSION} from '../src/receipt.js';

const id='c26e18ea-935a-4a36-8396-d183caa102fd';
const draft={id,status:'draft',createdAt:'2020-01-01T10:00:00.000Z',sender:{name:'Démo'},events:[]};
const proof={shipmentId:id,identityChecked:true,photoSha256:'a'.repeat(64),signatureSha256:'b'.repeat(64),archiveSha256:'c'.repeat(64)};
const steps=[
  {status:'received',actorId:'tg-0012',receiptGiven:true},
  {status:'labelled',actorId:'TG-0012'},
  {status:'stored',actorId:'TG-0012',location:'B3'},
  {status:'collected',actorId:'TR-0014',scannedId:id},
  {status:'transit',actorId:'TR-0014'},
  {status:'depot',actorId:'DP-0021',location:'Rabat Agdal'},
  {status:'delivered',actorId:'DP-0022',proof}
];
const through=n=>steps.slice(0,n).reduce(advanceParcel,draft);

test('sept passages successifs et horodatés, sans modifier la fiche précédente',()=>{
  let p=draft;
  for (const [i,step] of steps.entries()){
    assert.equal(nextStage(p),step.status);
    const updated=advanceParcel(p,step);
    assert.equal(p.events.length,i);
    assert.equal(updated.status,step.status);
    assert.deepEqual(validateEvents(updated).slice(0,i),p.events);
    p=updated;
  }
  assert.equal(p.events[0].termsVersion,RECEIPT_VERSION);
  assert.equal(p.events[0].actorId,'TG-0012');
  assert.equal(nextStage(p),undefined);
  assert.throws(()=>advanceParcel(p,steps[6]));
});

test('pas de saut, ni de réception sans expéditeur et bon remis',()=>{
  assert.throws(()=>advanceParcel(draft,steps[1]));
  assert.throws(()=>advanceParcel({...draft,sender:null},steps[0]));
  assert.throws(()=>advanceParcel(draft,{...steps[0],receiptGiven:false}));
  for (const i of [2,5]) assert.throws(()=>advanceParcel(through(i),{...steps[i],location:' '}));
});

test('un enlèvement exige un QR correspondant et un matricule transporteur',()=>{
  for (const change of [{scannedId:undefined},{scannedId:'autre'},{actorId:'TG-0012'}])
    assert.throws(()=>advanceParcel(through(3),{...steps[3],...change}));
});

test('pas de remise sans preuve complète et rattachée au colis',()=>{
  for (const value of [null,{...proof,identityChecked:false},{...proof,shipmentId:'autre'},{...proof,signatureSha256:''}])
    assert.throws(()=>advanceParcel(through(6),{...steps[6],proof:value}));
});

test('refus des historiques incohérents à la restauration',()=>{
  for (const change of [
    p=>p.events.reverse(),p=>p.events[2].at='2000-01-01T00:00:00.000Z',
    p=>p.events[0].termsVersion='inconnue',p=>p.events[3].scannedId='autre',
    p=>p.events[3].role='agency',p=>p.events[4].extra=true,
    p=>p.events[6].proof.identityChecked=false,p=>p.status='stored'
  ]){
    const p=structuredClone(through(7)); change(p);
    assert.throws(()=>validateEvents(p));
  }
  assert.throws(()=>validateEvents({...draft,status:'delivered'}));
});

test('les anciennes fiches ne reçoivent aucun événement fictif',()=>{
  for (const status of ['draft','ready','sent','delivered','returned']){
    const legacy={id,status,createdAt:draft.createdAt};
    assert.deepEqual(validateEvents(legacy),[]);
    assert.equal(nextStage(legacy),['draft','ready'].includes(status)?'received':undefined);
  }
  assert.throws(()=>validateEvents({id,status:'depot'}));
});
