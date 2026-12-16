import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
const browser=await chromium.launch();
const origin='15000000-0000-4000-8000-000000000001',depot='15000000-0000-4000-8000-000000000002',driver='15000000-0000-4000-8000-000000000003';
const session={access_token:'fixture.'+Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url')+'.fixture',refresh_token:'fixture',user:{id:'fixture'}};
let sites=[{id:origin,kind:'agency',name:'Saint-Étienne',active:true}], invites=[],active=false;
const p=await browser.newPage({viewport:{width:360,height:720},isMobile:true,hasTouch:true});
const errors=[];p.on('pageerror',e=>errors.push(e.message));p.setDefaultTimeout(7500);
try{
 await p.route('https://*.supabase.co/**',async route=>{
  const req=route.request(), name=new URL(req.url()).pathname.split('/').pop(), args=req.postDataJSON();
  let json;
  switch(name){
   case 'token':json=session;break;
   case 'cp_my_actor':json={role:'agency',operator_id:'TG-9901',site_id:origin};break;
   case 'cp_my_admin':json={role:'dev_admin'};break;
   case 'cp_admin_health':json={schema_version:'fixture'};break;
   case 'cp_admin_team':json={sites,invites,operators:[]};break;
   case 'cp_city_colors':json={};break;
   case 'cp_page_parcels':json={parcels:[],next_cursor:null};break;
   case 'cp_dispatch_options':json={depots:sites.filter(s=>['depot','both'].includes(s.kind)),carriers:active?[{user_id:driver,operator_id:'TR-0001'}]:[]};break;
   case 'cp_admin_add_site':
    assert.deepEqual(args,{p_name:'Rabat Agdal',p_kind:'depot'});
    json={id:depot,kind:'depot',name:args.p_name,active:true};sites.push(json);break;
   case 'cp_admin_enable_dual_site':
    assert.deepEqual(args,{p_site_id:depot});json=sites.find(s=>s.id===depot);json.kind='both';break;
   case 'cp_admin_invite':
    assert.deepEqual(args,{p_email:'conducteur@example.invalid',p_operator_id:'TR-0001',p_role:'carrier',p_site_id:origin});
    json={id:driver,expires_at:'2099-12-29T10:00:00Z',token:'fictitious-code'};
    invites.push({...json,role:'carrier',status:'pending',operator_id:args.p_operator_id,site_id:origin,email:args.p_email});break;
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
 assert.equal(await button('Ajouter un bureau d’arrivée').count(),0);
 await button('Inviter un transporteur').click();
 assert.equal(await p.getByLabel('Agence de rattachement').inputValue(),origin);
 await p.getByLabel('Adresse e-mail',{exact:true}).fill('conducteur@example.invalid');
 await button('Créer l’invitation').click();
 await p.getByText(/Aucun e-mail n’a été envoyé/).waitFor();
 await p.getByText(/Invitation en attente : le transporteur/).waitFor();
 await button('Retour au nouveau colis').click();
 await button('Inviter un transporteur').waitFor();
 assert.equal(await p.locator('select[name=depot]').count(),0,'Invitation seule ne donne pas les accès');
 active=true;
 await button('Vérifier la disponibilité').click();
 await p.locator('select[name=depot]').selectOption(depot);
 await p.locator('select[name=carrier]').selectOption(driver);
 assert(!(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth)));
 assert.deepEqual(errors,[]);
 console.log('Premier colis : créer bureau, double fonction, invitation transporteur, attente et retour à la saisie (mobile).');
}finally{await browser.close();}
