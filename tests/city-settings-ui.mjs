import {createServer} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const server=await createServer({server:{host:'127.0.0.1',port:0}});
let browser;
try{
 await server.listen();
 browser=await chromium.launch();
 const page=await browser.newPage({viewport:{width:320,height:780},locale:'fr-FR'});
 page.setDefaultTimeout(5000);
 const base='http://127.0.0.1:'+server.httpServer.address().port+'/colispret/';
 await page.goto(base+'tests/fixtures/city-settings.html');
 const city=page.getByLabel('Chercher ou ajouter une ville');
 await city.fill('fes');
 await page.getByRole('button',{name:'Fès Personnalisée'}).click();
 const color=page.getByLabel('Couleur de la bande');
 assert.equal(await color.inputValue(),'#abcd12');
 await color.fill('#0000ff');
 await page.getByRole('button',{name:'Enregistrer la couleur'}).click();
 await page.getByRole('status').getByText('Couleur enregistrée pour Fès.').waitFor();
 await page.getByRole('button',{name:'Rétablir la couleur automatique'}).click();
 await page.getByRole('status').getByText('Couleur automatique rétablie pour Fès.').waitFor();
 await city.fill('Al Hoceïma');
 await color.fill('#ff00bb');
 await page.getByRole('button',{name:'Enregistrer la couleur'}).click();
 assert.deepEqual(await page.evaluate(()=>window.patches),[
  {city:'fes',color:'#0000ff',expectedColor:'#abcd12'},
  {city:'fes',color:null,expectedColor:'#0000ff'},
  {city:'al hoceima',color:'#ff00bb',expectedColor:null},
 ]);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth));
 console.log('Couleurs de tri : recherche, ajout, modification, réinitialisation à 320 px.');
}finally{await browser?.close();await server.close()}
