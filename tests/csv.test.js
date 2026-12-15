import test from 'node:test';
import assert from 'node:assert/strict';
import {exportClients,exportParcels,importClients} from '../src/csv.js';

const address={name:'Élodie Martin',company:'Atelier; "Bleu"',address:'12 rue des Lilas',address2:'Bâtiment A\nÉtage 2',postalCode:'01200',city:'Valserhône',region:'',country:'FR',phone:'+33612345678',email:'elodie@example.test'};
test('export UTF-8 BOM, semicolon, multiline quoted fields and leading zero round trip',()=>{
 const text=exportClients([address]);assert(text.startsWith('\uFEFF'));assert(text.includes('"Atelier; ""Bleu"""'));assert(text.includes('"\'+33612345678"'));
 const result=importClients(text,[]);assert.deepEqual(result.errors,[]);assert.equal(result.clients.length,1);assert.equal(result.clients[0].postalCode,'01200');assert.equal(result.clients[0].company,address.company);assert.equal(result.clients[0].phone,address.phone);assert.equal(result.clients[0].address2,'Bâtiment A Étage 2');assert.match(result.clients[0].id,/^[\da-f-]{36}$/i);assert(Number.isFinite(Date.parse(result.clients[0].createdAt)));
});
test('empty exported template is accepted',()=>assert.deepEqual(importClients(exportClients([]),[]),{clients:[],duplicates:0,errors:[]}));
test('comma and tab inputs accept English headers and optional columns',()=>{
 for(const separator of [',','\t']) {
 const result=importClients(['name','address','postal_code','city','country'].join(separator)+'\n'+['Test','1 rue Test','01000','Bourg-en-Bresse','FR'].join(separator));
 assert.deepEqual(result.errors,[]);assert.equal(result.clients[0].postalCode,'01000');
 }
});
test('exact duplicates counted without dropping different addresses or mutating input',()=>{
 const first=importClients(exportClients([address])).clients[0];const existing=Object.freeze([Object.freeze(first)]);
 const result=importClients(exportClients([address,{...address,address:'14 rue des Lilas'},address]),existing);
 assert.equal(result.duplicates,2);assert.equal(result.clients.length,1);assert.equal(result.clients[0].address,'14 rue des Lilas');assert.equal(existing.length,1);
});
test('spreadsheet formulas protected including whitespace and parcel text',()=>{
 for(const value of ['=SUM(A1:A2)',' +1','@SUM(A1:A2)','-2','\tvalue'])assert(exportClients([{...address,company:value}]).includes('"\''+value+'"'));
 const out=exportParcels([{id:'parcel',ref:'=1+2',recipient:address,weight:0,items:[{name:'Tasse',sku:'A',quantity:2}],notes:'a\nb'}]);assert(out.startsWith('\uFEFF'));assert(out.includes('"\'=1+2"'));assert(out.includes('"0"'));assert(out.includes('""quantity"":2'));
});
test('malformed CSV and ambiguous headers report errors without partial imports',()=>{
 for(const text of ['name,address,postalCode,city\n"not closed','name,nom,address,postalCode,city\nx,x,x,1,x','name,address\na,b','name,address,postalCode,city\na,b,c,d,extra','\uFFFD']){
 const result=importClients(text);assert(result.errors.length>0);assert.equal(result.clients.length,0);
 }
});
test('unknown columns ignored and validation errors do not hide valid rows',()=>{
 const input='Nom;Adresse;Code postal;Ville;Pays;Inconnu\n;1 rue Test;01000;Bourg;FR;x\nClient;1 rue Test;01000;Bourg;FR;x\n';
 const result=importClients(input);assert.equal(result.clients.length,1);assert.equal(result.errors.length,1);assert.equal(result.clients[0].Inconnu,undefined);
});

test('company-only clients and model country defaults are accepted',()=>{
 const result=importClients('Entreprise;Adresse;Code postal;Ville\nEntreprise;1 rue Test;01000;Bourg');
 assert.deepEqual(result.errors,[]);assert.equal(result.clients[0].country,'France');assert.equal(result.clients[0].name,'');
});
