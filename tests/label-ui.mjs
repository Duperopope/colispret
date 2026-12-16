import {createServer} from 'vite';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const server=await createServer({server:{host:'127.0.0.1',port:0}});
let browser;
try{
 await server.listen();
 browser=await chromium.launch();
 const page=await browser.newPage({viewport:{width:390,height:860},locale:'fr-FR'});
 page.setDefaultTimeout(5000);
 const click=name=>page.getByRole('button',{name,exact:true}).click();
 await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/colispret/#local');
 await click('Nouveau colis');
 for(const [k,v] of Object.entries({name:'Amel Exemple',address:'13 allée des Essais',postalCode:'30000',city:'Fès',country:'Maroc'}))await page.locator('[name="'+k+'"]').fill(v);
 await page.getByLabel('Fragile',{exact:true}).check();
 await page.getByLabel('Couleur de la ville').fill('#f5b400');
 await click('Créer le colis');
 await page.getByRole('button',{name:'Imprimer l’étiquette'}).waitFor();
 await page.reload();
 await page.locator('button.record').first().click();
 await click('Imprimer l’étiquette');
 for(const format of ['a4','thermal']){
  await page.locator('#cp-print-format').selectOption(format);
  const label=page.locator('.cp-'+format+' .cp-label');
  await label.waitFor();
  assert.equal(await label.locator('.cp-city-stripe bdi').textContent(),'Fès');
  assert.match(await label.textContent(),/Fragile/);
  assert.equal(await label.evaluate(el=>getComputedStyle(el).borderTopColor),'rgb(245, 180, 0)');
  assert.equal(await label.locator('.cp-city-stripe bdi').evaluate(el=>getComputedStyle(el).color),'rgb(0, 0, 0)');
 }
 console.log('Couleur + Fragile après rechargement, A4 et thermique : OK.');
}finally{await browser?.close();await server.close()}
