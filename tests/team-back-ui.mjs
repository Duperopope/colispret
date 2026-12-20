import assert from 'node:assert/strict';
import {chromium,devices} from 'playwright';
const base=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
const user='11111111-1111-4111-8111-111111111111', site='22222222-2222-4222-8222-222222222222',
 id='33333333-3333-4333-8333-333333333333', ref='TG-AB12-CD34-EF56-AB78-CD90';
const token='fixture.'+Buffer.from(JSON.stringify({aal:'aal1'})).toString('base64url')+'.fixture';
const parcel={id,tracking_number:ref,status:'draft',created_at:'2026-12-18T10:00:00Z',data:{recipient:{city:'Meknès',name:'Client fictif'}},events:[]};
const browser=await chromium.launch();
try{
 for(const profile of [{...devices['Pixel 7'],viewport:{width:360,height:800}},{viewport:{width:1440,height:900}}]){
  const context=await browser.newContext({...profile,locale:'fr-FR'});
  const p=await context.newPage();p.setDefaultTimeout(7500);
  const errors=[];p.on('pageerror',err=>errors.push(err.message));
  let connections=0,logouts=0,claimed=false, secondRole='agency';
  await p.route('https://*.supabase.co/**',route=>{
   const name=new URL(route.request().url()).pathname.split('/').pop();
   const role=secondRole;
   const data={
    token:{access_token:token,refresh_token:'fixture',expires_in:3600,user:{id:user}},
    user:{id:user,factors:[]},cp_my_actor:{role,operator_id:'TG-9901',site_id:site},
    cp_my_admin:claimed?{role:'tata_admin'}:null,cp_activate_my_admin:false,cp_activate_my_admin_invite:false,cp_city_colors:{},cp_get_parcel:parcel,
    cp_my_parcel_permissions:{correct_contacts:false},cp_page_parcels:{parcels:[parcel],next_cursor:null},
    cp_dispatch_options:{depots:[{id:site,name:'Dépôt de test'}],profiles:[{id:'fixture-transport',first_name:'Test',last_name:'Conducteur',vehicles:[]}],carriers:[]},
    cp_office_profiles:[{id:site,name:'Bureau fictif',kind:'both',city:'Meknès',country:'Maroc'}]
   };
   if(name==='token'){connections++;}
   if(name==='logout'){logouts++;return route.fulfill({status:204});}
   if(name==='cp_claim_invite'){claimed=true;return route.fulfill({json:{role:'tata_admin'}});}
   if(!Object.hasOwn(data,name))return route.fulfill({status:404,json:{error:'fixture inconnue '+name}});
   return route.fulfill({json:data[name]});
  });
  const button=(name)=>p.getByRole('button',{name,exact:true});
  const roleHome=()=>secondRole==='carrier'?button('Scanner un colis').waitFor():p.getByRole('heading',{name:secondRole==='agency'?'Colis du bureau':'Colis affectés',exact:true}).waitFor();
  const nativeBack=()=>p.evaluate(()=>window.dispatchEvent(new Event('colispret-native-back',{cancelable:true})));
  const enter=()=>p.locator('.tg-header').getByRole('link',{name:/^(Connexion|Espace équipe)$/}).click();
  const login=async()=>{
   await p.getByLabel('Courriel').fill('test@example.invalid');
   await p.getByLabel('Mot de passe').fill('mot de passe fictif');
   await button('Se connecter').click();await roleHome();
  };
  await p.goto(base);
  await enter();await login();
  await p.goBack();await p.getByRole('heading',{name:'France ↔ Maroc',exact:true}).waitFor();
  await p.goForward();await roleHome();
  await p.getByRole('link',{name:'Accueil',exact:true}).click();await p.getByRole('heading',{name:'France ↔ Maroc',exact:true}).waitFor();
  await p.locator('.tg-header').getByRole('link',{name:'Espace équipe',exact:true}).waitFor();
  await p.reload();await enter();await roleHome();
  assert.equal(connections,1,'Retour vers le public et nouvelle entrée après rechargement ne redemandent pas le mot de passe');
  await p.locator('.cp-parcel-row').click();
  await p.getByRole('heading',{name:ref,exact:true}).waitFor();
  await p.goBack();
  await roleHome();
  await p.locator('.cp-parcel-row').click();
  await button('Étiquette QR').click();await p.locator('.cp-thermal').waitFor();
  await p.goBack();await p.getByRole('heading',{name:ref,exact:true}).waitFor();
  await button('Étiquette QR').click();await p.locator('.cp-thermal').waitFor();
  assert.equal(await nativeBack(),false);
  await p.getByRole('heading',{name:ref,exact:true}).waitFor();
  assert.equal(await nativeBack(),false);await roleHome();
  await button('Créer un colis').click();
  await p.locator('input[name="sender.firstName"]').fill('Prénom test');
  await p.goBack();
  await p.getByRole('dialog',{name:'Quitter le nouveau colis ?'}).waitFor();
  await button('Continuer la saisie').click();
  assert.equal(await p.locator('input[name="sender.firstName"]').inputValue(),'Prénom test');
  assert.equal(await nativeBack(),false);
  await button('Quitter sans enregistrer').click();
  await roleHome();
  await button('Mon compte d’équipe').click();
  await p.getByText('J’ai un code d’invitation',{exact:true}).click();
  await p.getByLabel('Code d’invitation').fill('a'.repeat(64));
  await button('Activer mon accès').click();
  await button('Comptes et accès').waitFor();
  assert.equal(logouts,0);
  await button('Se déconnecter').click();
  await button('Se connecter').waitFor();
  assert.equal(logouts,1);
  await p.goBack();await p.getByRole('heading',{name:'France ↔ Maroc',exact:true}).waitFor();
  await enter();
  await button('Se connecter').waitFor();
  assert.equal(await p.locator('.cp-parcel-row').count(),0);
  assert.equal(connections,1,'L’historique ne restaure rien après déconnexion explicite');
  claimed=false;
  for(const role of ['carrier','depot']){
   secondRole=role;await login();
   await button('Scanner un colis').waitFor();
   assert.equal(await button('Créer un colis').count(),0);
   assert.equal(await button('Carnet clients').count(),0);
   await button('Scanner un colis').click();
   await p.getByRole('dialog',{name:'Scanner un colis partagé'}).waitFor();
   assert.equal(await nativeBack(),false);
   await p.getByRole('dialog',{name:'Scanner un colis partagé'}).waitFor({state:'hidden'});
   await button('Se déconnecter').click();await button('Se connecter').waitFor();
  }
  assert.deepEqual(errors,[]);
  await context.close();
  console.log(profile.viewport.width+' px : retour navigateur/Android, brouillon, aperçu, compte, rôle et déconnexion explicite vérifiés.');
 }
}finally{await browser.close();}
