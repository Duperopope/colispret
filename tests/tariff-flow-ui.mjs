import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createServer} from 'vite';
const server=await createServer({server:{host:'127.0.0.1',port:0}});
let browser;
const office='fr-fixture',otherOffice='ma-fixture';
const otherRule={id:'ma-rule',officeId:otherOffice,agentId:null,city:null,direction:'MA-FR',currency:'MAD',rateMinorPerKg:500,minimumMinor:1000,minimumMode:'per_deposit',active:true,revision:1};
const rule={id:'fixture',officeId:office,agentId:null,city:null,direction:'FR-MA',currency:'EUR',rateMinorPerKg:100,minimumMinor:300,minimumMode:'per_deposit',active:true,revision:1};
try{
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 const url='http://127.0.0.1:'+server.httpServer.address().port+'/colispret/#equipe';
 for(const [role,aal] of [['admin','aal2'],['admin','aal1'],['staff','aal1']]){
  const context=await browser.newContext({viewport:{width:390,height:820}});
  const page=await context.newPage(),errors=[],calls=[];
  page.setDefaultTimeout(7500);page.on('pageerror',e=>errors.push(String(e)));
  const button=(name)=>page.getByRole('button',{name,exact:true});
  await page.route('https://*.supabase.co/**',async route=>{
   const name=new URL(route.request().url()).pathname.split('/').pop(); calls.push(name);
   const payload={token:{access_token:'fixture.'+Buffer.from(JSON.stringify({aal})).toString('base64url')+'.fixture',refresh_token:'fixture',user:{id:'fixture'}},
    user:{id:'fixture',factors:[]},cp_my_actor:{role:'agency',operator_id:'TG-9901',site_id:office},
    cp_my_admin:role==='admin'?{role:'dev_admin'}:null,cp_activate_my_admin:null,cp_activate_my_admin_invite:null,cp_activate_my_team:null,cp_activate_my_agency:null,cp_city_colors:{},cp_office_profiles:[],cp_page_parcels:{parcels:[],next_cursor:null},
    cp_admin_team:{sites:[{id:office,name:'Bureau fictif',kind:'agency',active:true},{id:otherOffice,name:'Deuxième bureau fictif',kind:'both',active:true}],operators:[],invites:[]},
    cp_pricing_admin_list:[rule],cp_pricing_my_rules:{officeId:office,agentId:'fixture',rules:[rule]},
    cp_dispatch_options:{depots:[{id:'d',name:'Dépôt fictif'}],profiles:[{id:'p',first_name:'Test',vehicles:[]}],carriers:[]}};
   if(name==='cp_pricing_admin_list'&&route.request().postDataJSON().p_site_id===otherOffice)return route.fulfill({json:[otherRule]});
   if(name==='cp_pricing_admin_save'){
    const args=route.request().postDataJSON(); assert.equal(args.p_expected_revision,1);assert.equal(args.p_minimum_mode,'per_parcel');
    return route.fulfill({json:{...rule,revision:2,minimumMode:'per_parcel'}});
   }
   if(!Object.hasOwn(payload,name))throw new Error('RPC inattendue: '+name);
   await route.fulfill({json:payload[name]});
  });
  await page.goto(url);await page.getByLabel('Courriel').fill('fixture@example.invalid');
  await page.getByLabel('Mot de passe').fill('mot de passe fictif');await button('Se connecter').click();
  if(role==='admin'){
   await button('Réglages').click();await button('Tarifs').click();
   if(aal==='aal1'){
    await page.getByRole('heading',{name:'Double vérification administrateur'}).waitFor();
    assert(!calls.some(c=>c.startsWith('cp_pricing_')));
   }else{
    await page.getByRole('heading',{name:'Tarifs de transport'}).waitFor();
    await page.getByLabel('Bureau de départ').selectOption(office);
    await button('Préparer un devis').click();
    const quote=page.getByRole('region',{name:'Devis indicatif'});
    await quote.getByLabel('Ville de destination').fill('Rabat');
    await quote.getByLabel('Nombre de colis').selectOption('2');
    await quote.getByLabel('Poids du colis 1 (kg)').fill('1');
    await quote.getByLabel('Poids du colis 2 (kg)').fill('1');
    await button('Calculer le devis').click();
    assert.match(await quote.locator('dl div').last().textContent(),/3,00/);
    await quote.getByText('Par bon de dépôt',{exact:true}).waitFor();
    assert(!calls.includes('cp_pricing_admin_save'));
    assert(!calls.some(c=>c.startsWith('cp_create')));
    const [quotePreview]=await Promise.all([page.waitForEvent('popup'),button('Voir le devis imprimable').click()]);
    await quotePreview.getByRole('heading',{name:'Devis indicatif'}).waitFor();
    await quotePreview.getByText('Bureau fictif',{exact:true}).waitFor();
    await quotePreview.getByText('Par bon de dépôt',{exact:true}).waitFor();
    await quotePreview.close();
    await quote.getByLabel('Sens du transport').selectOption('MA-FR');
    assert.equal(await button('Voir le devis imprimable').count(),0);
    await button('Calculer le devis').click();
    await quote.getByText('Aucun tarif ne correspond à ce trajet.',{exact:true}).waitFor();
    await button('Grille de tarifs').click();
    await page.getByRole('button',{name:'Modifier',exact:true}).click();
    await page.getByLabel('Appliquer le minimum').selectOption('per_parcel');
    await button('Enregistrer la règle').click();await page.getByText('Règle enregistrée.').waitFor();
    await button('Préparer un devis').click();
    await quote.getByLabel('Ville de destination').fill('Rabat');
    await quote.getByLabel('Nombre de colis').selectOption('2');
    await quote.getByLabel('Poids du colis 1 (kg)').fill('1');
    await quote.getByLabel('Poids du colis 2 (kg)').fill('1');
    await button('Calculer le devis').click();
    assert.match(await quote.locator('dl div').last().textContent(),/6,00/);
    await quote.getByText('Par colis',{exact:true}).waitFor();
    await page.getByLabel('Bureau de départ').selectOption(otherOffice);
    assert.equal(await button('Voir le devis imprimable').count(),0);
    await quote.getByLabel('Ville de destination').fill('Lyon');
    await quote.getByLabel('Sens du transport').selectOption('MA-FR');
    await quote.getByLabel('Poids du colis 1 (kg)').fill('3');
    await button('Calculer le devis').click();
    assert.match(await quote.locator('dl div').last().textContent(),/15,00/);
    await quote.getByText('Deuxième bureau fictif',{exact:true}).waitFor();
   }
  }else{
   await button('Réglages').click();
   assert.equal(await button('Tarifs').count(),0);
   await button('Colis').click();
   await button('Créer un colis').click();
   await page.locator('[name="recipient.city"]').fill('Rabat');
   await page.getByLabel('Nombre de colis sur ce bon').selectOption('2');
   await page.locator('[name="weight"]').fill('1');await page.locator('[name="weight-1"]').fill('1');
   await button('Estimer le prix du transport').click();
   await page.getByText('Montant indicatif. Ce n’est ni une facture ni un montant encaissé.').waitFor();
   assert.match(await page.getByText('Estimation du transport :').textContent(),/3,00/);
   await page.locator('[name="weight-1"]').fill('4');
   await button('Estimer le prix du transport').click();
   await page.getByText('Montant indicatif. Ce n’est ni une facture ni un montant encaissé.').waitFor();
   assert.match(await page.getByText('Estimation du transport :').textContent(),/5,00/);
   const [preview]=await Promise.all([page.waitForEvent('popup'),button('Voir l’estimation imprimable').click()]);
   await preview.getByRole('heading',{name:'Estimation non facturée'}).waitFor();
   assert.match(await preview.locator('.total dd').textContent(),/5,00.*€/);
   await preview.getByText('Rabat',{exact:true}).first().waitFor();
   await preview.evaluate(()=>{window.print=()=>{window.printRequested=true;};});
   await preview.getByRole('button',{name:'Imprimer l’estimation'}).click();
   assert.equal(await preview.evaluate(()=>window.printRequested),true);
   await preview.emulateMedia({media:'print'});
   assert.equal(await preview.locator('.toolbar').isVisible(),false);
   assert.equal(await preview.getByRole('heading',{name:'Estimation non facturée'}).isVisible(),true);
   assert.doesNotMatch(await preview.locator('body').textContent(),/TG-9901|fixture@example|TVA|Numéro de facture/i);
   assert.equal(await preview.evaluate(()=>window.opener),null);
   await preview.close();
   await page.locator('[name="weight-1"]').fill('2');
   assert.equal(await button('Voir l’estimation imprimable').count(),0);
   assert(!calls.some(c=>c.startsWith('cp_pricing_admin_')||c.startsWith('cp_create')));
  }
  assert.deepEqual(errors,[]);
  await context.close();
 }
 console.log('Réglages → Tarifs : admin AAL2, verrou MFA, édition, absence du menu opérateur et estimation multi-colis, aperçu imprimable sans facture ni écriture.');
}finally{await browser?.close();await server.close();}
