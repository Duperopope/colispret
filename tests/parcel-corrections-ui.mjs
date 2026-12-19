import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const id='44444444-4444-4444-8444-444444444444',site='22222222-2222-4222-8222-222222222222',uid='11111111-1111-4111-8111-111111111111';
const from={name:'Destinataire fictif',address:'Rue ancienne',city:'Rabat',country:'Maroc'};
const p0={id,source_site_id:site,tracking_number:'TG-00AB-CD34-EF56-AB78-CD90',status:'draft',created_at:'2026-01-01T10:00:00.000Z',
 data:{ref:'CORR-01',sender:{name:'Déposant fictif',address:'Rue test',city:'Lyon',country:'France',postalCode:'69000'},recipient:from},
 transport:{profile_id:'profile-1',first_name:'Ancien',last_name:'Fictif',vehicle_id:'vehicle-1',vehicle_identifier:'V-01'},
 carrier_user_id:null,events:[]};
try{
 for(const [width,admin,granted,group] of [[320,true,false,false],[390,false,true,false],[390,false,false,false],[1440,true,false,true]]){
  const c=await browser.newContext({...(width<500?devices['Pixel 7']:{}),viewport:{width,height:810}});
  const p=await c.newPage();p.setDefaultTimeout(7500);
  let shown={...p0,...(group?{deposit_receipt_id:'group-1'}:{})},writeCount=0,errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const jwt='fixture.'+Buffer.from(JSON.stringify({aal:admin?'aal2':'aal1'})).toString('base64url')+'.fixture';
  await p.route('https://*.supabase.co/**',route=>{
   const name=new URL(route.request().url()).pathname.split('/').pop();
   if(name==='cp_correct_parcel_contact'){
    const a=route.request().postDataJSON();writeCount++;
    assert.deepEqual(a,{p_parcel_id:id,p_expected_status:'draft',p_party:'recipient',p_expected_contact:from,
     p_contact:{...from,address:'Rue corrigée'},p_reason:'Erreur de saisie'});
    shown={...shown,data:{...shown.data,recipient:a.p_contact}};return route.fulfill({json:shown});
   }
   if(name==='cp_correct_parcel_dispatch'){
    const a=route.request().postDataJSON();writeCount++;
    assert(admin);assert.deepEqual(a,{p_parcel_id:id,p_expected_status:'draft',p_expected:{profile_id:'profile-1',vehicle_id:'vehicle-1',carrier_id:null},
     p_profile_id:'profile-2',p_vehicle_id:'vehicle-2',p_carrier_id:'driver-2',p_reason:'Nouvelle affectation'});
    shown={...shown,transport:{profile_id:'profile-2',first_name:'Nouveau',last_name:'Fictif',vehicle_id:'vehicle-2',vehicle_identifier:'V-02'},carrier_user_id:'driver-2'};
    return route.fulfill({json:shown});
   }
   const data={token:{access_token:jwt,refresh_token:'fixture',expires_in:3600,user:{id:uid}},user:{id:uid,factors:[]},
    cp_my_actor:{user_id:uid,role:'agency',site_id:site,operator_id:'TG-9901'},cp_my_admin:admin?{role:'dev_admin'}:null,
    cp_activate_my_admin:false,cp_activate_my_admin_invite:false,cp_city_colors:{},cp_page_parcels:{parcels:[shown],next_cursor:null},cp_get_parcel:shown,
    cp_my_parcel_permissions:{correct_contacts:granted},cp_admin_held_parcels:{parcels:[],next_cursor:null},
    cp_dispatch_options:{profiles:[{id:'profile-1',first_name:'Ancien',last_name:'Fictif',vehicles:[{id:'vehicle-1',identifier:'V-01'}]},
     {id:'profile-2',first_name:'Nouveau',last_name:'Fictif',carrier_user_id:'driver-2',vehicles:[{id:'vehicle-2',identifier:'V-02'}]}],
     carriers:[{user_id:'driver-2',operator_id:'TR-0099'}]}};
   assert(Object.hasOwn(data,name),'RPC imprévue : '+name);
   return route.fulfill({json:data[name]});
  });
  const button=(name,root=p)=>root.getByRole('button',{name,exact:true});
  await p.goto(url+'#equipe');
  await p.getByLabel('Courriel').fill('test@example.invalid');await p.getByLabel('Mot de passe').fill('mot de passe fictif');
  await button('Se connecter').click();
  const list=p.locator('.cp-parcel-row').filter({hasText:'CORR-01'});
  await list.click();
  const detail=p.locator('.cp-parcel-detail'),edit=button('Modifier le destinataire',detail),assign=button('Modifier l’affectation du transport',detail);
  if((admin||granted)&&!group){
   await edit.click();
   const modal=p.getByRole('dialog',{name:'Modifier le destinataire'});
   assert.equal(await modal.getByLabel('Pays',{exact:true}).isEditable(),false);
   await modal.getByLabel('Numéro et rue').fill('Rue corrigée');
   assert.equal(await button('Enregistrer la correction',modal).isEnabled(),false);
   await modal.getByLabel('Motif de la correction').fill('Erreur de saisie');
   await button('Enregistrer la correction',modal).click();
   await detail.getByText('Rue corrigée',{exact:true}).waitFor();
   assert.equal(writeCount,1);
  }else assert.equal(await edit.count(),0);
  if(admin){
   await assign.click();
   const modal=p.getByRole('dialog',{name:'Modifier l’affectation du transport'});
   await modal.getByLabel('Fiche transporteur',{exact:true}).selectOption('profile-2');
   await modal.getByLabel('Véhicule',{exact:true}).selectOption('vehicle-2');
   await modal.getByLabel('Compte du conducteur',{exact:true}).selectOption('driver-2');
   await modal.getByLabel('Motif de la correction').fill('Nouvelle affectation');
   await button('Enregistrer la correction',modal).click();
   await detail.getByText('V-02',{exact:true}).waitFor();
   assert.equal(writeCount,group?1:2);
  }else assert.equal(await assign.count(),0);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth===document.documentElement.clientWidth),true);
  assert.deepEqual(errors,[]);
  await c.close();
 }
 console.log('Fiche colis : coordonnées et affectation corrigées, refus des droits absents et contacts des bons groupés conservés.');
} finally {await browser.close();}
