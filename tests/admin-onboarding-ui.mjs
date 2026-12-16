import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
const browser=await chromium.launch();
const base='https://npduxphuhsalmkmlhebs.supabase.co/**';
try{
 for(const width of [320,1107]){
  const p=await browser.newPage({viewport:{width,height:820}});
  const error=[];
  p.on('pageerror',e=>error.push(e.message));
  await p.route(base,async route=>{
   const name=new URL(route.request().url()).pathname.split('/').pop();
   const bodies={
    token:{access_token:'token-fixture',refresh_token:'refresh-fixture',expires_in:3600,user:{id:'fixture'}},
    cp_my_actor:{role:'agency',operator_id:'TG-9901'},cp_my_admin:{role:'dev_admin'},
    cp_page_parcels:{parcels:[],next_cursor:null},cp_city_colors:{},cp_dispatch_options:{depots:[],carriers:[],profiles:[]},user:{id:'fixture',factors:[]}
   };
   assert.ok(Object.hasOwn(bodies,name),'RPC non prévu '+name);
   await route.fulfill({json:bodies[name]});
  });
  await p.goto(url);
  await p.getByRole('link',{name:'Connexion',exact:true}).click();
  await p.getByLabel('Courriel').fill('test@example.invalid');await p.getByLabel('Mot de passe').fill('mot de passe fictif');
  await p.getByRole('button',{name:'Se connecter',exact:true}).click();
  await p.getByText('Super-administrateur',{exact:true}).waitFor();
  await p.getByRole('button',{name:'Créer un colis',exact:true}).click();
  await p.getByRole('heading',{name:'Préparer le trajet',exact:true}).waitFor();
  await p.getByRole('button',{name:'Ajouter un bureau d’arrivée',exact:true}).click();
  await p.getByRole('heading',{name:'Double vérification administrateur',exact:true}).waitFor();
  await p.getByRole('button',{name:/Configurer mon application|Commencer la configuration/}).waitFor();
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth),false);
  assert.deepEqual(error,[]);
  await p.close();
 }
 console.log('Accès propriétaire, premier colis et double vérification vérifiés à 320 et 1107 px.');
}finally{await browser.close();}
