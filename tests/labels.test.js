import test from 'node:test';
import assert from 'node:assert/strict';
import {cityColor,cityKey,inkFor,validateHandling,validateCityColors} from '../src/labels.js';

test('La couleur choisie suit toutes les graphies courantes de la ville',()=>{
 const colors=validateCityColors({' Saint-Étienne  ':'#AABBCC','Fès':'#234567'});
 assert.equal(cityColor('saint  etienne',colors),'#aabbcc');
 assert.equal(cityColor('FES',colors),'#234567');
 assert.equal(cityColor('Rabat'),cityColor('RABAT',colors));
 assert.equal(cityKey('الرباط'),'الرباط');
 assert.equal(inkFor('#ffffff'),'#000');
 assert.equal(inkFor('#000000'),'#fff');
});
test('Validation des options de tri, y compris les anciennes fiches',()=>{
 assert.deepEqual(validateHandling(),[]);
 assert.deepEqual(validateCityColors(),{});
 assert.deepEqual(validateHandling(['fragile','dry']),['fragile','dry']);
 for(const v of ['fragile',['fragile','fragile'],['constructor'],['abc'],null])assert.throws(()=>validateHandling(v));
 for(const v of [[],null,{'Fès':'#004400','fes':'#ffffff'},{Rabat:'url(x)'},JSON.parse('{"__proto__":"#aa1122"}')])
  assert.throws(()=>validateCityColors(v));
});
