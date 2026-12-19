import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const id='44444444-4444-4444-8444-444444444444',site='22222222-2222-4222-8222-222222222222',uid='11111111-1111-4111-8111-111111111111';
const when=new Date().toISOString();
try{
 for(const [admin,stale,width] of [[true,false,320],[true,true,1440],[false,false,390]]){
  const c=await browser.newContext({...(width<500?devices['Pixel 7']:{}),viewport:{width,height:820}});
  const p=await c.newPage(),mutations=[],pageErrors=[];
  p.setDefaultTimeout(7500);p.on('pageerror',e=>pageErrors.push(e.message));
  let current={id,source_site_id:site,depot_site_id:'77777777-7777-4777-8777-777777777777',tracking_number:'TG-00AB-CD34-EF56-AB78-CD90',status:'stored',created_at:when,
   data:{ref:'RANGEMENT-01',sender:{name:'Déposant fictif',city:'Lyon'},recipient:{name:'Contact fictif',city:'Rabat'}},
   transport:{profile_id:'88888888-8888-4888-8888-888888888888',first_name:'Test',last_name:'Transport',vehicle_identifier:'V-01'},
   events:[{status:'stored',at:when,actorId:'TG-FICTIF',location:'A-01'}]};
  const named=width===320;
  const jwt='fixture.'+Buffer.from(JSON.stringify({aal:admin?'aal2':'aal1'})).toString('base64url')+'.fixture';
  await p.route('https://*.supabase.co/**',route=>{
   const name=new URL(route.request().url()).pathname.split('/').pop();
   if(name==='cp_admin_parcel_storage_options'){
    assert.equal(admin,true);assert.deepEqual(route.request().postDataJSON(),{p_parcel_id:id});
    return route.fulfill({json:{eligible:true,status_revision:0,revision:current.storage_revision||0,location:current.storage_location||'A-01',
     ...(named?{reserve_catalogue:{configured:true,reserves:[{id:'r-a',name:'A-01'},{id:'r-b',name:'B-09'}]}}:{}),
     history:current.storage_revision?[{status_revision:0,revision:1,previous_location:'A-01',location:'B-09',reason:'Rangement vérifié',operator_id:'TG-9901',at:when}]:[]}});
   }
   if(name==='cp_admin_move_parcel_storage'||name==='cp_admin_move_parcel_to_reserve'){
    assert.equal(name=== 'cp_admin_move_parcel_to_reserve',named);
    const a=route.request().postDataJSON();mutations.push(a);
    assert.deepEqual(a,{p_parcel_id:id,p_expected_status_revision:0,p_expected_revision:0,...(named?{p_reserve_id:'r-b'}:{p_location:'B-09'}),
     p_reason:'Rangement vérifié',p_confirmed_in_office:true});
    if(stale)return route.fulfill({status:409,json:{code:'40001',message:'Emplacement modifié entre-temps'}});
    current={...current,storage_location:'B-09',storage_revision:1};
    return route.fulfill({json:current});
   }
   const data={token:{access_token:jwt,refresh_token:'fixture',expires_in:3600,user:{id:uid}},user:{id:uid,factors:[]},
    cp_my_actor:{user_id:uid,role:'agency',site_id:site,operator_id:'TG-9901'},cp_my_admin:admin?{role:'dev_admin'}:null,
    cp_activate_my_admin:false,cp_activate_my_admin_invite:false,cp_city_colors:{},cp_page_parcels:{parcels:[current],next_cursor:null},
    cp_get_parcel:current,cp_admin_held_parcels:{parcels:[],next_cursor:null},cp_my_parcel_permissions:{correct_contacts:false}};
   assert(Object.hasOwn(data,name),'RPC imprévue : '+name);
   return route.fulfill({json:data[name]});
  });
  const button=(name,root=p)=>root.getByRole('button',{name,exact:true});
  await p.goto(url+'#equipe');
  await p.getByLabel('Courriel').fill('test@example.invalid');await p.getByLabel('Mot de passe').fill('mot de passe fictif');
  await button('Se connecter').click();
  const row=p.locator('.cp-parcel-row').filter({hasText:'RANGEMENT-01'});
  await row.click();
  const detail=p.locator('.cp-parcel-detail'),transport=detail.getByRole('region',{name:'Transport',exact:true});
  await transport.getByText('A-01',{exact:true}).waitFor();
  const edit=button('Modifier l’emplacement',transport);
  if(!admin){assert.equal(await edit.count(),0);await c.close();continue;}
  await edit.click();
  const dialog=p.getByRole('dialog',{name:'Modifier l’emplacement'}),save=button('Enregistrer l’emplacement',dialog);
  if(named){
   const position=dialog.getByLabel('Nouvelle réserve');
   await position.selectOption('r-b');
   assert.equal(await dialog.getByLabel('Nouvel emplacement').count(),0);
   assert.equal(await position.locator('option[value="r-a"]').count(),0);
  }else{
   const position=dialog.getByLabel('Nouvel emplacement');
   await position.waitFor();assert.equal(await position.inputValue(),'A-01');
   await position.fill('B-09');
  }
  await dialog.getByLabel('Motif du changement d’emplacement').fill('Rangement vérifié');
  assert.equal(await save.isEnabled(),false);
  await dialog.getByRole('checkbox').check();
  await save.click();
  if(stale){
   await dialog.getByRole('alert').getByText(/L’emplacement ou le statut a changé/).waitFor();
   assert.equal(current.storage_location,undefined);
  }else{
   await transport.getByRole('status').getByText('Emplacement mis à jour.',{exact:true}).waitFor();
   await transport.getByText('B-09',{exact:true}).waitFor();
   await button('Tous les colis',detail).click();
   await row.getByText('B-09',{exact:true}).waitFor();
   await row.click();await p.reload();
   await detail.or(row).first().waitFor();
   if(await row.isVisible())await row.click();
   await transport.getByText('B-09',{exact:true}).waitFor();
   await detail.getByText('Historique des passages',{exact:true}).click();
   await detail.getByText(/A-01/).waitFor();
   await edit.click();
   await dialog.getByText('Historique des déplacements en réserve',{exact:true}).click();
   await dialog.getByText('Rangement vérifié',{exact:true}).waitFor();
  }
  assert.equal(mutations.length,1);assert.deepEqual(pageErrors,[]);
  await c.close();
 }
 console.log('Emplacement en réserve : droit admin, nouveau rangement, rechargement, liste, historique, et conflit.');
}finally{await browser.close();}
