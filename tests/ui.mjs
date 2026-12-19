import {chromium} from 'playwright';
import {strict as assert} from 'node:assert';
import {readFile,mkdir} from 'node:fs/promises';
const base=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
const out=process.env.CAPTURES;
if(out)await mkdir(out,{recursive:true});
const axe=await readFile('node_modules/axe-core/axe.min.js','utf8');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const violations=[];
try{
 for(const width of [320,390,1440]){
  const context=await browser.newContext({viewport:{width,height:width===320?680:910},reducedMotion:'reduce',locale:'fr-FR'});
  const p=await context.newPage(),errors=[];
  p.setDefaultTimeout(7500);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('request',r=>{if(/^https?:/.test(r.url())&&(!r.url().startsWith(base)||r.method()!=='GET'||r.url().includes('?')))errors.push('Requête imprévue '+r.url())});
  const btn=name=>p.getByRole('button',{name,exact:true});
  const click=name=>btn(name).click();
  const nativeBack=()=>p.evaluate(()=>window.dispatchEvent(new Event('colispret-native-back',{cancelable:true})));
  const field=(name,value)=>p.locator('[name="'+name+'"]').fill(value);
  async function check(name){
   await p.evaluate(()=>document.fonts.ready);
   const overflow=await p.evaluate(()=>[document.body,...document.querySelectorAll('dialog[open]')].some(e=>e.scrollWidth>e.clientWidth+1));
   assert(!overflow,'débordement '+width+' '+name);
   if(out)await p.screenshot({path:out+'/'+name+width+'.png'});
   if(width!==390){
    if(!await p.evaluate(()=>!!window.axe))await p.evaluate(axe);
    const issues=await p.evaluate(async()=>(await window.axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>[v.id,v.nodes.slice(0,2).map(n=>n.target+' '+n.failureSummary)]));
    if(issues.length){violations.push([width,name,issues]);console.log(name,JSON.stringify(issues))}
   }
  }
  await p.goto(base);
  await p.getByRole('link',{name:'Espace équipe',exact:true}).waitFor();
  assert.equal(await p.getByRole('button',{name:'Destinataires',exact:true}).count(),0);
  assert.equal(await p.getByRole('button',{name:'Nouveau colis',exact:true}).count(),0);
  await p.getByRole('link',{name:'Mode local',exact:true}).click();
  await p.getByRole('heading',{name:'Mes colis',exact:true}).waitFor();
  await p.goto(base+'#installer');
  await p.getByRole('dialog',{name:'Installation et partage'}).waitFor();
  await check('installer');
  if(width===390)assert.equal(await nativeBack(),false);
  else await p.keyboard.press('Escape');
  await p.getByRole('dialog').waitFor({state:'detached'});
  assert.equal(await nativeBack(),true);
  await p.getByText('Du premier colis à l’étiquette.').waitFor();
  await p.locator('.brand img').evaluate(async image=>{await image.decode();if(!image.naturalWidth)throw Error('Logo absent')});
  await check('accueil');await click('Voir un exemple');
  await p.locator('.cp-slip').first().waitFor();
  if(width===390)assert.equal(await nativeBack(),false);
  else await click('Retour');
  await click('Nouveau colis');await check('saisie');
  for(const [k,v] of Object.entries({name:'Amel Exemple',address:'13 allée des Essais',postalCode:'69007',city:'Lyon',weight:'1.275',order:'ESSAI-07',tracking:'SUIVI-22',carrier:'Test'}))await field(k,v);
  await click('Renseigner l’expéditeur');
  for(const [k,v] of Object.entries({name:'Sam Exemple',address:'1 rue Fictive',postalCode:'42000',city:'Saint-Étienne'}))await p.locator('[name="'+k+'"]').nth(1).fill(v);
  await click('Ajouter un article');await field('itemName','Tapis en coton');await field('quantity','2');await p.locator('textarea').fill('note confidentielle');
  await click('Créer le colis');await p.getByRole('dialog',{name:'CP-000001'}).waitFor();
  const qr=await p.getByAltText('QR du colis CP-000001').getAttribute('src');
  await check('fiche');
  await p.getByLabel(/Matricule ·/).fill('TG-0042');
  await p.getByLabel(/vérifié le contenu/).check();
  await click('Confirmer la réception');
  await btn('Étiquette apposée').waitFor();
  await click('Imprimer l’étiquette');
  for(const format of ['a4','thermal','receipt','slip','manifest']){
   await p.locator('#cp-print-format').selectOption(format);
   await p.locator('.cp-'+format).first().waitFor();
   const text=await p.locator('.cp-print-root').textContent();
   assert(text.includes('Amel Exemple')&&!text.includes('note confidentielle'));
   if(format==='slip')assert(text.includes('Tapis en coton'));
   if(format==='a4')await check('impression');
   if(out&&width===1440)await p.pdf({path:out+'/'+format+'.pdf',preferCSSPageSize:true,printBackground:true});
  }
  await p.keyboard.press('Escape');await p.getByText('Déposé au bureau',{exact:true}).filter({visible:true}).waitFor();await check('colis');
  await click('Scanner');await check('scan');
  await p.locator('.cp-scan input[type=file]').setInputFiles({name:'code.png',mimeType:'image/png',buffer:Buffer.from(qr.split(',')[1],'base64')});
  await p.getByRole('dialog',{name:'CP-000001'}).waitFor();await click('Dupliquer');
  assert.equal(await p.locator('[name=tracking]').inputValue(),'');
  await click('Créer le colis');await p.getByRole('dialog',{name:'CP-000002'}).waitFor();await click('Fermer');
  await p.getByLabel('Tout sélectionner',{exact:false}).check();await click('Imprimer (2)');
  await p.locator('.cp-sheet').first().waitFor();
  await p.locator('#cp-print-offset').selectOption('3');await p.getByText('2 pages · 2 colis',{exact:true}).waitFor();
  await click('Retour');await click('Données locales');await click('Ouvrir le carnet local');await check('clients');
  assert.equal(await p.locator('.records li').count(),1);
  await p.locator('.record').click();await click('Modifier');await field('city','Grenoble');await click('Enregistrer');await click('Fermer');
  await click('Colis locaux');assert.equal(await p.getByText('69007 Lyon',{exact:true}).count(),2);
  await p.getByLabel('Filtrer par statut').selectOption('received');assert.equal(await p.locator('.records li').count(),1);
  await click('Données locales');await check('donnees');await click('Colis locaux');
  await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
  await context.setOffline(true);await p.reload();await p.locator('.records li').first().waitFor();
  assert.equal(await p.locator('.records li').count(),2);
  await click('Données locales');await click('Crédits et licences');
  await p.locator('dialog .licenses').waitFor();
  assert.match(await p.locator('dialog .licenses').innerText(),/OFL-1.1/);
  await click('Fermer');await click('Colis locaux');
  await click('Scanner');await p.locator('#cp-scan-reference').fill('cp-000002');await click('Retrouver');await click('Supprimer');await click('Supprimer');
  await p.locator('.records li').nth(1).waitFor({state:'detached'});
  assert.equal(await p.locator('.records li').count(),1);
  assert.deepEqual(errors,[]);await context.close();console.log(width+'px • colis, adresses, QR, impression, hors ligne, accessibilité');
 }
 assert.deepEqual(violations,[]);
}finally{await browser.close()}
