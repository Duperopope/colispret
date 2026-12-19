import {chromium,devices} from 'playwright';
import {qrDataUrl} from '../src/qr.js';
import assert from 'node:assert/strict';
const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const id='44444444-4444-4444-8444-444444444444',mySite='22222222-2222-4222-8222-222222222222',user='11111111-1111-4111-8111-111111111111';
const token='fixture.'+Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url')+'.fixture';
const tracking='TG-00AB-CD34-EF56-AB78-CD90';
const driverQr=Buffer.from((await qrDataUrl('CP1:'+id)).split(',')[1],'base64');
const parcel={id,source_site_id:mySite,tracking_number:tracking,status:'draft',created_at:'2026-01-01T10:00:00.000Z',
 data:{ref:'RAB-2601',sender:{name:'Expéditeur fictif',address:'1 rue Fictive',city:'Paris'},recipient:{name:'Destinataire fictif',address:'2 rue Fictive',city:'Rabat'}},
 transport:{profile_id:'mock-profile',first_name:'Transporteur',last_name:'Fictif',vehicle_identifier:'FOURGON-07'},events:[]};
try{
 for(const [role,owner,width,language,heldFlow] of [['agency',true,320,'fr'],['agency',true,1440,'fr'],['agency',true,390,'ary'],['agency',false,390,'fr'],['carrier',false,390,'fr'],['agency',true,390,'fr',true],['carrier',false,390,'fr',true]]){
  const c=await browser.newContext({...(width<500?devices['Pixel 7']:{}),viewport:{width,height:820},locale:'fr-FR'});
  const p=await c.newPage(), requests=[], errors=[];
  p.setDefaultTimeout(7500);
  p.on('pageerror',err=>errors.push(err.message));
  let shown=role==='carrier'?{...parcel,status:'stored',data:{sender:{city:'Paris'},recipient:{city:'Rabat'}},events:[{status:'stored',at:'2026-01-01T10:00:00.000Z',actorId:'TG-FICTIF',location:'A-02'}]}:parcel;
  if(heldFlow)shown={...shown,status:role==='carrier'?'stored':'labelled',operational_hold:role==='carrier'};
  let operations={revision:0,held:false,note:'',history:[]};
  const mutations=[],destinationChanges=[];let routeChoices=false;
  await p.route('https://*.supabase.co/**',route=>{
   const name=new URL(route.request().url()).pathname.split('/').pop();
   requests.push(name);
   if(name==='cp_admin_parcel_destination_options')return route.fulfill({json:{
    current_destination:{id:'old',name:'Dépôt actuel fictif'},status:shown.status,eligible:true,reason:null,
    custody_confirmation_required:true,destinations:routeChoices?[{id:'new',name:'Nouveau dépôt fictif'}]:[]
   }});
   if(name==='cp_admin_reassign_parcel_destination'){
    const args=route.request().postDataJSON();destinationChanges.push(args);
    assert.deepEqual(args,{p_parcel_id:id,p_expected_destination:'old',p_new_destination:'new',p_expected_status:'labelled',
     p_reason:'Réaffectation vérifiée',p_custody_confirmed:true});
    shown={...shown,depot_site_id:'new'};return route.fulfill({json:{current_destination:{id:'new',name:'Nouveau dépôt fictif'},status:'labelled'}});
   }
   if(name==='cp_admin_parcel_removal_options')return route.fulfill({json:{action:'delete',status:'draft',status_revision:0,revision:0,blocked:null}});
   if(name==='cp_admin_parcel_operations')return route.fulfill({json:operations});
   if(name==='cp_admin_held_parcels')return route.fulfill({json:{parcels:shown.operational_hold?[shown]:[],next_cursor:null}});
   if(name==='cp_admin_update_parcel_operations'){
    const args=route.request().postDataJSON();mutations.push(args);
    assert.deepEqual(args,{p_parcel_id:id,p_expected_revision:operations.revision,p_held:args.p_held,p_note:'',p_reason:'Contrôle du colis'});
    operations={revision:operations.revision+1,held:args.p_held,note:'',history:[]};
    shown={...shown,operational_hold:args.p_held};return route.fulfill({json:operations});
   }
   const data={token:{access_token:token,refresh_token:'fixture',expires_in:3600,user:{id:user}},user:{id:user,factors:[]},
    cp_my_actor:{user_id:user,role,site_id:mySite,operator_id:'TG-9901'},cp_my_admin:owner?{role:'dev_admin'}:null,cp_activate_my_admin:false,cp_activate_my_admin_invite:false,
    cp_my_parcel_permissions:{correct_contacts:false},cp_city_colors:{rabat:'#dd3c75'},cp_page_parcels:{parcels:[shown],next_cursor:null},cp_get_parcel:shown};
   assert(Object.hasOwn(data,name),'Aucune écriture ni RPC non prévue : '+name);
   return route.fulfill({json:data[name]});
  });
  const button=(name,root=p)=>root.getByRole('button',{name,exact:true});
  await p.goto(url+'#equipe');
  await p.getByLabel('Courriel').fill('test@example.invalid');await p.getByLabel('Mot de passe').fill('mot de passe fictif');
  await button('Se connecter').click();
  if(heldFlow&&role==='carrier'){
   await button('Scanner un colis').waitFor();
   assert.equal(await p.locator('.cp-parcel-row').count(),0);
   assert.equal(await button('Colis mis de côté').count(),0);
   await c.close();continue;
  }
  if(role==='carrier'){
   await button('Scanner un colis').click();
   await p.getByLabel('Photo du QR du colis').setInputFiles({name:'qr.png',mimeType:'image/png',buffer:driverQr});
  }else await p.locator('.cp-parcel-row').filter({hasText:'RAB-2601'}).click();
  const detail=p.locator('.cp-parcel-detail');
  await detail.getByRole('heading',{name:role==='carrier'?tracking:'RAB-2601',exact:true}).waitFor();
  if(language==='ary')await button('الدارجة المغربية').click();
  const t=(fr,ary)=>language==='ary'?ary:fr;
  const identity=detail.locator('.cp-detail-identity'),next=detail.locator('.cp-detail-next');
  await next.waitFor();
  if(role==='carrier')assert.equal(await identity.locator('h2 bdi').innerText(),tracking);
  else{assert.equal(await identity.locator('.cp-detail-tracking bdi').innerText(),tracking);
   assert.equal(await identity.locator('.cp-detail-tracking bdi').getAttribute('dir'),'ltr');}
  assert.equal(await identity.locator('.status').count(),1);
  assert((await identity.boundingBox()).y<(await next.boundingBox()).y);
  assert(await p.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth));
  assert.equal(await p.locator('#contenu').getAttribute('dir'),language==='ary'?'rtl':'ltr');

  const docs=detail.getByRole('region',{name:t('Documents du colis','وثائق الكولي'),exact:true});
  const admin=detail.getByRole('region',{name:t('Administration du colis','تسيير الكولي'),exact:true});
  if(role==='agency'){
   assert.equal(await docs.count(),1);
   assert.equal(await docs.getByRole('button').count(),4);
   await button(t('Tout imprimer','طبع كولشي'),docs).waitFor();
   await button(t('Bon de livraison','وصل التسليم'),docs).waitFor();
   if(heldFlow){
    await button('Administration',detail).click();
    await button('Changer le bureau d’arrivée',admin).click();
    const destination=p.getByRole('dialog',{name:'Changer le bureau d’arrivée'});
    await destination.getByText(/Aucun autre bureau d’arrivée actif et compatible/).waitFor();
    assert.equal(await destinationChanges.length,0);
    await p.keyboard.press('Escape');
    routeChoices=true;
    await button('Changer le bureau d’arrivée',admin).click();
    await destination.getByLabel('Nouveau bureau d’arrivée').selectOption('new');
    await destination.getByLabel('Motif de l’intervention').fill('Réaffectation vérifiée');
    const confirmDestination=button('Confirmer le nouveau bureau',destination);
    assert.equal(await confirmDestination.isEnabled(),false);
    await destination.getByLabel('Je confirme que le colis est encore au bureau de départ.').check();
    await confirmDestination.click();
    await admin.getByText('Nouveau dépôt fictif',{exact:true}).waitFor();
    assert.equal(destinationChanges.length,1);
    await button('Interventions administrateur',admin).click();
    await button('Mettre de côté',admin).click();
    assert.equal(await mutations.length,0);
    await admin.getByLabel('Motif de l’intervention').fill('Contrôle du colis');
    if(process.env.TEAM_DIR)await p.screenshot({path:process.env.TEAM_DIR+'/mettre-de-cote-exemple.png',scale:'css'});
    await button('Confirmer la mise de côté',admin).click();
    await next.getByText('Ce colis est mis de côté. L’enlèvement est bloqué.').waitFor();
    await button('Tous les colis',detail).click();
    assert.equal(await p.locator('.cp-parcel-row').count(),0);
    await button('Colis mis de côté').click();
    await p.locator('.cp-parcel-row').filter({hasText:'RAB-2601'}).click();
    await button('Administration',detail).click();
    await button('Interventions administrateur',admin).click();
    await button('Remettre dans le circuit',admin).click();
    await admin.getByLabel('Motif de l’intervention').fill('Contrôle du colis');
    await button('Confirmer la remise en circuit',admin).click();
    await admin.getByText('Colis remis dans le circuit.').waitFor();
    await button('Tous les colis',detail).click();
    await p.locator('.cp-parcel-row').filter({hasText:'RAB-2601'}).waitFor();
    assert.deepEqual(mutations.map(m=>m.p_expected_revision),[0,1]);
    assert.deepEqual(errors,[]);
    await c.close();continue;
   }
   assert.equal(await next.getByRole('button').first().isEnabled(),false,'La réception exige toujours la vérification');
   if(owner){
    assert.equal(await admin.count(),1);
    assert.equal(await admin.getByRole('button').count(),3);
   }else assert.equal(await admin.count(),0,'Les droits d’admin ne sont pas donnés aux agents');
   if(process.env.TEAM_DIR&&owner){
    const scroller=p.locator('#contenu');
    await scroller.evaluate(el=>el.scrollTop=0);
    await p.screenshot({path:process.env.TEAM_DIR+'/parcel-detail-'+language+'-'+width+'.png',scale:'css'});
   }
   const adminJump=button(t('Administration','التسيير'),detail);
   assert.equal(await adminJump.count(),owner?1:0);
   if(owner){
    await adminJump.click();
    assert(await admin.evaluate(el=>document.activeElement===el),'Raccourci : transfert de focus à la section administrative');
    if(process.env.TEAM_DIR)await p.screenshot({path:process.env.TEAM_DIR+'/parcel-admin-'+language+'-'+width+'.png',scale:'css'});
   }
   if(language==='fr'){
    await button('Tout imprimer',docs).click();
    await p.locator('.cp-receipt + .cp-a4 + .cp-slip').waitFor();
    assert.equal(await p.locator('.cp-sheet').count(),3,'Dossier A4 : une page par type, sans thermique');
    assert.equal(await p.locator('.cp-a4 img.cp-qr').count(),1);
    assert.equal(await p.locator('.cp-sheet.cp-thermal').count(),0);
    await p.keyboard.press('Escape');
    await docs.waitFor();
    await button('Bon de livraison',docs).click();
    await p.locator('.cp-slip').waitFor();
    assert.equal(await p.locator('.cp-sheet').count(),1);
    await p.keyboard.press('Escape');
    await docs.waitFor();
    await button('Bon de dépôt',docs).click();
    await p.locator('.cp-receipt').waitFor();
    await p.keyboard.press('Escape');
    await docs.waitFor();
    await button('Étiquette QR',docs).click();
    await p.locator('.cp-thermal').waitFor();
    await p.keyboard.press('Escape');
    await docs.waitFor();
    if(owner){
     await button('Supprimer le brouillon',admin).click();
     const confirmation=p.getByRole('dialog',{name:'Supprimer ce brouillon ?'});
     await confirmation.waitFor();
     await button('Annuler',confirmation).click();
     await confirmation.waitFor({state:'hidden'});
     assert.equal(requests.includes('cp_admin_apply_parcel_removal'),false);
    }
   }
  }else{
   assert.equal(await docs.count(),0);
   assert.equal(await admin.count(),0);
   assert.equal(await button('Confirmer l’enlèvement',next).isEnabled(),true);
   assert.equal(requests.includes('cp_page_parcels'),false);
   assert.equal(await detail.getByText('Adresse privée fictive').count(),0);
  }
  assert.deepEqual(errors,[]);
  await c.close();
  console.log(role,owner?'admin':'sans admin',width+'px',language+': statut, numéro, prochaine étape, documents et accès vérifiés.');
 }
}finally{await browser.close();}
