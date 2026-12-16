import test from 'node:test';
import assert from 'node:assert/strict';
import {receiptDetails, RECEIPT_VERSION, knownReceiptVersion, agency, company, registeredOffice} from '../src/receipt.js';

test('projet de bon sans fausse réception, exclusion des produits dangereux et vérification SHEIN',()=>{
 const info=receiptDetails([]);
 assert.equal(info.received,'Non enregistré');
 assert.match(info.version,/PROJET/);
 assert.match(info.terms.flat().join(' '),/produits dangereux ne sont pas acceptés/);
 assert.match(info.terms.flat().join(' '),/SHEIN.*confirmer leur admissibilité/);
 assert.match(agency,/Saint-Étienne · SIRET 932 800 352 00035/);
 assert.match(company,/SIREN 932 800 352/);
 assert.match(registeredOffice,/69100 Villeurbanne · SIRET 932 800 352 00019/);
});

test('réimpression du bon avec horaire de Paris et agent du dépôt, sans les preuves de livraison',()=>{
 const deposit={status:'received',actorId:'TG-0001',at:'2026-07-14T22:15:00Z',termsVersion:RECEIPT_VERSION};
 const info=receiptDetails([deposit,{status:'delivered',actorId:'DP-1234',proof:'secret'}]);
 assert.equal(info.actor,'TG-0001');
 assert.match(info.received,/15\/07\/2026.*00:15/);
 assert.equal(JSON.stringify(info).includes('secret'),false);
 for(const version of ['inconnue','__proto__','constructor',[RECEIPT_VERSION]]){
  assert.equal(knownReceiptVersion(version),false);
  assert.throws(()=>receiptDetails([{...deposit,termsVersion:version}]),/introuvable/);
 }
});
