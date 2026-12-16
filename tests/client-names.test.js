import test from 'node:test';
import assert from 'node:assert/strict';
import {clientName} from '../src/client-names.js';

test('Nom imprimé stable pour une ancienne fiche ou une entreprise',()=>{
 for(const name of ['Mina El Idrissi','Entreprise de la Vallée'])assert.deepEqual(clientName({name}),{name});
});
test('Nom et prénom composés : ne pas se fier à un ancien libellé',()=>{
 assert.deepEqual(clientName({name:'ancien libellé',firstName:' Éva Louise ',lastName:' de la Tour '}),{firstName:'Éva Louise',lastName:'de la Tour',name:'Éva Louise de la Tour'});
});
