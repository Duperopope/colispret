import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['127.0.0.1','localhost'].includes(new URL(url).hostname));
const browser=await chromium.launch();
const id='910aa917-1100-455c-b487-1a9aac81d902', challenge='ff236984-fbd5-4c7f-9fbe-50075745b98d';
const token=aal=>'fixture.'+Buffer.from(JSON.stringify({aal})).toString('base64url')+'.fixture';
const session=aal=>({access_token:token(aal),refresh_token:'fixture-refresh',user:{id:'fixture'}});
try{
 for(const width of [320,390,1440]){
  const context=await browser.newContext(width<400?{...devices['iPhone 13'],viewport:{width,height:820}}:{viewport:{width,height:920}});
  const page=await context.newPage();page.setDefaultTimeout(7500);
  const business=[],errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('https://*.supabase.co/**',route=>{
   const req=route.request(), name=new URL(req.url()).pathname.split('/').pop();
   if(name==='token')return route.fulfill({json:session('aal1')});
   if(name==='user')return route.fulfill({json:{id:'fixture',factors:[{id,factor_type:'totp',status:'verified'}]}});
   if(name==='challenge')return route.fulfill({json:{id:challenge}});
   if(name==='verify'){
    if(req.postDataJSON().code!=='000123')return route.fulfill({status:422,json:{error_code:'mfa_verification_failed'}});
    return route.fulfill({json:session('aal2')});
   }
   if(name==='logout')return route.fulfill({status:204});
   assert.equal(req.headers().authorization,'Bearer '+token('aal2'));
   business.push(name);
   const bodies={cp_my_actor:{role:'agency',operator_id:'TG-9901'},cp_my_admin:{role:'dev_admin'},
    cp_city_colors:{},cp_page_parcels:{parcels:[],next_cursor:null}};
   assert.ok(Object.hasOwn(bodies,name),name);
   return route.fulfill({json:bodies[name]});
  });
  const button=n=>page.getByRole('button',{name:n,exact:true});
  async function login(){
   await page.getByLabel('Courriel').fill('fixture@example.invalid');
   await page.getByLabel('Mot de passe').fill('mot de passe fictif');
   await button('Se connecter').click();
   await page.getByRole('heading',{name:'Vérifier la connexion'}).waitFor();
  }
  await page.goto(url+'#equipe');
  await login();
  assert.equal(await button('Créer un colis').count(),0);
  assert.equal(await button('Administration').count(),0);
  assert.deepEqual(business,[]);
  const code=page.getByLabel('Code à 6 chiffres de l’application');
  assert.equal(await code.getAttribute('inputmode'),'numeric');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await code.fill('111111');await button('Valider le code').click();
  await page.getByRole('alert').getByText(/Le code n’a pas pu être vérifié/).waitFor();
  assert.deepEqual(business,[]);
  await code.fill('000123');await button('Valider le code').click();
  await button('Créer un colis').waitFor();
  await page.getByText('Super-administrateur',{exact:true}).waitFor();
  assert.ok(business.includes('cp_page_parcels'));
  const count=business.length;
  await button('Se déconnecter').click();
  await login();
  await button('Annuler la connexion').click();
  await button('Se connecter').waitFor();
  assert.equal(business.length,count);
  assert.deepEqual(errors,[]);
  await context.close();
 }
 console.log('Connexion MFA : challenge avant données, code incorrect, code à zéro initial, annulation et nouvelle connexion ; 320/390/1440.');
}finally{await browser.close();}
