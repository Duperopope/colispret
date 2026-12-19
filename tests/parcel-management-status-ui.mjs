import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const id='44444444-4444-4444-8444-444444444444',site='22222222-2222-4222-8222-222222222222',uid='11111111-1111-4111-8111-111111111111';
const when=new Date().toISOString();
const targets=['draft','received','inspection','labelled','stored','saturday','collected','transit','depot','delivered'];
try{
 for(const [admin,stale,width] of [[true,false,320],[true,true,1440],[false,false,390]]){
  const c=await browser.newContext({...(width<500?devices['Pixel 7']:{}),viewport:{width,height:820}});
  const p=await c.newPage(),mutations=[],pageErrors=[];
  p.setDefaultTimeout(7500);p.on('pageerror',e=>pageErrors.push(e.message));
  let current={id,source_site_id:site,tracking_number:'TG-00AB-CD34-EF56-AB78-CD90',status:'stored',created_at:when,
   data:{ref:'GESTION-01',sender:{name:'Déposant fictif',city:'Lyon'},recipient:{name:'Contact fictif',city:'Rabat'}},
   events:[{status:'stored',at:when,actorId:'TG-FICTIF',location:'A-01'}]};
  const sibling={...current,id:'66666666-6666-4666-8666-666666666666',data:{...current.data,ref:'GESTION-02'}};
  const jwt='fixture.'+Buffer.from(JSON.stringify({aal:admin?'aal2':'aal1'})).toString('base64url')+'.fixture';
  await p.route('https://*.supabase.co/**',route=>{
   const name=new URL(route.request().url()).pathname.split('/').pop();
   if(name==='cp_parcel_status_correction')return route.fulfill({json:{status:current.status,revision:0,eligible:false,blocked:'not_own_recent',history:[]}});
   if(name==='cp_parcel_management_status')return route.fulfill({json:{status:current.management_status||null,revision:current.management_revision||0,
    verified_status:current.status,verified_revision:0,targets,history:mutations.length?[{
     revision:1,chosen_status:'delivered',previous_status:null,verified_status:'stored',operator_id:'TG-9901',at:when,reason:'Écart à examiner'
    }]:[]}});
   if(name==='cp_set_parcel_management_status'){
    const a=route.request().postDataJSON();mutations.push(a);
    assert.deepEqual(a,{p_parcel_id:id,p_expected_revision:current.management_revision||0,p_expected_verified_status:'stored',
     p_expected_verified_revision:0,p_status:mutations.length===1?'delivered':null,p_reason:'Écart à examiner'});
    if(stale)return route.fulfill({status:409,json:{code:'40001',message:'parcel_management_status_stale'}});
    current={...current,management_status:a.p_status,management_revision:mutations.length};
    return route.fulfill({json:current});
   }
   const data={token:{access_token:jwt,refresh_token:'fixture',expires_in:3600,user:{id:uid}},user:{id:uid,factors:[]},
    cp_my_actor:{user_id:uid,role:'agency',site_id:site,operator_id:'TG-9901'},cp_my_admin:admin?{role:'dev_admin'}:null,
    cp_activate_my_admin:false,cp_activate_my_admin_invite:false,cp_city_colors:{},cp_page_parcels:{parcels:[current,sibling],next_cursor:null},
    cp_get_parcel:current,cp_admin_held_parcels:{parcels:[],next_cursor:null},cp_my_parcel_permissions:{correct_contacts:false}};
   assert(Object.hasOwn(data,name),'RPC imprévue : '+name);
   return route.fulfill({json:data[name]});
  });
  const button=(name,root=p)=>root.getByRole('button',{name,exact:true});
  await p.goto(url+'#equipe');
  await p.getByLabel('Courriel').fill('test@example.invalid');await p.getByLabel('Mot de passe').fill('mot de passe fictif');
  await button('Se connecter').click();
  const row=p.locator('.cp-parcel-row').filter({hasText:'GESTION-01'});
  await row.click();
  const detail=p.locator('.cp-parcel-detail'),dialog=p.getByRole('dialog',{name:'Statut du colis'});
  await detail.getByRole('region',{name:'Départ du samedi'}).waitFor();
  await button('Corriger le statut : En stockage',detail).click();
  if(!admin){
   await dialog.getByText('Seul un administrateur peut corriger', {exact:false}).waitFor();
   assert.equal(await dialog.getByLabel('Nouveau statut de gestion').count(),0);
   await c.close(); continue;
  }
  const choice=dialog.getByLabel('Nouveau statut de gestion',{exact:true}),save=button('Enregistrer le statut de gestion',dialog);
  await choice.waitFor(); assert.deepEqual(await choice.locator('option').evaluateAll(o=>o.map(v=>v.value)),['',...targets]);
  await choice.selectOption('delivered');
  assert.equal(await save.isEnabled(),false);
  await dialog.getByLabel('Motif de la correction').fill('Écart à examiner');
  await save.click();
  if(stale){
   await dialog.getByRole('alert').getByText(/Le colis ou le statut de gestion a changé/).waitFor();
   assert.equal(await button('Corriger le statut : En stockage',detail).count(),1);
  }else{
   await button('Corriger le statut : Remis au destinataire',detail).waitFor();
   await detail.getByText('Suivi vérifié :',{exact:false}).filter({hasText:'En stockage'}).waitFor();
   await detail.getByRole('region',{name:'Départ du samedi'}).waitFor();
   await button('Tous les colis',detail).click();
   await button('Rechercher ou trier').click();
   await p.getByLabel('Filtrer par statut de gestion',{exact:true}).selectOption('delivered');
   await row.getByText('Remis au destinataire',{exact:true}).waitFor();
   assert.equal(await p.locator('.cp-parcel-row').count(),1);
   await row.click();
   await button('Corriger le statut : Remis au destinataire',detail).click();
   await dialog.getByText('Historique du statut de gestion',{exact:true}).click();
   await dialog.getByText('Écart à examiner',{exact:true}).waitFor();
   await choice.selectOption('');
   await dialog.getByLabel('Motif de la correction').fill('Écart à examiner');
   await save.click();
   await button('Corriger le statut : En stockage',detail).waitFor();
   assert.equal(await mutations.length,2);
  }
  assert.deepEqual(pageErrors,[]);
  await c.close();
 }
 console.log('Statut de gestion : dix états, preuve intacte, liste et filtre, retour automatique, conflit et contrôle des accès.');
}finally{await browser.close();}
