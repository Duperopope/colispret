import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
const browser=await chromium.launch();
const origin='15000000-0000-4000-8000-000000000001',depot='15000000-0000-4000-8000-000000000002',driver='15000000-0000-4000-8000-000000000003',profile='15000000-0000-4000-8000-000000000004',vehicle='15000000-0000-4000-8000-000000000005',id='15000000-0000-4000-8000-000000000006';
const session={access_token:'fixture.'+Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url')+'.fixture',refresh_token:'fixture',user:{id:'fixture',email:'admin@example.invalid'}};
let sites=[{id:origin,kind:'agency',name:'Saint-Étienne',active:true}],profiles=[],row=null,invited=false,deletions=0,assignments=0,uncertain=true;
const width=Number(process.env.CP_ASSIGN_TEST_WIDTH)||360;
const p=await browser.newPage({viewport:{width,height:720},isMobile:width<600,hasTouch:width<600});
const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(7500);
try{
 await p.route('https://*.supabase.co/**',async route=>{
  const req=route.request(), name=new URL(req.url()).pathname.split('/').pop(), args=req.postDataJSON();
  let json;
  switch(name){
   case 'token':json=session;break;
   case 'user':json={...session.user,factors:[{id:origin,factor_type:'totp',status:'verified'}]};break;
   case 'challenge':json={id:vehicle};break;
   case 'verify':assert.deepEqual(args,{challenge_id:vehicle,code:'123456'});json=session;break;
   case 'cp_my_actor':json={role:'agency',operator_id:'TG-9901',site_id:origin};break;
   case 'cp_my_admin':json={role:'dev_admin'};break;
   case 'cp_admin_health':json={schema_version:'fixture'};break;
   case 'cp_admin_team':json={sites,invites:[],operators:[]};break;
   case 'cp_city_colors':json={};break;
   case 'cp_my_parcel_permissions':return route.fulfill({json:{correct_contacts:false}});
   case 'cp_page_parcels':json={parcels:row?[row]:[],next_cursor:null};break;
   case 'cp_get_parcel':json=row;break;
   case 'cp_dispatch_options':json={depots:sites.filter(s=>['depot','both'].includes(s.kind)),carriers:profiles[0]?.carrier_user_id?[{user_id:driver,operator_id:'TR-0007',site_id:origin}]:[],profiles};break;
   case 'cp_transport_directory':assert.equal(args.p_site_id,origin);json={carriers:[],profiles};break;
   case 'cp_admin_add_site':
    assert.deepEqual(args,{p_name:'Rabat Agdal',p_kind:'depot'});
    json={id:depot,kind:'depot',name:args.p_name,active:true};sites.push(json);break;
   case 'cp_admin_enable_dual_site':
    assert.deepEqual(args,{p_site_id:depot});json=sites.find(s=>s.id===depot);json.kind='both';break;
   case 'cp_save_transport_profile':
    assert.equal(args.p_first_name,'Nabil');assert.equal(args.p_last_name,'El Exemple');assert.equal(args.p_site_id,origin);
    json={id:profile,first_name:args.p_first_name,last_name:args.p_last_name,company:args.p_company,phone:args.p_phone,carrier_user_id:null,vehicles:[]};profiles.push(json);break;
   case 'cp_save_transport_vehicle':
    assert.equal(args.p_profile_id,profile);assert.equal(args.p_identifier,'PARC-07');
    json={id:vehicle,identifier:args.p_identifier,label:args.p_label};profiles[0].vehicles.push(json);break;
   case 'cp_admin_invite':
    invited=true;throw Error('Une fiche ne doit pas inviter un compte');
   case 'cp_create_profile_parcel':
    assert.equal(args.p_profile_id,profile);assert.equal(args.p_vehicle_id,null);assert.equal(args.p_depot_site_id,depot);
    assert.deepEqual([args.p_data.sender.firstName,args.p_data.sender.lastName,args.p_data.sender.name],['Mina','El Exemple','Mina El Exemple']);
    json=row={id,status:'draft',source_site_id:origin,created_at:'2026-01-01T10:00:00Z',tracking_number:'TG-1234-5678-90AB-CDEF-1234',carrier_user_id:null,
     transport:{profile_id:profile,first_name:'Nabil',last_name:'El Exemple',vehicle_identifier:null},data:args.p_data,events:[]};break;
   case 'cp_admin_parcel_removal_options':json={action:'delete',status:'draft',status_revision:0,revision:0};break;
   case 'cp_admin_apply_parcel_removal':
    assert.deepEqual(args,{p_parcel_id:id,p_action:'delete',p_expected_revision:0,p_expected_status:'draft',p_expected_status_revision:0,p_reason:'Erreur de saisie'});
    deletions++;
    if(deletions===1)return route.fulfill({status:409,json:{code:'40001'}});
    row=null;json={id,action:'delete'};break;
   case 'cp_set_parcel_vehicle_checked':
    assert.deepEqual(args,{p_parcel_id:id,p_vehicle_id:vehicle,p_expected_vehicle_id:null,p_expected_status:'draft',p_expected_profile_id:profile});json=row={...row,transport:{...row.transport,vehicle_id:vehicle,vehicle_identifier:'PARC-07'}};break;
   case 'cp_admin_assign_carrier_checked':
    assert.deepEqual(args,{p_parcel_id:id,p_carrier_user_id:driver,p_expected_carrier_id:null,p_expected_profile_id:profile,p_expected_status:'draft'});
    assignments++;
    if(uncertain){uncertain=false;json=row;break;}
    json=row={...row,carrier_user_id:driver};break;
   default:throw Error('RPC inattendue: '+name);
  }
  await route.fulfill({json});
 });
 const button=name=>p.getByRole('button',{name,exact:true});
 await p.goto(url+'#equipe');await p.getByLabel('Courriel').fill('admin@example.invalid');
 await p.getByLabel('Mot de passe').fill('mot de passe fictif');await button('Se connecter').click();
 await button('Créer un colis').click();
 await button('Ajouter un bureau d’arrivée').click();
 assert.equal(await p.getByLabel('Type de bureau').inputValue(),'depot');
 await p.getByLabel('Nom du bureau').fill('Rabat Agdal');await button('Ajouter le bureau').click();
 await p.getByText('Bureau ajouté.').waitFor();
 await p.getByRole('listitem').filter({hasText:'Rabat Agdal'}).getByRole('button',{name:'Activer départ et arrivée'}).click();
 await button('Confirmer départ et arrivée').click();
 await p.getByText(/Ce bureau peut maintenant servir/).waitFor();
 await button('Retour au nouveau colis').click();
 await button('Ajouter une fiche transporteur').click();
 await button('Créer une fiche transporteur').click();
 await p.getByLabel('Prénom',{exact:true}).fill('Nabil');await p.getByLabel('Nom',{exact:true}).fill('El Exemple');
 await button('Enregistrer').click();
 await button('Ajouter un véhicule').click();
 await p.getByLabel('Identifiant du véhicule').fill('PARC-07');
 await button('Enregistrer').click();
 await p.getByText('Véhicule enregistré.').waitFor();
 await button('Retour au nouveau colis').click();
 const direction=p.getByLabel('Sens du trajet');
 await direction.selectOption('ma-fr');
 assert.equal(await p.locator('[name="sender.country"]').inputValue(),'Maroc');
 assert.equal(await p.locator('[name="recipient.country"]').inputValue(),'France');
 await p.locator('[name="recipient.firstName"]').fill('Nora');
 await direction.selectOption('fr-ma');
 assert.equal(await p.locator('[name="sender.country"]').inputValue(),'France');
 assert.equal(await p.locator('[name="recipient.country"]').inputValue(),'Maroc');
 assert.equal(await p.locator('[name="recipient.firstName"]').inputValue(),'Nora');
 await p.locator('select[name=depot]').selectOption(depot);
 await p.locator('select[name=profile]').selectOption(profile);
 await p.getByText(/Un compte conducteur devra être associé/).waitFor();
 for(const [name,value] of Object.entries({'sender.firstName':'Mina','sender.lastName':'El Exemple','sender.address':'Rue Test','sender.city':'Lyon',
  'recipient.firstName':'Nora','recipient.lastName':'Amal','recipient.address':'Rue Essai','recipient.city':'Rabat'}))
   await p.locator('[name="'+name+'"]').fill(value);
 await button('Carnet clients').click();
 await p.getByRole('dialog',{name:'Quitter le nouveau colis ?'}).waitFor();
 await button('Continuer la saisie').click();
 assert.equal(await p.locator('[name="sender.firstName"]').inputValue(),'Mina');
 await button('Enregistrer le colis').click();
 await p.getByText('Aucun compte associé à ce colis',{exact:true}).waitFor();
 assert.equal(row.carrier_user_id,null);assert.equal(invited,false);
 await button('Renseigner le véhicule').click();
 await p.getByRole('dialog',{name:'Véhicule du colis'}).locator('select').selectOption(vehicle);
 await button('Enregistrer le véhicule').click();
 await p.getByText('PARC-07',{exact:true}).waitFor();
 // No real account exists yet: present a focused fallback, not a silent write.
 await button('Associer le compte pour le scan').click();
 const account=p.getByRole('dialog',{name:'Compte de scan du colis'});
 await account.getByText('Aucun compte conducteur actif dans ce bureau.',{exact:true}).waitFor();
 await account.getByRole('button',{name:'Ouvrir la fiche transporteur'}).click();
 await button('Gérer les comptes conducteurs').waitFor();
 await button('Retour au colis').click();
 // Simulate a later administrative link to a genuinely activated operator.
 profiles[0].carrier_user_id=driver;
 await button('Associer le compte pour le scan').click();
 await account.getByText('TR-0007',{exact:true}).waitFor();
 assert.equal(assignments,0);
 await account.getByRole('button',{name:'Confirmer l’association'}).click();
 await account.getByRole('alert').getByText('Association non confirmée.',{exact:false}).waitFor();
 assert.equal(row.carrier_user_id,null);
 await account.getByRole('button',{name:'Revérifier le compte'}).click();
 await account.getByRole('button',{name:'Confirmer l’association'}).click();
 await p.getByText('Compte conducteur associé',{exact:true}).waitFor();
 await p.reload();
 await p.getByText('Compte conducteur associé',{exact:true}).waitFor();
 assert.equal(row.carrier_user_id,driver);
 assert(!(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth)));
 await button('Supprimer le brouillon').click();
 const confirmation=p.getByRole('dialog',{name:'Supprimer ce brouillon ?'});
 await confirmation.getByRole('button',{name:'Annuler'}).click();
 assert.equal(deletions,0);
 const submitRemoval=async()=>{
  await confirmation.getByLabel('Motif de la modification').fill('Erreur de saisie');
  await confirmation.getByLabel('Votre mot de passe administrateur').fill('mot de passe fictif');
  await button('Vérifier mon mot de passe').click();
  await confirmation.getByLabel('Code à 6 chiffres de l’application').fill('123456');
  await button('Confirmer la suppression').click();
 };
 await button('Supprimer le brouillon').click();
 await submitRemoval();
 await p.getByText('Le colis a changé entre-temps. Vérifiez la fiche avant de recommencer.').waitFor();
 assert.equal(deletions,1);
 await button('Revérifier le colis').click();
 await submitRemoval();
 await p.getByText('Brouillon supprimé.',{exact:true}).waitFor();
 await p.getByText('Aucun envoi dans ce bureau',{exact:true}).waitFor();
 assert.equal(deletions,2);assert.equal(await button('Supprimer le brouillon').count(),0);
 assert(!(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth)));
 assert.deepEqual(errors,[]);
 console.log('Premier colis : fiche et véhicule créés sans compte, saisie protégée, compte de scan associé ensuite.');
}finally{await browser.close();}
