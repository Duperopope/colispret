import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseLanguage,wordsFor} from '../src/public-language.js';

test('la langue mémorisée prime sur les signaux du navigateur',()=>{
 assert.deepEqual(chooseLanguage({saved:'fr',languages:['ar-MA'],zone:'Africa/Casablanca'}),{language:'fr',suggested:false});
 assert.deepEqual(chooseLanguage({saved:'ary',languages:['fr-FR']}),{language:'ary',suggested:false});
});
test('les signaux marocains déclenchent une première proposition, sans requête réseau',()=>{
 for(const data of [{languages:['ar-MA']},{languages:['ary-MA']},{languages:['fr-MA']},{languages:['en-GB'],zone:'Africa/Casablanca'}])
  assert.deepEqual(chooseLanguage(data),{language:'ary',suggested:true});
 assert.equal(chooseLanguage({languages:['fr-FR'],zone:'Africa/Casablanca'}).language,'fr');
 assert.equal(chooseLanguage({languages:['ar-EG'],zone:'Africa/Cairo'}).language,'fr');
 assert.equal(chooseLanguage({}).language,'fr');
});
test('les deux langues couvrent les mêmes libellés, dont tous les statuts publics',()=>{
 const fr=wordsFor('fr'),ary=wordsFor('ary');
 assert.deepEqual(Object.keys(ary).sort(),Object.keys(fr).sort());
 assert.deepEqual(Object.keys(ary.stages).sort(),Object.keys(fr.stages).sort());
 for(const key of Object.keys(ary.stages))assert.notEqual(ary.stages[key],fr.stages[key]);
});
