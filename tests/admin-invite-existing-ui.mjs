import assert from 'node:assert/strict';
import {chromium,devices} from 'playwright';
const base=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
const user='11111111-1111-4111-8111-111111111111', site='22222222-2222-4222-8222-222222222222';
const token='fixture.'+Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url')+'.fixture';
const inviteId='55555555-5555-4555-8555-555555555555';
const operator={user_id:'44444444-4444-4444-8444-444444444444',operator_id:'TG-9902',active:true,email:'operateur@example.invalid',first_name:'Test',last_name:'Opérateur',site_id:site,role:'agency'};
const browser=await chromium.launch();
try{
 const page=await browser.newPage({...devices['Pixel 7'],viewport:{width:360,height:800},locale:'fr-FR'});
 const calls=[],errors=[],grants=[];
 let permission=false;
 page.setDefaultTimeout(7500);
 page.on('pageerror',err=>errors.push(err.message));
 let invitations=[],owner=true;
 await page.route('https://*.supabase.co/**',route=>{
  const name=new URL(route.request().url()).pathname.split('/').pop();
  const values={
   token:{access_token:token,refresh_token:'fixture',expires_in:3600,user:{id:user}},user:{id:user,factors:[]},
   cp_my_actor:{role:'agency',operator_id:'TG-9901',site_id:site},
   cp_my_admin:{role:owner?'dev_admin':'tata_admin'},
   cp_city_colors:{},cp_page_parcels:{parcels:[],next_cursor:null},
   cp_admin_health:{schema_version:'fixture'},
   cp_admin_team:{sites:[{id:site,name:'Bureau fictif',kind:'both',active:true}],operators:[operator,{...operator,user_id:'inactive',operator_id:'TG-9903',email:'inactif@example.invalid',active:false}],admins:[],admin_invites:invitations}
  };
  if(name==='cp_admin_parcel_contact_permission'){
   assert.deepEqual(route.request().postDataJSON(),{p_user_id:operator.user_id});
   return route.fulfill({json:{site_id:site,correct_contacts:permission}});
  }
  if(name==='cp_admin_set_parcel_contact_permission'){
   const body=route.request().postDataJSON();
   assert.deepEqual(body,{p_user_id:operator.user_id,p_site_id:site,p_enabled:!permission,p_expected:permission});
   grants.push(body.p_enabled);permission=body.p_enabled;
   return route.fulfill({json:{site_id:site,correct_contacts:permission}});
  }
  if(name==='logout')return route.fulfill({status:204});
  if(name==='cp_admin_invite_owner_account'){
   assert(owner,'Only dev owner can invite another administrator');
   calls.push(route.request().postDataJSON());
   invitations=[{id:inviteId,email:operator.email,expires_at:'2100-01-01'}];
   return route.fulfill({json:{id:inviteId,expires_at:'2100-01-01'}});
  }
  if(!Object.hasOwn(values,name))return route.fulfill({status:404,json:{error:'fixture inconnue '+name}});
  return route.fulfill({json:values[name]});
 });
 const button=name=>page.getByRole('button',{name,exact:true});
 async function signIn(){
  await page.getByLabel('Courriel').fill('admin@example.invalid');
  await page.getByLabel('Mot de passe').fill('mot de passe fictif');
  await button('Se connecter').click();await button('Comptes et accès').waitFor();
 }
 await page.goto(base+'#equipe');await signIn();
 await button('Comptes et accès').click();await button('Équipe').click();
 const operatorCard=page.locator('.cp-person-card').filter({hasText:'TG-9902'});
 assert.equal(await page.locator('.cp-person-card').filter({hasText:'TG-9903'}).getByRole('button',{name:'Préparer l’invitation administrateur'}).count(),0);
 await operatorCard.getByRole('button',{name:'Modifier l’affectation'}).click();
 const form=operatorCard.locator('form');
 const shortcut=form.getByRole('button',{name:'Préparer l’invitation administrateur'});
 assert.equal(await form.getByRole('radio',{name:'Employé au départ'}).count(),1);
 assert.equal(await form.getByRole('radio',{name:'Conducteur (compte de scan)'}).count(),1);
 assert.equal(await form.getByRole('radio',{name:'Employé à l’arrivée'}).count(),1);
 const roleBoxes=await form.locator('.cp-account-role').evaluateAll(nodes=>nodes.map(el=>{const r=el.getBoundingClientRect();return [r.y,r.width,r.height]}));
 assert(roleBoxes.every(([y,w,h])=>y===roleBoxes[0][0]&&w>=44&&h>=44));
 if(process.env.CP_ADMIN_PREVIEW){await shortcut.scrollIntoViewIfNeeded();await page.screenshot({path:process.env.CP_ADMIN_PREVIEW,scale:'css'});}

 await form.getByLabel('Prénom',{exact:true}).fill('Modification non enregistrée');
 assert(await shortcut.isDisabled(),'Ne pas perdre une saisie pour ouvrir les droits');
 await form.getByLabel('Prénom',{exact:true}).fill(operator.first_name);
 const rights=form.getByRole('group',{name:'Droits sur les colis'});
 await rights.getByRole('button',{name:'Voir les droits sur les colis'}).click();
 const editRight=rights.getByRole('checkbox',{name:'Autoriser la correction des coordonnées'});
 const saveRight=rights.getByRole('button',{name:'Enregistrer les droits sur les colis'});
 assert.equal(await editRight.isChecked(),false);
 await editRight.check();assert.deepEqual(grants,[]);
 await saveRight.click();await rights.getByRole('status').waitFor();
 assert.deepEqual(grants,[true]);
 await editRight.uncheck();
 await saveRight.click();await rights.getByRole('status').waitFor();
 assert.deepEqual(grants,[true,false]);
 await shortcut.click();
 const option=page.getByLabel('Compte d’équipe existant');
 assert.equal(await option.inputValue(),operator.user_id);
 assert.equal(await option.locator('option[value=inactive]').count(),0);
 await button('Confirmer l’invitation administrateur').waitFor();
 assert.deepEqual(calls,[],'Le raccourci ne fait aucune écriture');
 await button('Annuler').click();assert.deepEqual(calls,[]);
 await button('Préparer l’invitation').click();
 assert.deepEqual(calls,[]);
 await button('Annuler').click();assert.deepEqual(calls,[]);
 await button('Préparer l’invitation').click();await button('Confirmer l’invitation administrateur').click();
 await page.getByText('Aucun code à envoyer.',{exact:false}).waitFor();
 assert.equal(await page.getByLabel('Code d’invitation à copier').count(),0);
 assert.deepEqual(calls,[{p_user_id:operator.user_id}]);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
 await button('Se déconnecter').click();
 owner=false;await signIn();await button('Comptes et accès').click();
 await page.getByRole('heading',{name:'Administration',exact:true}).waitFor();
 assert.equal(await button('Droits admin').count(),0);
 assert.equal(await page.getByLabel('Compte d’équipe existant').count(),0);
 await button('Équipe').click();
 assert.equal(await button('Préparer l’invitation administrateur').count(),0);
 assert.deepEqual(errors,[]);
 console.log('Attribution admin depuis un compte actif : aperçu sans écriture, aucun code ni changement immédiat, propriétaire seul.');
}finally{await browser.close();}
