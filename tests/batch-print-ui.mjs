import {chromium,devices} from 'playwright';
import {checkPrintedParcelQR} from './check-printed-parcel-qr.mjs';
import assert from 'node:assert/strict';
const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const mySite='22222222-2222-4222-8222-222222222222',foreignSite='33333333-3333-4333-8333-333333333333';
const user='11111111-1111-4111-8111-111111111111';
const alphabet=['B','A','C'];
const rows=alphabet.map((letter,index)=>({
 id:'44444444-4444-4444-8444-44444444444'+index,
 source_site_id:mySite,tracking_number:'TG-00A'+letter+'-CD34-EF56-AB78-CD90',
 status:['stored','draft','transit'][index],created_at:'2026-01-01T10:00:00.000Z',
 data:{ref:'LOT-'+letter,sender:{name:'Expéditeur fictif',address:'1 rue Fictive',city:'Paris'},recipient:{name:'Destinataire fictif',address:'2 rue Fictive',city:['Rabat','Fès','Meknès'][index]}},events:index===1?[]:[{status:'stored',location:index===0?'A-02':'Z-99',actorId:'TG-9901',at:'2026-01-01T10:00:00.000Z'}]
}));
const other={...rows[2],id:'44444444-4444-4444-8444-444444444449',source_site_id:foreignSite,data:{...rows[2].data,ref:'AUTRE-BUREAU'}};
try{
 for(const [role,width] of [['agency',320],['agency',1440],['carrier',390]]){
  const c=await browser.newContext({...(width<500?devices['Pixel 7']:{}),viewport:{width,height:820},locale:'fr-FR'});
  const p=await c.newPage(), requests=[], errors=[];
  p.setDefaultTimeout(7500);
  p.on('pageerror',err=>errors.push(err.message));
  let deny=false,changedOffice=false;
  await p.addInitScript(()=>{
   const open=window.open.bind(window);window.printed=0;
   window.open=(...args)=>{
    const target=open(...args);
    if(target)target.print=()=>{window.printed++;};
    return target;
   };
  });
  await p.route('https://*.supabase.co/**',route=>{
   const name=new URL(route.request().url()).pathname.split('/').pop(), args=route.request().postDataJSON();
   requests.push([name,args]);
   if(name==='cp_get_parcel'){
    const found=rows.find(row=>row.id===args.p_id);
    assert(found,'Seuls des colis du bureau affichés sont réinterrogés');
    return route.fulfill({json:deny&&found.id===rows[0].id?null:found});
   }
   const data={token:{access_token:'fixture',refresh_token:'fixture',expires_in:3600,user:{id:user}},user:{id:user,factors:[]},
    cp_my_actor:{user_id:user,role,site_id:changedOffice?foreignSite:mySite,operator_id:'TG-9901'},cp_my_admin:null,cp_activate_my_admin:false,cp_activate_my_admin_invite:false,
    cp_city_colors:{rabat:'#dd3c75',fes:'#295f8b'},
    cp_my_parcel_permissions:{correct_contacts:false},cp_page_parcels:args?.p_before_id?{parcels:[rows[2]],next_cursor:null}:
     {parcels:[rows[0],rows[1],other],next_cursor:{id:rows[1].id,created_at:rows[1].created_at}}};
   assert(Object.hasOwn(data,name),'Aucune écriture ni autre RPC : '+name);
   return route.fulfill({json:data[name]});
  });
  const button=name=>p.getByRole('button',{name,exact:true});
  await p.goto(url+'#equipe');
  await p.getByLabel('Courriel').fill('test@example.invalid');await p.getByLabel('Mot de passe').fill('mot de passe fictif');
  await button('Se connecter').click();
  if(role==='carrier'){
   await button('Scanner un colis').waitFor();
   assert.equal(await button('Impression par lot').count(),0);
   assert.equal(await button('Rechercher ou trier').count(),0);
   assert(!requests.some(([name])=>name==='cp_page_parcels'),'Le conducteur ne charge pas de liste');
   await c.close();
   continue;
  }
  await button('Rechercher ou trier').click();
  const search=p.getByRole('searchbox',{name:'Recherche dans les colis affichés'});
  const sort=p.getByLabel('Trier les colis affichés');
  await p.getByText('La recherche ne couvre que les colis déjà chargés.').waitFor();
  await search.fill('fes');
  assert.deepEqual(await p.locator('.cp-parcel-reference').allTextContents(),['LOT-A']);
  await search.fill('TG00ABCD34EF56AB78CD90');
  assert.deepEqual(await p.locator('.cp-parcel-reference').allTextContents(),['LOT-B']);
  await search.fill('A-02');
  assert.deepEqual(await p.locator('.cp-parcel-reference').allTextContents(),['LOT-B']);
  await p.getByText('A-02',{exact:true}).waitFor();
  await search.fill('Z-99');
  assert.equal(await p.locator('.cp-parcel-reference').count(),0,'Ancienne zone masquée pour un colis parti');
  await search.fill('lot-a');
  assert.deepEqual(await p.locator('.cp-parcel-reference').allTextContents(),['LOT-A']);
  await search.fill('');
  await sort.selectOption('status');
  assert.deepEqual(await p.locator('.cp-parcel-reference').allTextContents(),['LOT-A','LOT-B','AUTRE-BUREAU']);
  await sort.selectOption('city');
  await button('Impression par lot').click();
  const check=label=>p.getByRole('checkbox',{name:new RegExp('^Sélectionner le colis '+label)});
  assert.equal(await check('AUTRE-BUREAU').isEnabled(),false);
  assert.equal(await button('Aperçu du lot').isEnabled(),false);
  await check('LOT-B').check();
  await check('LOT-A').check();
  await search.fill('rabat');
  await p.getByText(/1 hors des résultats affichés/).waitFor();
  assert.equal(await check('LOT-A').count(),0);
  assert.deepEqual(await p.locator('.cp-parcel-reference').allTextContents(),['LOT-B']);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth));
  if(process.env.TEAM_DIR)await p.screenshot({path:process.env.TEAM_DIR+'/batch-'+width+'.png',scale:'css'});
  const marker=requests.length;
  await button('Aperçu du lot').click();
  await p.locator('.cp-preview-title [role=status]').getByText('1 page · 2 colis').waitFor();
  assert.equal(await p.locator('.cp-a4 .cp-label').count(),2);
  assert.deepEqual(await p.locator('.cp-city-stripe bdi').allTextContents(),['Fès','Rabat']);
  await checkPrintedParcelQR(p,[rows[0].id,rows[1].id],'Étiquettes A4 en lot');
  assert.equal(await p.evaluate(()=>window.printed),0,'Aucune impression sans validation dans l’aperçu');
  assert.deepEqual(requests.slice(marker).map(([name,args])=>name==='cp_get_parcel'?args.p_id:name),
   ['cp_my_actor',rows[1].id,rows[0].id]);
  await p.getByLabel('Format').selectOption('counter');
  await p.locator('.cp-preview-title [role=status]').getByText('3 pages · 2 colis').waitFor();
  assert.equal(await p.locator('.cp-receipt').count(),2);
  assert.equal(await p.locator('.cp-a4 .cp-label').count(),2);
  await checkPrintedParcelQR(p,[rows[0].id,rows[1].id],'Bons et étiquettes ensemble pour plusieurs colis individuels');
  await p.getByLabel('Format').selectOption('receipt');
  await p.locator('.cp-preview-title [role=status]').getByText('2 pages · 2 colis').waitFor();
  assert.equal(await p.locator('.cp-receipt').count(),2);
  const printWindow=p.waitForEvent('popup');
  await button('Imprimer').click();
  const printed=await printWindow;
  await p.waitForFunction(()=>window.printed===1);
  assert.equal(await printed.locator('.cp-print-isolated .cp-receipt').count(),2);
  await printed.close();
  await p.goBack();
  await check('LOT-B').waitFor();
  assert(await check('LOT-B').isChecked());
  await search.fill('');
  assert(await check('LOT-A').isChecked());
  await button('Charger les colis suivants').click();
  await check('LOT-C').waitFor();
  assert.equal(await check('LOT-C').isChecked(),false,'La pagination ne sélectionne aucun colis sans action');
  deny=true;
  await button('Aperçu du lot').click();
  await p.getByRole('alert').getByText(/Un colis de ce lot n’est plus disponible/).waitFor();
  assert.equal(await p.locator('.cp-preview-toolbar').count(),0,'Un seul colis devenu inaccessible bloque l’intégralité du lot');
  assert.equal(await p.evaluate(()=>window.printed),1);
  changedOffice=true;
  const beforeOfficeChange=requests.length;
  await button('Aperçu du lot').click();
  await p.getByRole('alert').getByText(/Votre accès au bureau a changé/).waitFor();
  assert.deepEqual(requests.slice(beforeOfficeChange).map(([name])=>name),['cp_my_actor']);
  assert.equal(await check('LOT-A').count(),0);
  assert.equal(await p.locator('.cp-parcel-row').count(),0,'La liste précédente disparaît si le bureau change');
  changedOffice=false;
  await button('Actualiser').click();
  await p.locator('.cp-parcel-row').filter({hasText:'LOT-A'}).click();
  await button('Étiquette QR').click();
  await p.locator('.cp-thermal').waitFor();
  assert.equal(await p.locator('.cp-thermal').count(),1,'Édition individuelle inchangée');
  await checkPrintedParcelQR(p,[rows[1].id],'Étiquette thermique individuelle');
  const help=p.getByText('Ancienne étiquette ?', {exact:false});
  assert.equal(await help.isVisible(),true,'L’aide des anciens QR s’affiche à l’écran');
  await p.emulateMedia({media:'print'});
  assert.equal(await help.isVisible(),false,'L’aide ne s’imprime pas sur l’étiquette');
  await p.emulateMedia({media:'screen'});
  await button('Retour').click();
  await button('Tout imprimer').click();
  await p.locator('.cp-receipt + .cp-a4 + .cp-slip').waitFor();
  await checkPrintedParcelQR(p,[rows[1].id],'Dossier complet d’un colis individuel');
  assert.deepEqual(errors,[]);
  await c.close();
  console.log(width+' px : recherche, tri, lot, refus hors bureau et réimpression individuelle vérifiés.');
 }
}finally{await browser.close();}
