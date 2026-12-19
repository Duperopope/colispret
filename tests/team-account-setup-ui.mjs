import {chromium,devices} from 'playwright';
import {createServer} from 'vite';
import assert from 'node:assert/strict';
const server=await createServer({server:{host:'127.0.0.1',port:0}});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 const url='http://127.0.0.1:'+server.httpServer.address().port+'/colispret/#equipe';
 for(const [known,width] of [[false,320],[true,1440]]){
  const c=await browser.newContext(width<400?{...devices['Pixel 7'],viewport:{width,height:820}}:{viewport:{width,height:920}});
  await c.grantPermissions(['clipboard-read','clipboard-write']);
  const p=await c.newPage(), writes=[],callNames=[],errors=[];
  p.setDefaultTimeout(7500);p.on('pageerror',e=>errors.push(e.message));
  const actor={role:'agency',operator_id:'TG-9901',site_id:'site'};
  const team={sites:[{id:'site',name:'Lyon',kind:'both',active:true}],operators:[],invites:[]};
  const addr='operator@example.invalid';
  await p.route('https://*.supabase.co/**',async route=>{
   const req=route.request(),rpc=new URL(req.url()).pathname.split('/').pop(),args=req.postDataJSON();
   callNames.push(rpc);
   if(rpc==='cp_admin_invite_named'){
    writes.push(args);
    assert.deepEqual(args,{p_first_name:'Ali',p_last_name:'Exemple',p_email:addr,p_role:'agency',p_operator_id:'TG-0001',p_site_id:'site'});
    const expires_at=new Date(Date.now()+86400000).toISOString();
    team.invites.push({id:'i-1',email:addr,role:'agency',site_id:'site',operator_id:'TG-0001',first_name:'Ali',last_name:'Exemple',expires_at});
    return route.fulfill({json:{id:'i-1',token:'NE PAS COPIER CE CODE',expires_at}});
   }
   const data={token:{access_token:'fixture.'+Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url')+'.fixture',refresh_token:'fixture',user:{id:'fixture'}},
    cp_my_actor:actor,cp_my_admin:{role:'dev_admin'},cp_admin_health:{schema_version:'fixture'},cp_admin_team:team,cp_city_colors:{},cp_page_parcels:{parcels:[],next_cursor:null}};
   assert(Object.hasOwn(data,rpc),rpc);
   return route.fulfill({json:data[rpc]});
  });
  const button=n=>p.getByRole('button',{name:n,exact:true});
  await p.goto(url);
  await p.getByLabel('Courriel').fill('admin@example.invalid');
  await p.getByLabel('Mot de passe').fill('fixture');
  await button('Se connecter').click();
  await button('Comptes et accès').click();
  await button('Équipe').click();
  await button('Ajouter un compte').click();
  const form=p.locator('#cp-invite-form');
  assert.equal(await form.locator('input[type=password]').count(),0);
  assert(await form.getByRole('radio',{name:/Nouvel utilisateur/}).isChecked());
  if(known)await form.getByRole('radio',{name:/Compte déjà inscrit/}).check();
  await form.getByLabel('Nom',{exact:true}).fill('Exemple');
  await form.getByLabel('Prénom',{exact:true}).fill('Ali');
  await form.getByLabel('Adresse e-mail',{exact:true}).fill(addr);
  await form.getByRole('combobox',{name:'Bureau'}).selectOption('site');
  await button('Préparer l’accès d’équipe').click();
  const result=p.locator('.cp-account-onboarding-pending');
  await result.getByText('En attente d’activation',{exact:true}).waitFor();
  assert.match(await result.innerText(),known?/Vérifier mon accès/:/Première connexion/);
  assert.equal(await p.locator('.cp-person-card').count(),0);
  assert.equal(writes.length,1);
  assert.equal(await p.getByLabel('Code d’invitation à copier').isVisible(),false);
  await button('Copier les instructions').click();
  await button('Instructions copiées').waitFor();
  const clip=await p.evaluate(()=>navigator.clipboard.readText());
  assert.match(clip,/https:\/\/duperopope.github.io\/colispret\/#equipe/);
  assert.doesNotMatch(clip,/NE PAS COPIER/);
  assert.match(clip,known?/Vérifier mon accès/:/Première connexion/);
  await form.getByLabel('Adresse e-mail',{exact:true}).fill(addr.toUpperCase());
  await form.getByText('Un accès attend déjà l’activation pour cette adresse.',{exact:false}).waitFor();
  assert.equal(await button('Préparer l’accès d’équipe').isEnabled(),false);
  assert.equal(writeCount(callNames,'token'),1);
  assert.equal(callNames.includes('signup'),false);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
  await c.close();
 }
 console.log('Équipe : nouveau compte et compte existant, attente explicite, lien sans code, doublon bloqué, aucune inscription ni aucun courriel émis.');
} finally {await browser?.close();await server.close();}
function writeCount(list,name){return list.filter(x=>x===name).length;}
