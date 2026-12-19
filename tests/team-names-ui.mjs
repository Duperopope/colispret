import {chromium} from 'playwright';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
const server=await createServer({server:{host:'127.0.0.1',port:0}});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 const width=Number(process.env.CP_ACCOUNT_WIDTH)||360;
 const p=await browser.newPage({viewport:{width,height:720},isMobile:width<600,hasTouch:width<600});
 p.setDefaultTimeout(5000);
 const actor={role:'agency',operator_id:'TG-9901',site_id:'site'};
 const team={sites:[{id:'site',name:'Lyon',kind:'both',active:true}],operators:[],invites:[]};
 const errors=[];const updates=[];p.on('pageerror',e=>errors.push(e.message));
 const btn=name=>p.getByRole('button',{name,exact:true});
 const field=name=>p.getByLabel(name,{exact:true});
 await p.route('https://*.supabase.co/**',async route=>{
  const req=route.request(),rpc=new URL(req.url()).pathname.split('/').pop(),args=req.postDataJSON();
  let json;
  switch(rpc){
   case 'token':json={access_token:'fixture.'+Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url')+'.fixture',refresh_token:'fixture',user:{id:'fixture'}};break;
   case 'cp_my_actor':json=actor;break;
   case 'cp_my_admin':json={role:'dev_admin'};break;
   case 'cp_admin_health':json={schema_version:'fixture'};break;
   case 'cp_admin_team':json=team;break;
   case 'cp_city_colors':json={};break;
   case 'cp_page_parcels':json={parcels:[],next_cursor:null};break;
   case 'cp_admin_invite_named':
    assert.deepEqual(args,{p_first_name:'Ali',p_last_name:'El Exemple',p_email:'ali@example.invalid',p_role:'carrier',p_operator_id:'TR-0001',p_site_id:'site'});
    team.operators.push({user_id:'driver',operator_id:args.p_operator_id,role:args.p_role,first_name:args.p_first_name,last_name:args.p_last_name,site_id:'site',active:true});
    json={id:'invite',token:'fictif',expires_at:'2030-01-01'};break;
   case 'cp_admin_update_existing_operator': {
    assert.equal(args.p_last_name,'El Exemple');assert.equal(args.p_first_name,'Amir');assert.equal(args.p_user_id,'driver');
    const before=team.operators[0];
    assert.deepEqual(args.p_expected,Object.fromEntries(['operator_id','role','site_id','active','first_name','last_name'].map(f=>[f,before[f]])));
    updates.push(args);
    json=team.operators[0]={...before,first_name:args.p_first_name,role:args.p_role,operator_id:args.p_operator_id,site_id:args.p_site_id,active:args.p_active};break;
   }
   default:throw Error('RPC inattendue: '+rpc);
  }
  await route.fulfill({json});
 });
 await p.goto('http://127.0.0.1:'+server.httpServer.address().port+'/colispret/#equipe');
 await field('Courriel').fill('admin@example.invalid');await field('Mot de passe').fill('fixture');await btn('Se connecter').click();
 await btn('Comptes et accès').click();await btn('Comptes conducteurs').click();
 await btn('Ajouter un compte').click();
 assert.equal(await p.locator('#cp-create-account').evaluate(el=>el===document.activeElement),true);
 await field('Nom').fill('El Exemple');await field('Prénom').fill('Ali');await field('Adresse e-mail').fill('ali@example.invalid');
 await p.getByRole('combobox',{name:'Agence de rattachement'}).selectOption('site');await btn('Préparer l’accès d’équipe').click();
 await p.locator('.cp-person-card').filter({hasText:'TR-0001'}).getByText('Ali El Exemple',{exact:true}).waitFor();
 await p.getByText(/Accès préparé pour ali@example.invalid/).waitFor();
 assert(await p.getByRole('link',{name:'Ouvrir le lien à partager'}).isVisible());
 assert.equal(await field("Lien commun à toute l’équipe").inputValue(),"https://duperopope.github.io/colispret/#equipe");
 assert.equal(await field("Code d’invitation à copier").isVisible(),false);
 await p.getByText("Code de secours à usage unique").click();
 assert.equal(await field("Code d’invitation à copier").inputValue(),"fictif");
 await btn('Modifier l’affectation').click();
 const edit=p.locator('.cp-account-record form').filter({hasText:'Modifier l’affectation'});
 assert.equal(await edit.count(),1);
 assert(await edit.getByRole('radio',{name:'Conducteur (compte de scan)'}).isChecked());
 assert(await edit.getByRole('radio',{name:'Employé à l’arrivée'}).isVisible());
 const actions=p.locator('.cp-account-record .cp-account-actions').first();
 const actionBox=await actions.boundingBox(), editButton=await actions.getByRole('button',{name:'Modifier l’affectation'}).boundingBox();
 assert(editButton.width>=44&&editButton.height>=44&&editButton.width<=actionBox.width);

 assert.equal(await edit.getByLabel('Nom',{exact:true}).inputValue(),'El Exemple');
 await edit.getByLabel('Prénom',{exact:true}).fill('Amir');await btn('Enregistrer').click();
 await p.locator('.cp-person-card').filter({hasText:'TR-0001'}).getByText('Amir El Exemple',{exact:true}).waitFor();
 assert.equal(updates.length,1);
 await btn('Modifier l’affectation').click();
 await edit.locator('label.cp-account-role:has(input[value=agency])').click();
 assert.equal(await edit.locator('select').inputValue(),'site');
 await btn('Enregistrer').click();
 const review=p.getByRole('dialog',{name:'Appliquer les droits à ce compte ?'});
 await review.getByRole('button',{name:'Annuler',exact:true}).click();
 assert.equal(updates.length,1);
 await btn('Enregistrer').click();await review.getByRole('button',{name:'Appliquer les droits',exact:true}).click();
 await p.locator('.cp-person-card').filter({hasText:'TG-0001'}).getByText('Amir El Exemple',{exact:true}).waitFor();
 assert.equal(updates.length,2);
 assert.equal(team.operators[0].user_id,'driver');
 await field('Rechercher un compte').fill('sans résultat');
 await p.getByText('Aucun compte ne correspond à la recherche.',{exact:true}).waitFor();
 await field('Rechercher un compte').fill('amir');
 await p.getByText('Amir El Exemple',{exact:true}).waitFor();
 await field('Filtrer les comptes').selectOption('carrier');
 await p.getByText('Aucun compte ne correspond à la recherche.',{exact:true}).waitFor();
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 assert.deepEqual(errors,[]);
 console.log('Comptes : invitation nominative et modification sur mobile vérifiées.');
}finally{await browser?.close();await server.close();}
