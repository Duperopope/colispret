import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';

const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const id='44444444-4444-4444-8444-444444444444',site='22222222-2222-4222-8222-222222222222',user='11111111-1111-4111-8111-111111111111';
const token='fixture.'+Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url')+'.fixture';
const profile='88888888-8888-4888-8888-888888888888';
const first='77777777-7777-4777-8777-777777777777',second='66666666-6666-4666-8666-666666666666';
const parcel={id,origin_site_id:site,tracking_number:'TG-00AB-CD34-EF56-AB78-CD90',status:'received',created_at:'2026-01-01T10:00:00.000Z',
 data:{ref:'RAB-2601',sender:{name:'Déposant fictif',city:'Paris'},recipient:{name:'Client fictif',city:'Rabat'}},
 transport:{profile_id:profile,first_name:'Transporteur',last_name:'Fictif',vehicle_id:first,vehicle_identifier:'FOURGON-01'},
 events:[{status:'received',at:'2026-01-01T10:00:00.000Z',actorId:'TG-FICTIF'}]};
try{
 for(const width of [320,390,980,1440]){
  const context=await browser.newContext({...(width<500?devices['Pixel 7']:width===980?{hasTouch:true}:{}),viewport:{width,height:width===980?1900:820},locale:'fr-FR'});
  const p=await context.newPage(),mutations=[],pageErrors=[];
  p.setDefaultTimeout(7500);
  p.on('pageerror',err=>pageErrors.push(err.message));
  let shown=parcel,mode='no-alternative',readMode='ok',fleetId='FOURGON-01',fleetLabel='',created=0,refreshes=0;
  const fleetFirst=()=>({id:first,identifier:fleetId,label:fleetLabel});
  await p.route('https://*.supabase.co/**',route=>{
   const name=new URL(route.request().url()).pathname.split('/').pop();
   if(name==='cp_admin_team')return route.fulfill({json:{sites:[{id:site,active:true,kind:'both',name:'Agence fictive'}]}});
   if(name==='cp_transport_directory')return route.fulfill({json:{profiles:[
    {id:profile,first_name:'Transporteur',last_name:'Fictif',vehicles:[fleetFirst()]},
    ...(created?[{id:'44444444-5555-4444-8444-444444444444',first_name:'Omar',last_name:'Fictif',vehicles:[]}]:[])],carriers:[]}});
   if(name==='cp_save_transport_profile'){
    const a=route.request().postDataJSON(); assert.equal(a.p_first_name,'Omar');assert.equal(a.p_last_name,'Fictif');assert.equal(a.p_id,null);assert.equal(a.p_site_id,site);
    created++;return route.fulfill({json:{id:'44444444-5555-4444-8444-444444444444'}});
   }
   if(name==='cp_save_transport_vehicle'){
    const a=route.request().postDataJSON();assert.equal(a.p_id,first);assert.equal(a.p_profile_id,profile);
    fleetId=a.p_identifier;fleetLabel=a.p_label;
    return route.fulfill({json:{id:first}});
   }
   if(name==='cp_refresh_parcel_vehicle'){
    const a=route.request().postDataJSON();refreshes++;
    assert.deepEqual(a,{p_parcel_id:id,p_vehicle_id:first,p_expected_status:'received',p_expected_profile_id:profile,
     p_before:{identifier:'FOURGON-01',label:''},p_target:{identifier:'FOURGON-01-MAJ',label:'Fourgon blanc'}});
    assert.equal(shown.transport.vehicle_identifier,'FOURGON-01');
    shown={...shown,transport:{...shown.transport,vehicle_identifier:fleetId,vehicle_label:fleetLabel}};
    return route.fulfill({json:shown});
   }
   if(name==='cp_dispatch_options'){
    if(readMode==='failed')return route.fulfill({status:503,json:{message:'unavailable'}});
    return route.fulfill({json:{profiles:[
     {id:profile,vehicles:[fleetFirst(),...(mode==='no-alternative'?[]:[{id:second,identifier:'FOURGON-02',label:'Bleu'}])]},
     {id:'another-profile',vehicles:[{id:'forbidden',identifier:'AUTRE-BUREAU'}]}
    ],carriers:[],depots:[]}});
   }
   if(name==='cp_set_parcel_vehicle_checked'){
    const args=route.request().postDataJSON();mutations.push(args);
    assert.deepEqual(args,{p_parcel_id:id,p_vehicle_id:second,p_expected_vehicle_id:first,p_expected_status:'received',p_expected_profile_id:profile});
    if(mode==='vehicle-gone')return route.fulfill({status:400,json:{code:'22023',message:'vehicle_unavailable'}});
    if(mode==='write-race')return route.fulfill({status:400,json:{code:'40001',message:'parcel_vehicle_stale'}});
    if(mode==='wrong-response')return route.fulfill({json:shown});
    if(mode==='network-failure')return route.abort('failed');
    shown={...shown,transport:{...shown.transport,vehicle_id:second,vehicle_identifier:'FOURGON-02',vehicle_label:'Bleu'}};
    return route.fulfill({json:shown});
   }
   const data={token:{access_token:token,refresh_token:'fixture',expires_in:3600,user:{id:user}},user:{id:user,factors:[]},
    cp_my_actor:{user_id:user,role:'agency',site_id:site,operator_id:'TG-9901'},cp_my_admin:{role:'dev_admin'},
    cp_city_colors:{},cp_page_parcels:{parcels:[shown],next_cursor:null},cp_get_parcel:shown,cp_admin_held_parcels:{parcels:[],next_cursor:null}};
   assert(Object.hasOwn(data,name),'RPC imprévue : '+name);
   return route.fulfill({json:data[name]});
  });
  const button=(name,root=p)=>root.getByRole('button',{name,exact:true});
  await p.goto(url+'#equipe');
  await p.getByLabel('Courriel').fill('test@example.invalid');await p.getByLabel('Mot de passe').fill('mot de passe fictif');
  await button('Se connecter').click();
  const openParcel=()=>p.locator('.cp-parcel-row').filter({hasText:'RAB-2601'}).click();
  await openParcel();
  const section=p.getByRole('region',{name:'Transport',exact:true});
  const modal=p.getByRole('dialog',{name:'Véhicule du colis'});
  const open=()=>button('Modifier le véhicule',section).click();
  const save=button('Enregistrer le véhicule',modal);
  const review=button('Revérifier les véhicules',modal);
  const pick=()=>modal.locator('select[name=parcelVehicle]').selectOption(second);
  const alert=modal.getByRole('alert');
  const current=plate=>section.getByText(plate,{exact:true}).waitFor();
  await open();
  await modal.getByText('Le véhicule de cette fiche est déjà affecté à ce colis.').waitFor();
  const fit=await modal.evaluate(d=>{
   const rect=d.getBoundingClientRect(), viewport=window.visualViewport;
   return {left:rect.left,right:rect.right,width:viewport.width,scroll:d.scrollWidth,client:d.clientWidth,bodyScroll:document.documentElement.scrollWidth,zoom:getComputedStyle(d.closest('.tg-team.main')).zoom};
  });
  assert(fit.left>=-1&&fit.right<=fit.width+1&&fit.scroll<=fit.client+1&&fit.bodyScroll<=fit.width+1,JSON.stringify({width,...fit}));
  if(width===980)assert(fit.left>=6&&fit.right<=fit.width-6, 'Marge visible en mode site pour ordinateur : '+JSON.stringify(fit));
  assert.equal(await save.count(),0);
  await modal.getByText('FOURGON-01',{exact:true}).waitFor();
  assert.deepEqual(mutations,[]);
  await button('Ouvrir la fiche transporteur',modal).click();
  await button('Ajouter un véhicule').waitFor();
  await button('Retour au colis').click();
  await current('FOURGON-01');
  await open();
  await review.waitFor();
  readMode='failed';
  await review.click();
  await alert.waitFor();
  assert.deepEqual(mutations,[]);
  readMode='ok';mode='vehicle-gone';
  await review.click();
  await save.waitFor();
  assert.equal(await save.isEnabled(),false);
  assert.equal(await modal.getByText('AUTRE-BUREAU',{exact:true}).count(),0);
  await pick();
  await save.click();
  await alert.getByText('Ce véhicule n’est plus disponible',{exact:false}).waitFor();
  assert.equal(mutations.length,1);
  mode='wrong-response';
  await review.click();await pick();await save.click();
  await alert.getByText('Enregistrement non confirmé',{exact:false}).waitFor();
  assert.equal(mutations.length,2);
  mode='network-failure';
  await review.click();await pick();await save.click();
  await alert.getByText('Enregistrement non confirmé',{exact:false}).waitFor();
  assert.equal(mutations.length,3);
  mode='write-race';
  await review.click();await pick();await save.click();
  await alert.getByText('Ce colis a changé entre-temps',{exact:false}).waitFor();
  assert.equal(mutations.length,4);
  mode='save';
  await review.click();await pick();
  shown={...shown,status:'collected'};
  await save.click();
  await alert.getByText('Ce colis a changé entre-temps',{exact:false}).waitFor();
  assert.equal(mutations.length,4,'Aucune réaffectation après enlèvement');
  await review.click();
  await modal.getByText('Ce véhicule ne peut plus être modifié pour ce colis.').waitFor();
  await button('Fermer',modal).click();
  assert.equal(await button('Modifier le véhicule',section).count(),0);
  // Nouveau passage par la liste : un autre colis fictif restauré à la réception.
  shown=parcel;await button('Tous les colis').click();
  await p.reload();await openParcel();await open();
  await pick();await save.click();
  await p.getByText('Véhicule enregistré pour ce colis.').waitFor();
  await current('FOURGON-02');
  assert.equal(mutations.length,5);
  await button('Tous les colis').click();
  await openParcel();
  await current('FOURGON-02');
  await p.reload();
  const listRow=p.locator('.cp-parcel-row').filter({hasText:'RAB-2601'});
  await section.or(listRow).first().waitFor();
  if(await listRow.isVisible())await openParcel();
  await current('FOURGON-02');
  // The actual scenario: edit the sole fleet vehicle, then explicitly refresh the parcel.
  shown=parcel;mode='no-alternative';
  await p.reload();
  await section.or(listRow).first().waitFor();
  if(await listRow.isVisible())await openParcel();
  await current('FOURGON-01');
  await button('Créer une fiche transporteur',section).click();
  await p.getByLabel('Prénom',{exact:true}).fill('Omar');
  await p.getByLabel('Nom',{exact:true}).fill('Fictif');
  await button('Enregistrer').click();
  await p.getByRole('status').getByText('Fiche enregistrée.').waitFor();
  assert.equal(created,1);
  await button('Retour au colis').click();
  await current('FOURGON-01');
  await button('Ouvrir la fiche transporteur',section).click();
  await button('Modifier le véhicule FOURGON-01').click();
  await p.getByLabel('Identifiant du véhicule').fill('FOURGON-01-MAJ');
  await p.getByLabel('Description (facultatif)').fill('Fourgon blanc');
  await button('Enregistrer').click();
  await p.getByRole('status').getByText('Véhicule enregistré.',{exact:true}).waitFor();
  await button('Retour au colis').click();
  await current('FOURGON-01');
  await open();
  await modal.getByText('FOURGON-01-MAJ · Fourgon blanc',{exact:true}).waitFor();
  assert.equal(await modal.getByText('Aucun véhicule disponible pour ce transporteur.').count(),0);
  await button('Mettre à jour sur ce colis',modal).click();
  await current('FOURGON-01-MAJ'); assert.equal(refreshes,1);
  await p.reload();
  await section.or(listRow).first().waitFor();
  if(await listRow.isVisible())await openParcel();
  await current('FOURGON-01-MAJ');
  assert.deepEqual(pageErrors,[]);
  await context.close();
 }
 console.log('Véhicule du colis : parcours connecté sur mobile et bureau, succès confirmé, erreurs et affectations périmées vérifiés.');
}finally{await browser.close();}
