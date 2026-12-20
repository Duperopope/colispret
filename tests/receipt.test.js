import test from 'node:test';
import assert from 'node:assert/strict';
import {receiptDetails, RECEIPT_VERSION, LEGACY_RECEIPT_VERSION, CUSTOMS_RECEIPT_VERSION, PREVIOUS_RECEIPT_VERSION, knownReceiptVersion, agency, company, registeredOffice} from '../src/receipt.js';

test('nouvelles consignes sans limitation générale des droits ni fausse réception',()=>{
 const info=receiptDetails([]);
 assert.equal(info.received,'Non enregistré');
 assert.equal(info.version,RECEIPT_VERSION);
 const conditions=info.terms.flat().join(' ');
 assert.match(conditions,/Produits dangereux, illicites ou prohibés refusés/);
 assert.match(conditions,/supérieure à 50 €.*500 DH/);
 assert.match(conditions,/pièce d’identité et signe/);
 assert.match(conditions,/Contactez l’agence dès que possible/);
 assert.match(conditions,/Colis SHEIN interdits/);
 assert.match(conditions,/L’indemnité est calculée selon les règles applicables au transport/);
 assert.match(conditions,/Les délais légaux applicables restent inchangés/);
 assert.doesNotMatch(conditions,/100 €|1 000 DH|10 jours/);
 assert.match(conditions,/Médicaments Acceptés sous conditions/);
 assert.deepEqual(info.terms.filter(row=>row[2]==='alert').map(row=>row[0]),['Interdictions','Valeur à déclarer','Indemnisation en cas de perte']);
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

test('les anciennes éditions y compris les réceptions non versionnées restent historiques',()=>{
 const event={status:'received',actorId:'TG-0001',at:'2026-07-14T22:15:00Z'};
 const legacy=receiptDetails([{...event,termsVersion:LEGACY_RECEIPT_VERSION}]);
 assert.equal(legacy.version,LEGACY_RECEIPT_VERSION);
 assert.match(legacy.terms.flat().join(' '),/SHEIN/);
 assert.deepEqual(receiptDetails([event]),legacy);
});

test('la version 02 ne reçoit pas les nouvelles clauses',()=>{
 const old=receiptDetails([{status:'received',actorId:'TG-FICTIF',at:'2026-07-14T22:15:00Z',termsVersion:PREVIOUS_RECEIPT_VERSION}]);
 assert.match(old.terms.flat().join(' '),/dépasse 50 €.*500 DH/);
 assert.doesNotMatch(old.terms.flat().join(' '),/SHEIN|100 €|10 jours/);
});

test('la version 03 conserve son texte signé',()=>{
 const info=receiptDetails([{status:'received',actorId:'TG-FICTIF',at:'2026-07-14T22:15:00Z',termsVersion:CUSTOMS_RECEIPT_VERSION}]);
 assert.match(info.terms.flat().join(' '),/Tata Golden conserve ses propres obligations/);
 assert.doesNotMatch(info.terms.flat().join(' '),/Contactez l’agence dès que possible/);
});
