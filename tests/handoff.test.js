import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState,blankAddress,newId,validateState} from '../src/model.js';
import {advanceParcel} from '../src/workflow.js';
import {exportHandoff,openHandoff,mergeHandoff} from '../src/handoff.js';
const password='mot de passe de démonstration';
function scenarios() {
 const a={...blankAddress(),name:'Compte Démo',address:'1 rue Fictive',city:'Villeurbanne',postalCode:'69100'};
 const draft={id:newId(),ref:'CP-000001',order:'',date:'2026-12-16',createdAt:'2026-12-01T10:00:00.000Z',
  recipient:{...a,country:'Maroc',city:'Casablanca',postalCode:''},sender:a,
  clientId:'',carrier:'',tracking:'',weight:null,items:[],notes:'',status:'draft',events:[]};
 const received=advanceParcel(draft,{status:'received',actorId:'TG-0001',receiptGiven:true});
 const labelled=advanceParcel(received,{status:'labelled',actorId:'TG-0002'});
 const stored=advanceParcel(labelled,{status:'stored',actorId:'TG-0002',location:'A-1'});
 return {draft,received,labelled,stored};
}
test('Transfert chiffré d’un seul colis sans écraser les autres',async()=>{
 const {stored,draft}=scenarios();
 const local=validateState({...initialState(),parcels:[{...draft,id:newId()}]});
 const text=await exportHandoff(stored,password);
 assert.ok(!text.includes('Compte Démo'));
 await assert.rejects(openHandoff(text,'un autre mot de passe'),/déchiffrer/);
 const copy=await openHandoff(text,password);
 assert.equal(copy.id,stored.id);
 assert.equal(copy.events.at(-1).location,'A-1');
 const updated=mergeHandoff(local,copy);
 assert.equal(updated.parcels.length,2);
 assert.equal(mergeHandoff(updated,copy),null);
});
test('N’accepte qu’un prolongement et refuse les données divergentes',()=>{
 const {received,labelled,stored}=scenarios();
 const make=p=>validateState({...initialState(),parcels:[p]});
 const local=make(received);
 const newer=make(stored).parcels[0];
 assert.equal(mergeHandoff(local,newer).parcels[0].status,'stored');
 assert.equal(mergeHandoff(make(stored),make(labelled).parcels[0]),null);
 const different=make(advanceParcel(received,{status:'labelled',actorId:'TG-0003'})).parcels[0];
 assert.throws(()=>mergeHandoff(make(stored),different),/Historique différent/);
});
