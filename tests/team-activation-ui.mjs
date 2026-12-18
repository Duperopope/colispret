// Existing confirmed staff, no matching invitation, lost reply, manual admin
// fallback and registration failure. All cloud calls intercepted, no real mail.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['127.0.0.1','localhost'].includes(new URL(url).hostname));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
try{
 for(const width of [360,1280]){
  const p=await browser.newPage({viewport:{width,height:800},isMobile:width<600,hasTouch:width<600,serviceWorkers:'block'});
  p.setDefaultTimeout(7500);
  const errors=[];p.on('pageerror',err=>errors.push(err.message));
  const btn=name=>p.getByRole('button',{name,exact:true});
  const field=name=>p.getByLabel(name,{exact:true});
  const actor={role:'agency',operator_id:'TG-9902',site_id:'site',user_id:'fixture'};
  let scenario='start',assigned=false,admin=false,matches=0,automatic=0,manual=0;
  await p.route('https://*.supabase.co/**',async route=>{
   const req=route.request(),rpc=new URL(req.url()).pathname.split('/').pop();
   let json;
   switch(rpc){
    case 'signup':return route.fulfill({status:400,json:{error_code:'email_address_not_authorized'}});
    case 'token':json={access_token:'fixture',refresh_token:'fixture',user:{id:'fixture',email:'staff@example.invalid'}};break;
    case 'logout':return route.fulfill({status:204});
    case 'user':json={id:'fixture',email:'staff@example.invalid',factors:[]};break;
    case 'cp_my_actor':json=assigned?actor:null;break;
    case 'cp_my_admin':json=admin?{role:'tata_admin'}:null;break;
    case 'cp_activate_my_admin_invite':assert.deepEqual(req.postDataJSON(),{});json=scenario==='auto-admin';if(json){automatic++;admin=true;}break;
    case 'cp_activate_my_admin':case 'cp_activate_my_agency':json=false;break;
    case 'cp_activate_my_team':
     assert.deepEqual(req.postDataJSON(),{});assert.equal(req.headers().authorization,'Bearer fixture');
     matches++;
     if(scenario==='offline')return route.abort();
     assigned=scenario==='start';json=assigned;break;
    case 'cp_claim_invite':
     assert.equal(scenario,'manual');assert.equal(req.postDataJSON().p_token,'a'.repeat(64));
     manual++;admin=true;json={role:'tata_admin'};break;
    case 'cp_city_colors':json={};break;
    case 'cp_page_parcels':assert.ok(assigned);json={parcels:[],next_cursor:null};break;
    default:throw Error('RPC inattendue : '+rpc);
   }
   await route.fulfill({json});
  });
  const login=async()=>{
   await field('Courriel').fill('staff@example.invalid');
   await field('Mot de passe').fill('fixture-password');
   await btn('Se connecter').click();
  };
  await p.goto(url+(width===360?'#equipe':'?code=discard-this-fixture'));
  await btn('Se connecter').waitFor();
  assert.equal(p.url(),url+'#equipe');assert.equal(matches,0);
  await login();
  await btn('Créer un colis').waitFor();
  assert.equal(matches,1);assert.equal(await btn('Comptes et accès').count(),0);
  await p.reload();await btn('Créer un colis').waitFor();assert.equal(matches,1);
  await btn('Se déconnecter').click();await btn('Première connexion').waitFor();
  assigned=false;scenario='none';
  await login();await btn('Vérifier mon accès').waitFor();
  assert.equal(await btn('Créer un colis').count(),0);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  scenario='offline';await btn('Vérifier mon accès').click();await p.getByRole('alert').waitFor();
  scenario='start';await btn('Vérifier mon accès').click();await btn('Créer un colis').waitFor();
  assert.equal(matches,4);
  await btn('Se déconnecter').click();await btn('Première connexion').click();
  await field('Courriel').fill('staff@example.invalid');await field('Mot de passe').fill('fixture-password');
  await btn('Créer mon compte').click();await p.getByText(/Le service ne peut pas envoyer/).waitFor();
  assigned=false;scenario='manual';await login();
  await p.getByText('J’ai un code d’invitation').click();
  await field('Code d’invitation').fill('a'.repeat(64));await btn('Activer mon accès').click();
  await btn('Sécuriser mon accès').waitFor();assert.equal(matches,5);
  await btn('Se déconnecter').click();
  assigned=true;admin=false;scenario='auto-admin';
  await login();await btn('Sécuriser mon accès').waitFor();
  assert.equal(automatic,1);assert.equal(manual,1);
  assert.equal(await field('Code d’invitation').count(),0);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);await p.close();
  console.log('Activation équipe vérifiée : '+width+' px.');
 }
}finally{await browser.close();}
