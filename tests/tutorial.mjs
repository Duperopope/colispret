import {chromium,firefox,webkit} from 'playwright';
import {strict as assert} from 'node:assert';
import {readFile,mkdir} from 'node:fs/promises';

const engine=process.env.TEST_ENGINE||'chromium';
const base=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
const out=process.env.CAPTURES;
if(out)await mkdir(out,{recursive:true});
const axe=await readFile('node_modules/axe-core/axe.min.js','utf8');
const browser=await ({chromium,firefox,webkit}[engine]).launch();
try{
 for(const width of (engine==='chromium'?[320,390,768,1440]:[390,1440])){
  const c=await browser.newContext({viewport:{width,height:width===320?656:890},locale:'fr-FR'});
  const p=await c.newPage();p.setDefaultTimeout(10000);
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url())&&(!r.url().startsWith(base)||r.method()!=='GET'||r.url().includes('?')))errors.push('Requête imprévue '+r.url())});
  await p.addInitScript(()=>{
   window.testDBReads=0;window.sharedText='';
   const open=IDBFactory.prototype.open;
   IDBFactory.prototype.open=function(...args){window.testDBReads++;return open.apply(this,args)};
   Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.sharedText=text}}});
  });
  const button=name=>p.getByRole('button',{name,exact:typeof name==='string'});
  const click=name=>button(name).click();
  async function check(name){
   await p.evaluate(()=>document.fonts.ready);
   assert(await p.evaluate(()=>document.body.scrollWidth<=document.documentElement.clientWidth+1),name+' dépasse la page à '+width+'px');
   if(out)await p.screenshot({path:out+'/demo-'+engine+'-'+name+width+'.png'});
   if(engine==='chromium'){
    if(!await p.evaluate(()=>!!window.axe))await p.evaluate(axe);
    const issues=await p.evaluate(async()=>(await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>[v.id,v.nodes.slice(0,2).map(n=>n.target+' '+n.failureSummary)]));
    assert.deepEqual(issues,[],name+' '+width+'px '+JSON.stringify(issues));
   }
  }
  await p.goto(base+'#demo');
  await p.locator('.cp-thermal').waitFor();
  await check('essai');
  assert.match(await p.locator('.cp-label').textContent(),/Camille Exemple/);
  await button(/Sacha Démo/).focus();await p.keyboard.press('Enter');
  await p.locator('.cp-label').filter({hasText:'Sacha Démo'}).waitFor();
  await click(/Planche A4/);await click('En bas à droite');
  await p.locator('.cp-slot-blank').nth(2).waitFor();
  assert.match(await p.locator('.cp-slot').last().textContent(),/Nantes/);
  await check('planche');
  await click('Aperçu et impression');await p.locator('body>.cp-print-root .cp-slot-blank').nth(2).waitFor();
  assert.equal(await p.locator('#cp-print-offset').inputValue(),'3');
  assert.match(await p.locator('body>.cp-print-root').textContent(),/Sacha Démo/);
  await check('imprimer');
  await p.keyboard.press('Escape');
  await p.locator('.try-fit .cp-a4').waitFor();
  assert.equal(await p.locator('body>.cp-print-root').count(),0);
  assert.equal(await p.evaluate(()=>document.activeElement?.textContent),'Aperçu et impression');
  await click(/Bon de livraison/);await p.locator('.try-fit .cp-slip').waitFor();
  assert.match(await p.locator('.cp-table').textContent(),/Carnet de voyage/);
  await click('Copier le lien de l’essai');
  assert.equal(await p.evaluate(()=>window.sharedText),'https://duperopope.github.io/colispret/#demo');
  await click('Recommencer');await p.locator('.cp-thermal').waitFor();
  assert.match(await p.locator('.cp-label').textContent(),/Camille Exemple/);
  assert.equal(await p.evaluate(()=>window.testDBReads),0,'l’essai direct doit fonctionner sans lire le carnet');
  await click('Créer mon colis');
  await p.getByRole('dialog',{name:'Nouveau colis'}).waitFor();
  for(const name of ['name','address','city','order','tracking'])assert.equal(await p.locator('[name='+name+']').inputValue(),'');
  for(const [name,value] of Object.entries({name:'Exemple personnel',address:'1 rue du test',city:'Lyon',postalCode:'69007'}))await p.locator('[name='+name+']').fill(value);
  await click('Créer le colis');await p.getByRole('dialog',{name:'CP-000001'}).waitFor();await click('Fermer');
  await p.getByRole('searchbox').fill('personnel');await p.locator('.cb input').check();
  await click('Essai guidé');await p.locator('.try-fit .cp-thermal').waitFor();
  assert(!(await p.getByRole('main').innerText()).includes('Exemple personnel'));
  await click(/Sacha Démo/);await p.locator('.cp-label').filter({hasText:'Sacha Démo'}).waitFor();
  if(width===390)assert.equal(await p.evaluate(()=>window.dispatchEvent(new Event('colispret-native-back',{cancelable:true}))),false);
  else await click('Quitter l’essai');
  await p.getByRole('searchbox').waitFor();
  assert.equal(await p.getByRole('searchbox').inputValue(),'personnel');
  assert(await p.locator('.cb input').isChecked());
  assert.equal(await p.locator('.records li').count(),1);
  await click('Données locales');await click('Ouvrir le carnet local');assert.equal(await p.locator('.records li').count(),1);
  assert.match(await p.locator('.record').textContent(),/Exemple personnel/);
  if(engine==='chromium'){
   await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));await c.setOffline(true);
   await p.goto(base+'#demo');await p.reload();
   await p.locator('.cp-thermal').waitFor();await click(/Planche A4/);await p.locator('.cp-a4').waitFor();
   await p.keyboard.press('Escape');await p.locator('.record').waitFor();
   assert.equal(await p.locator('.records li').count(),1);
  }
  assert.deepEqual(errors,[]);
  console.log(engine,width,'essai direct, clavier, trois documents, choix A4, partage, données et sortie OK');
  await c.close();
 }
}finally{await browser.close()}
