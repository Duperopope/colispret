import {createServer} from 'vite';
import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
const server=await createServer({server:{host:'127.0.0.1',port:0}});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 const base='http://127.0.0.1:'+server.httpServer.address().port+'/colispret/';
 for(const profile of [{...devices['Pixel 7'],viewport:{width:320,height:780}},{viewport:{width:1440,height:900}}]){
 const page=await browser.newPage({...profile,locale:'fr-FR'});
 page.setDefaultTimeout(7500);
 await page.goto(base+'tests/fixtures/city-settings.html');
 const city=page.getByLabel('Chercher ou ajouter une ville');
 await city.fill('fes');
 await page.getByRole('button',{name:'Fès Personnalisée'}).click();
 const open=page.getByRole('button',{name:'Choisir une couleur'});
 const dialog=page.getByRole('dialog',{name:'Choisir une couleur'});
 const color=page.getByLabel('Couleur personnalisée');
 const use=page.getByRole('button',{name:'Utiliser cette couleur'});
 const save=page.getByRole('button',{name:'Enregistrer la couleur'});
 const preview=page.locator('.cp-city-swatch');
 await open.click();
 assert.equal(await dialog.locator('[data-city-color]').count(),126);
 if(process.env.TEAM_DIR)await page.screenshot({path:process.env.TEAM_DIR+'/palette-'+profile.viewport.width+'.png',scale:'css'});
 assert.equal(await color.inputValue(),'#abcd12');
 const group=dialog.getByRole('group',{name:'Palette de couleurs'});
 assert(await group.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'La palette ne défile pas sur les côtés');
 const filter=dialog.getByRole('combobox',{name:'Famille de couleurs'});
 await filter.selectOption('bleus');
 assert.equal(await dialog.locator('[data-city-color]').count(),18);
 await dialog.getByRole('button',{name:'Bleus et turquoises 5 #1f80bf'}).waitFor();
 const tile=dialog.getByRole('button',{name:'Bleu royal #326cec'});
 const box=await tile.boundingBox();
 assert(box&&box.width>=44&&box.height>=44);
 await page.keyboard.press('Escape');
 await dialog.waitFor({state:'hidden'});
 assert(await open.evaluate(el=>document.activeElement===el));
 assert.deepEqual(await page.evaluate(()=>window.patches),[]);
 await open.click();
 await filter.selectOption('bleus');
 await tile.click();
 assert.equal(await preview.evaluate(el=>el.style.backgroundColor),'rgb(50, 108, 236)');
 assert.deepEqual(await page.evaluate(()=>window.patches),[]);
 await open.click();
 assert.equal(await tile.getAttribute('aria-pressed'),'true');
 await color.fill('faulT!');
 assert.equal(await use.isEnabled(),false);
 await color.fill('0000FF');
 await color.press('Enter');
 await dialog.waitFor({state:'hidden'});
 assert.equal(await preview.evaluate(el=>el.style.backgroundColor),'rgb(0, 0, 255)');
 await save.click();
 await page.getByRole('status').getByText('Couleur enregistrée pour Fès.').waitFor();
 await page.getByRole('button',{name:'Rétablir la couleur automatique'}).click();
 await page.getByRole('status').getByText('Couleur automatique rétablie pour Fès.').waitFor();
 await city.fill('Al Hoceïma');
 await open.click();
 await color.fill('#ff00bb');
 await use.click();
 await save.click();
 assert.deepEqual(await page.evaluate(()=>window.patches),[
  {city:'fes',color:'#0000ff',expectedColor:'#abcd12'},
  {city:'fes',color:null,expectedColor:'#0000ff'},
  {city:'al hoceima',color:'#ff00bb',expectedColor:null},
 ]);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth));
 await page.close();
 console.log(profile.viewport.width+' px : 126 couleurs, filtre, aperçu, annulation et valeur personnalisée, recherche et réinitialisation.');
 }
}finally{await browser?.close();await server.close()}
