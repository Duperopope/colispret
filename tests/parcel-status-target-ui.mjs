import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const id='44444444-4444-4444-8444-444444444444',site='22222222-2222-4222-8222-222222222222',user='11111111-1111-4111-8111-111111111111';
const token='fixture.'+Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url')+'.fixture';
const stamp='2026-01-01T10:00:00.000Z';
const pending={id,source_site_id:site,tracking_number:'TG-00AB-CD34-EF56-AB78-CD90',status:'stored',created_at:stamp,
 data:{ref:'RAB-2601',sender:{name:'Déposant fictif',city:'Paris'},recipient:{name:'Client fictif',city:'Rabat'}},
 events:['received','labelled','stored'].map(status=>({status,at:stamp,actorId:'TG-FICTIF',location:status==='stored'?'A-01':''}))};
try{
 for(const [width,stale] of [[320,false],[1440,true]]){
  const c=await browser.newContext({...(width<500?devices['Pixel 7']:{}),viewport:{width,height:820},locale:'fr-FR'});
  const p=await c.newPage(),mutations=[],errors=[];
  p.setDefaultTimeout(7500);
  p.on('pageerror',err=>errors.push(err.message));
  let shown=pending;
  await p.route('https://*.supabase.co/**',route=>{
   const name=new URL(route.request().url()).pathname.split('/').pop();
   if(name==='cp_parcel_management_status')return route.fulfill({json:{status:null,revision:0,verified_status:shown.status,
    verified_revision:shown.status_revision||0,targets:[],history:[]}});
   if(name==='cp_parcel_status_correction'){
    assert.deepEqual(route.request().postDataJSON(),{p_parcel_id:id});
    return route.fulfill({json:{status:shown.status,revision:shown.status_revision??0,eligible:shown.status==='stored',blocked:shown.status==='stored'?null:'no_reversible_stage',
     target:shown.status==='stored'?'labelled':null,targets:shown.status==='stored'?['labelled','received']:[],history:shown.status_revision?[{
      revision:2,stage:3,operator_id:'TG-9901',at:stamp,reason:'Mauvaise zone',
      original_at:stamp,original_operator:'TG-FICTIF',original_location:'A-01'
     }]:[]}});
   }
   if(name==='cp_correct_parcel_status'){
    const a=route.request().postDataJSON();mutations.push(a);
    assert.deepEqual(a,{p_parcel_id:id,p_expected_status:'stored',p_expected_revision:0,p_reason:'Mauvaise zone',p_confirmed_in_office:true,p_target_status:'received'});
    if(stale)return route.fulfill({status:409,json:{code:'40001',message:'parcel_status_stale'}});
    shown={...shown,status:'received',status_revision:2,events:shown.events.slice(0,1)};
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
  const openParcel=p.locator('.cp-parcel-row').filter({hasText:'RAB-2601'});
  await openParcel.click();
  const detail=p.locator('.cp-parcel-detail'),modal=p.getByRole('dialog',{name:'Statut du colis'});
  await button('Corriger le statut : En stockage',detail).click();
  await button('Annuler une étape',modal).click();
  const confirm=button('Confirmer la correction',modal);
  await confirm.waitFor();
  assert.equal(await confirm.isEnabled(),false);
  await modal.getByLabel('Motif de la correction').fill('Mauvaise zone');
  assert.equal(await confirm.isEnabled(),false);
  await modal.getByRole('checkbox').check();
  await modal.getByLabel('Revenir à :',{exact:true}).selectOption('received');
  await modal.getByText('Le stockage et l’étiquetage seront à refaire.',{exact:false}).waitFor();
  assert.equal(await confirm.isEnabled(),false,'La confirmation de présence est réinitialisée si la cible change');
  await modal.getByRole('checkbox').check();
  await confirm.click();
  if(stale){
   await modal.getByRole('alert').getByText('Le colis a changé entre-temps. Vérifiez le statut avant de réessayer.').waitFor();
   assert.equal(await detail.getByRole('status').getByText(/Statut corrigé/).count(),0);
  }else{
   await button('Corriger le statut : Déposé au bureau',detail).waitFor();
   await detail.getByRole('status').getByText(/Statut corrigé/).waitFor();
   await p.reload();
   await detail.or(openParcel).first().waitFor();
   if(await openParcel.isVisible())await openParcel.click();
   await button('Corriger le statut : Déposé au bureau',detail).click();
   await button('Annuler une étape',modal).click();
   await modal.getByText('Historique des corrections de statut',{exact:true}).click();
   await modal.getByText('A-01',{exact:true}).waitFor();
  }
  assert.equal(mutations.length,1);
  assert.deepEqual(errors,[]);
  await c.close();
 }
 console.log('Correction administrative à deux étapes : confirmation, historique et conflit vérifiés.');
}finally{await browser.close();}
