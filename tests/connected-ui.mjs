// Disposable browser test; intercepts cloud requests. No user account or real backend writes.
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {qrDataUrl} from '../src/qr.js';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const context=await browser.newContext({viewport:{width:390,height:820}});
const p=await context.newPage();
p.setDefaultTimeout(7500);
const dualControl=process.env.TEST_DUAL_PICKUP==='1';
const namedReserve=dualControl;
let clearance=false, approvals=0;
let inspection={required:true,revision:0,outcome:null};
const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
const id='c26e18ea-935a-4a36-8396-d183caa102fd',site='e768303a-ef66-4bfc-b36e-cdfe8afbf9c8',driver='48bd2807-e4cf-4fc7-b6ab-1a25b109ba89', agency='11e3da99-e56a-4245-bd2e-86690da01f9f';
const profile='bbbc0300-7c75-4aad-a16c-f4ad24350000',vehicle='bbbc0300-7c75-4aad-a16c-f4ad24350001';
const transport={profile_id:profile,first_name:'Nabil',last_name:'Essai',company:'',vehicle_id:vehicle,vehicle_identifier:'FOURGON-07'};
const trackingNumber='TG-AB12-CD34-EF56-AB78-CD90';
let role='agency',row=null,offline=false,hidden=false,firstPage=true;
const actions={draft:'received',received:'labelled',labelled:'stored',stored:'collected',collected:'transit',transit:'depot',depot:'delivered'};
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
await p.route('https://*.supabase.co/**',async route=>{
 const req=route.request(),name=new URL(req.url()).pathname.split('/').pop();
 if(offline)return route.abort();
 const auth=req.headers()['authorization'],args=req.postDataJSON();
 if(name==='token'){
  role=args.email.split('@')[0];
  return route.fulfill({json:{access_token:'token-'+role,refresh_token:'refresh-'+role,expires_in:3600,user:{id:role}}});
 }
 assert.equal(auth,'Bearer token-'+role);
 let data;
 if(name==='user')data={id:role,factors:[]};
 if(name==='cp_my_admin')data=null;
 if(name==='cp_activate_my_admin'||name==='cp_activate_my_admin_invite')data=false;
 if(name==='cp_city_colors')data={};
 if(name==='cp_my_actor')data={user_id:role==='agency'?agency:driver,role,site_id:site,operator_id:({agency:'TG-0001',carrier:'TR-0001',depot:'DP-0001'})[role]};
 if(name==='cp_get_parcel'&&hidden)return route.fulfill({status:403,json:{code:'42501'}});
 if(name==='cp_page_parcels'||name==='cp_get_parcel'){const view=row?{...row,...(role==='agency'&&row.status==='received'?{inspection}:{}),...(row.status==='stored'?{saturday_departure:'2026-01-03'}:{}),...(dualControl&&role==='agency'&&row.status==='stored'?{pickup_control_required:true,pickup_driver_matricule:'TR-0001'}:{}),data:{...row.data,
  sender:role==='agency'?row.data.sender:{city:row.data.sender.city},
  recipient:role==='carrier'?{city:row.data.recipient.city}:row.data.recipient,
 }}:null;data=name==='cp_get_parcel'?(args.p_id===id?view:null):{parcels:view&&firstPage?[view]:[],next_cursor:null};}
 if(name==='cp_dispatch_options')data={depots:[{id:site,name:'Rabat'}],carriers:[{user_id:driver,operator_id:'TR-0001'}],profiles:[{id:profile,first_name:'Nabil',last_name:'Essai',carrier_user_id:driver,vehicles:[{id:vehicle,identifier:'FOURGON-07'}]}]};
 if(name==='cp_create_profile_parcel'){
  assert.equal(role,'agency');
  assert.equal(args.p_depot_site_id,site);
  assert.equal(args.p_profile_id,profile);assert.equal(args.p_vehicle_id,vehicle);
  assert.equal(args.p_data.sender.name,'Test Paris');assert.equal(args.p_data.sender.firstName,'Test');assert.equal(args.p_data.sender.lastName,'Paris');
  assert.deepEqual(args.p_data.handling,['fragile']);
  assert.ok(!Object.hasOwn(args.p_data.sender,'phone'));
  data=row={id,transport,carrier_user_id:driver,tracking_number:trackingNumber,status:'draft',created_at:'2026-01-01T10:00:00.000Z',source_site_id:site,agency_site_id:site,data:args.p_data,events:[]};
 }
 if(name==='cp_confirm_pickup_release_v1'){
  assert.equal(dualControl,true);assert.equal(role,'agency');assert.equal(args.p_parcel,id);assert.equal(args.p_scanned_parcel,id);
  assert.equal(row.status,'stored');assert.equal(row.events.length,3);clearance=true;approvals++;
  data=new Date(Date.now()+600000).toISOString();
 }
 if(name==='cp_record_parcel_inspection'){
  assert.equal(role,'agency');assert.equal(row.status,'received');assert.equal(args.p_id,id);
  assert.equal(args.p_expected_revision,inspection.revision);assert.equal(args.p_expected_status_revision,0);
  if(args.p_outcome==='object_removed'){assert.equal(args.p_object_label,'Objet fictif');assert.equal(args.p_quantity,2);}
  inspection={...inspection,revision:inspection.revision+1,outcome:args.p_outcome,reason:args.p_reason};
  data={...row,inspection};
 }
 if(name==='cp_my_office_reserves')return route.fulfill({json:{configured:namedReserve,reserves:namedReserve?[{id:'reserve-A1',name:'A1'}]:[]}});
 if(name==='cp_advance_parcel_to_reserve'){
  assert.equal(namedReserve,true);assert.equal(role,'agency');assert.equal(row.status,'labelled');
  assert.deepEqual(args,{p_id:id,p_expected_revision:0,p_reserve_id:'reserve-A1',p_scanned_id:id});
  row.status='stored';row.events.push({status:'stored',at:'2026-01-01T10:00:00.000Z',actorId:'TG-0001',role,location:'A1'});
  data=row;
 }
 if(name==='cp_advance_parcel'){
  assert.equal(args.p_expected_status,row.status);assert.equal(args.p_id,row.id);
  if(row.status==='draft'){assert.equal(args.p_receipt_given,true);assert.equal(args.p_receipt_terms,'TG-DEPOT-03-DOUANE');assert.equal(args.p_expected_revision,0);}
  if(row.status==='received')assert.equal(inspection.outcome,'object_removed');
  if(row.status==='labelled'){assert(!namedReserve);assert.equal(args.p_location,'A1');assert.equal(args.p_scanned_id,id);}
  if(row.status==='stored'){
   assert.equal(role,'carrier');assert.equal(args.p_scanned_id,id);
   if(dualControl&&!clearance)return route.fulfill({status:400,json:{code:'CPR01',message:'Le bureau doit confirmer la remise en présence du conducteur'}});
   clearance=false;
  }
  if(row.status==='transit'){assert.equal(role,'depot');assert.equal(args.p_location,'Rabat Agdal');assert.equal(args.p_scanned_id,id);}
  if(row.status==='depot'){
    assert.equal(role,'depot');assert.equal(args.p_scanned_id,id);assert.equal(args.p_proof.shipmentId,id);
    assert.match(args.p_proof.photoSha256,/^[a-f0-9]{64}$/);assert.ok(!JSON.stringify(args).includes('data:image/'));
  }
  assert.ok(!Object.hasOwn(args,'actorId'));
  row.status=actions[row.status];row.events.push({status:row.status,at:'2026-01-01T10:00:00.000Z',actorId:({agency:'TG-0001',carrier:'TR-0001',depot:'DP-0001'})[role],role,proof:args.p_proof,...(args.p_receipt_terms&&{termsVersion:args.p_receipt_terms})});
  data={...row,...(row.status==='received'?{inspection}:{})};
 }
 if(name==='cp_my_parcel_permissions')return route.fulfill({json:{correct_contacts:false}});
 if(name==='logout')return route.fulfill({status:204});
 assert.notEqual(data,undefined,'Unmocked API: '+name);
 return route.fulfill({json:data});
});
const btn=name=>p.getByRole('button',{name,exact:true});
const click=name=>btn(name).click();
const login=async who=>{
 await p.getByLabel('Courriel').fill(who+'@exemple.fr');await p.getByLabel('Mot de passe').fill('démonstration');
 await click('Se connecter');
};
const png=await qrDataUrl('CP1:'+id);
const qrFile=png=>({name:'qr.png',mimeType:'image/png',buffer:Buffer.from(png.split(',')[1],'base64')});
const scan=async action=>{
 await click(action);
 assert.equal(await p.locator('#cp-scan-reference').count(),0);
 await p.getByLabel('Photo du QR du colis').setInputFiles(qrFile(png));
};
try{
 await p.goto(url+'#equipe');
 await login('agency');
 await click('Créer un colis');
 if(await p.evaluate(()=>matchMedia('(max-width:600px)').matches)){
  assert.equal(await p.locator('.cp-mobile-dock .cp-work-links').count(),1);
  const dock=await p.locator('.cp-mobile-dock').boundingBox(), scroller=await p.locator('#contenu').boundingBox();
  assert(scroller.y+scroller.height<=dock.y+2,'Le formulaire ne passe pas sous la barre');
 }
 for(const [name,value] of Object.entries({'sender.firstName':'Test','sender.lastName':'Paris','sender.address':'1 rue Fictive','sender.city':'Paris','recipient.firstName':'Test','recipient.lastName':'Rabat','recipient.address':'2 rue Fictive','recipient.city':'Rabat',ref:'CP-CLOUD'}))
   await p.locator('[name="'+name+'"]').fill(value);
 await p.getByLabel('Bureau d’arrivée').selectOption(site);await p.locator('select[name=profile]').selectOption(profile);await p.locator('select[name=vehicle]').selectOption(vehicle);
 await p.getByLabel('Fragile').check();
 await click('Enregistrer le colis');
 await p.getByText('FOURGON-07',{exact:true}).waitFor();
 if(await p.evaluate(()=>matchMedia('(max-width:600px)').matches))assert.equal(await p.locator('.cp-mobile-dock .cp-work-links').count(),1);
 // Reload while on a draft, even if it is now outside page one.
 firstPage=false;
 await p.reload();
 await p.getByText('FOURGON-07',{exact:true}).waitFor();
 await btn('Tous les colis').waitFor();
 const state=await p.evaluate(()=>JSON.stringify([history.state,sessionStorage,localStorage,location.href]));
 for(const secret of ['Test Paris','1 rue Fictive',trackingNumber,'FOURGON-07'])assert(!state.includes(secret));
 assert(!p.url().includes(id));
 firstPage=true;
 await click('Transport');
 await p.getByRole('heading',{name:'Transporteurs et véhicules'}).waitFor();
 await p.reload();
 await p.getByRole('heading',{name:'Transporteurs et véhicules'}).waitFor();
 await click('Colis');await p.locator('.record').click();
 await btn('Tous les colis').waitFor();
 hidden=true;firstPage=false;
 await p.reload();
 await p.getByText(/Ce colis n’est plus disponible/).waitFor();
 await btn('Créer un colis').waitFor();
 assert.equal(await btn('Tous les colis').count(),0);
 assert.equal(await p.getByText('FOURGON-07',{exact:true}).count(),0);
 hidden=false;firstPage=true;
 await p.reload();
 await p.locator('.record').click();
 await click('Bon de dépôt');
 await p.locator('.cp-receipt').waitFor();
 for(const format of ['receipt','slip','thermal','manifest']){
  await p.locator('#cp-print-format').selectOption(format);
  const doc=p.locator('.cp-'+format).first();
  await doc.waitFor();
  const printed=await doc.textContent();
  assert(printed.includes(trackingNumber));
  assert.equal(printed.includes('https://duperopope.github.io/colispret/#suivi'),format!=='thermal');
  assert(printed.includes('932 800 352'));
  assert(!printed.includes(id));
  if(format==='receipt'){
   assert.match(printed,/Consignes de dépôt et de retrait.*50 €.*500 DH/s);
   assert.match(printed,/Colis SHEIN interdits par Tata Golden/);
   assert.doesNotMatch(printed,/10 jours|100 €|1 000 DH|Projet non contractuel/);
   assert(printed.includes('Test Paris')&&printed.includes('Test Rabat'));
  }
  assert.equal(await doc.locator('.cp-qr').count(),format==='thermal'?1:0);
 }
 await p.keyboard.press('Escape');
 await p.getByLabel(/J’ai reçu le colis/).check();await click('Confirmer le dépôt du colis');
 await btn('Vérifier et accepter').waitFor();
 assert.equal(await btn('Confirmer l’étiquetage').count(),0);
 await click('Mettre de côté');
 await p.getByLabel('Motif de la mise de côté').fill('Objet à examiner');
 await click('Enregistrer la vérification');
 await p.getByText('Colis mis de côté pour vérification.',{exact:false}).waitFor();
 assert.equal(await btn('Confirmer l’étiquetage').count(),0);
 await click('Objet retiré, colis accepté');
 await p.getByLabel('Objet retiré',{exact:true}).fill('Objet fictif');
 await p.getByLabel('Quantité retirée',{exact:true}).fill('2');
 await click('Enregistrer la vérification');
 await p.getByText('Contenu accepté. L’objet retiré est au registre.',{exact:true}).waitFor();
 await click('Confirmer l’étiquetage');
 assert.equal(await btn('Confirmer le stockage').count(),0);
 await click('Scanner pour le stockage');
 const alien=await qrDataUrl('CP1:e4a8f84f-e4bd-4b54-a936-b3b3e500d12d');
 await p.getByLabel('Photo du QR du colis').setInputFiles(qrFile(alien));
 await p.getByRole('alert').getByText(/ne correspond pas au colis sélectionné|aucun colis/).waitFor();
 await p.getByLabel('Photo du QR du colis').setInputFiles(qrFile(png));
 if(namedReserve)await p.getByLabel('Zone de stockage').selectOption('reserve-A1');
 else await p.getByLabel('Zone de stockage').fill('A1');
 await click('Confirmer le stockage');
 await p.getByText('En stockage',{exact:true}).waitFor();
 await p.getByText(/Départ indicatif : samedi/).waitFor();
 assert.equal(await btn('Scanner pour l’enlèvement').count(),0);
 await click('Se déconnecter');await btn('Se connecter').waitFor();
 assert.equal(await p.evaluate(()=>history.state?.cpTeamView),undefined);
 await login('carrier');
 assert.equal(await btn('Créer un colis').count(),0);
 assert.equal(await p.locator('.record').count(),0);
 await scan('Scanner un colis');
 assert.equal(await p.getByText('Test Paris',{exact:true}).count(),0);
 assert.equal(await btn('Confirmer l’arrivée au dépôt').count(),0);
 if(dualControl){
  await click('Confirmer l’enlèvement');
  await p.getByRole('alert').getByText(/Le bureau doit confirmer la remise/).waitFor();
  assert.equal(row.status,'stored');assert.equal(row.events.length,3);assert.equal(approvals,0);
  await click('Se déconnecter');await login('agency');await p.locator('.record').click();
  await scan('Scanner pour préparer la remise');
  await btn('Confirmer la remise au conducteur').waitFor();
  assert.equal(await btn('Confirmer la remise au conducteur').isDisabled(),true);
  assert.equal(row.events.length,3);assert.equal(approvals,0);
  await p.getByRole('checkbox',{name:'Le conducteur affecté prend ce colis devant moi.'}).check();
  await click('Confirmer la remise au conducteur');
  await p.getByRole('status').getByText(/Remise autorisée jusqu’à/).waitFor();
  assert.equal(row.events.length,3);assert.equal(approvals,1);
  await click('Se déconnecter');await login('carrier');await scan('Scanner un colis');
 }
 await click('Confirmer l’enlèvement');await click('Confirmer le départ vers la destination');
 await p.getByText('En transit',{exact:true}).waitFor();
 await click('Se déconnecter');await login('depot');
 await p.locator('.record').click();
 assert.equal(await p.getByText('Test Paris',{exact:true}).count(),0);
 assert.equal(await btn('Confirmer l’arrivée au dépôt').count(),0);
 await scan('Scanner pour la réception au dépôt');
 await p.getByLabel('Nom du point de dépôt').fill('Rabat Agdal');await click('Confirmer l’arrivée au dépôt');
 assert.equal(await btn('Confirmer la remise').count(),0);
 await scan('Scanner pour le retrait');
 const proof=p.locator('.cp-proof');
 await proof.getByRole('checkbox').check();
 await proof.locator('input[type=file]').setInputFiles({name:'image-test.png',mimeType:'image/png',buffer:Buffer.from(png.split(',')[1],'base64')});
 await proof.getByAltText('Colis photographié').waitFor();
 const canvas=proof.locator('canvas');await canvas.scrollIntoViewIfNeeded();
 const {x,y}=await canvas.boundingBox();
 await p.mouse.move(x+18,y+28);await p.mouse.down();
 await p.mouse.move(x+48,y+12,{steps:10});await p.mouse.move(x+90,y+45,{steps:10});
 await p.mouse.up();
 for(const input of await proof.locator('[type=password]').all())await input.fill('mot de passe de démonstration');
 const download=p.waitForEvent('download');await click('Enregistrer la preuve chiffrée');await download;
 await proof.getByRole('checkbox').check();await click('Confirmer la remise');
 await p.getByText('Remis au destinataire',{exact:true}).waitFor();
 offline=true;
 await click('Actualiser');
 await p.getByRole('alert').getByText(/indisponible/).waitFor();
 assert.equal(await p.locator('.record').count(),0);
 assert.equal(await btn('Confirmer le départ vers la destination').count(),0);
 assert.deepEqual(errors,[]);
 console.log('Espace équipe : rôles, création, aperçu du reçu, QR, preuve chiffrée et erreur réseau testés, sans requête réelle.');
} catch(e) {console.error(await p.locator('[role=alert]').allTextContents().catch(()=>[]),errors);throw e;} finally {await browser.close();}
