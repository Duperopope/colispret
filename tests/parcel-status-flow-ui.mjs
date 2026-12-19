import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
import {qrDataUrl} from '../src/qr.js';
const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const id='44444444-4444-4444-8444-444444444444',site='22222222-2222-4222-8222-222222222222',uid='11111111-1111-4111-8111-111111111111';
const when=new Date().toISOString();
const qr=Buffer.from((await qrDataUrl('CP1:'+id)).split(',')[1],'base64');
try{
 for(const [admin,stale,width] of [[true,false,320],[false,false,390],[true,true,1440]]){
  const c=await browser.newContext({...(width<500?devices['Pixel 7']:{}),viewport:{width,height:820}});
  const p=await c.newPage();p.setDefaultTimeout(7500);
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  const caller='TG-9901';
  const original={status:'stored',at:when,actorId:caller,location:'A-01'};
  const older={status:'labelled',at:when,actorId:caller};
  let current={id,source_site_id:site,tracking_number:'TG-00AB-CD34-EF56-AB78-CD90',status:'stored',created_at:when,
   data:{ref:'STATUS-01',sender:{name:'Déposant fictif',city:'Lyon'},recipient:{name:'Contact fictif',city:'Rabat'}},events:[older,original]};
  let changes=0,rescans=0,history=[];
  const jwt='fixture.'+Buffer.from(JSON.stringify({aal:admin?'aal2':'aal1'})).toString('base64url')+'.fixture';
  await p.route('https://*.supabase.co/**',route=>{
   const name=new URL(route.request().url()).pathname.split('/').pop();
   if(name==='cp_parcel_management_status')return route.fulfill({json:{status:null,revision:0,verified_status:current.status,
    verified_revision:current.status_revision||0,targets:[],history:[]}});
   if(name==='cp_parcel_status_correction')return route.fulfill({json:{status:current.status,revision:current.status_revision||0,eligible:true,target:'labelled',history}});
   if(name==='cp_correct_parcel_status'){
    const a=route.request().postDataJSON();changes++;
    assert.deepEqual(a,{p_parcel_id:id,p_expected_status:'stored',p_expected_revision:0,p_reason:'Scan prématuré',p_confirmed_in_office:true});
    if(stale)return route.fulfill({status:400,json:{code:'40001',message:'parcel_status_stale'}});
    history=[{revision:1,stage:3,operator_id:caller,at:when,reason:a.p_reason,original_at:when,original_operator:caller,original_location:'A-01'}];
    current={...current,status:'labelled',status_revision:1,events:[older]};return route.fulfill({json:current});
   }
   if(name==='cp_my_office_reserves')return route.fulfill({json:{configured:false,reserves:[]}});
  if(name==='cp_advance_parcel'){
    const a=route.request().postDataJSON();rescans++;
    assert.deepEqual(a,{p_id:id,p_expected_status:'labelled',p_location:'B-02',p_receipt_given:false,p_scanned_id:id,p_proof:null,p_expected_revision:1});
    current={...current,status:'stored',events:[older,{...original,location:'B-02'}]};return route.fulfill({json:current});
   }
   const data={token:{access_token:jwt,refresh_token:'fixture',expires_in:3600,user:{id:uid}},user:{id:uid,factors:[]},
    cp_my_actor:{user_id:uid,role:'agency',site_id:site,operator_id:caller},cp_my_admin:admin?{role:'dev_admin'}:null,
    cp_activate_my_admin:false,cp_activate_my_admin_invite:false,cp_city_colors:{},cp_page_parcels:{parcels:[current],next_cursor:null},
    cp_get_parcel:current,cp_admin_held_parcels:{parcels:[],next_cursor:null},cp_my_parcel_permissions:{correct_contacts:false}};
   assert(Object.hasOwn(data,name),'RPC imprévue : '+name);
   return route.fulfill({json:data[name]});
  });
  const button=(name,root=p)=>root.getByRole('button',{name,exact:true});
  await p.goto(url+'#equipe');
  await p.getByLabel('Courriel').fill('test@example.invalid');await p.getByLabel('Mot de passe').fill('mot de passe fictif');
  await button('Se connecter').click();
  await p.locator('.cp-parcel-row').filter({hasText:'STATUS-01'}).click();
  const badge=button('Corriger le statut : En stockage');
  await badge.click();
  const dialog=p.getByRole('dialog',{name:'Statut du colis'});
  if(admin)await button('Annuler une étape',dialog).click();
  const confirm=button('Confirmer la correction',dialog);
  await dialog.getByLabel('Motif de la correction').fill('Scan prématuré');
  assert.equal(await confirm.isEnabled(),false);
  await dialog.getByLabel('Je confirme que le colis est toujours au bureau.').check();
  await confirm.click();
  if(stale){
   await dialog.getByRole('alert').getByText(/Le colis a changé entre-temps/).waitFor();
   assert.equal(current.status,'stored');assert.equal(rescans,0);
  }else{
   await button('Corriger le statut : Étiqueté').waitFor();
   await button('Scanner pour le stockage').click();
   await p.getByLabel('Photo du QR du colis').setInputFiles({name:'qr.png',mimeType:'image/png',buffer:qr});
   await p.getByLabel('Zone de stockage').fill('B-02');
   await button('Confirmer le stockage').click();
   await badge.waitFor();
   await badge.click();
   if(admin)await button('Annuler une étape',dialog).click();
   await dialog.getByText('Historique des corrections de statut',{exact:true}).click();
   await dialog.getByText('Scan prématuré',{exact:true}).waitFor();
   await dialog.getByText(/A-01/).waitFor();
   assert.equal(rescans,1);assert.equal(current.events.at(-1).location,'B-02');
  }
  assert.equal(changes,1);
  assert.deepEqual(errors,[]);
  await c.close();
 }
 console.log('Statut : correction du stockage, confirmation physique, historique d’origine et nouveau scan contrôlé.');
}finally{await browser.close();}
