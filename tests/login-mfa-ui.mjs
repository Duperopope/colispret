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
  const context=await browser.newContext(width<400?{...devices[width===390?'Pixel 7':'iPhone 13'],viewport:{width,height:820}}:{viewport:{width,height:920}});
  const page=await context.newPage();page.setDefaultTimeout(7500);
  const business=[],errors=[];
  let userFails=false,revoked=false,rotations=0,logins=0;
  page.on('pageerror',err=>errors.push(err.message));
  await page.route('https://*.supabase.co/**',route=>{
   const req=route.request(), name=new URL(req.url()).pathname.split('/').pop();
   if(name==='token'){
    if(req.url().includes('grant_type=refresh_token')){
     assert.equal(req.postDataJSON().refresh_token,rotations?'rotated-'+rotations:'fixture-refresh');
     return route.fulfill({json:{...session('aal2'),refresh_token:'rotated-'+(++rotations),expires_in:30}});
    }
    logins++;return route.fulfill({json:session('aal1')});
   }
   if(name==='user'&&userFails)return route.fulfill({status:503,json:{}});
   if(name==='user'&&revoked)return route.fulfill({status:401,json:{}});
   if(name==='user')return route.fulfill({json:{id:'fixture',factors:[{id,factor_type:'totp',status:'verified'}]}});
   if(name==='challenge')return route.fulfill({json:{id:challenge}});
   if(name==='verify'){
    if(req.postDataJSON().code!=='000123')return route.fulfill({status:422,json:{error_code:'mfa_verification_failed'}});
    return route.fulfill({json:{...session('aal2'),expires_in:width===320?30:3600}});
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
  const preference='colispret:team:login-email:1';
  const remember=()=>page.getByRole('checkbox',{name:'Mémoriser mon adresse sur cet appareil'});
  const optedIn=width===1440;
  async function login(){
   assert.equal(await remember().isChecked(),false);
   if(optedIn)await remember().check();
   await page.getByLabel('Courriel').fill('fixture@example.invalid');
   await page.getByLabel('Mot de passe').fill('mot de passe fictif');
   await button('Se connecter').click();
   await page.getByRole('heading',{name:'Vérifier la connexion'}).waitFor();
  }
  await page.goto(width===390?url:url+'#equipe');
  if(width===390)await page.getByRole('link',{name:'Connexion',exact:true}).click();
  await login();
  assert.equal(await button('Créer un colis').count(),0);
  assert.equal(await button('Administration').count(),0);
  assert.deepEqual(business,[]);
  assert.equal(await page.evaluate(()=>sessionStorage.length),0);
  assert.equal(await page.evaluate(k=>localStorage.getItem(k),preference),null);
  await page.reload();await login(); // unfinished MFA cannot restore a session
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
  const saved=await page.evaluate(()=>JSON.stringify([localStorage,sessionStorage,history.state,location.href]));
  for(const secret of ['mot de passe fictif','000123','fixture-refresh',...(optedIn?[]:['fixture@example.invalid']),token('aal2')])assert(!saved.includes(secret));
  assert.equal(await page.evaluate(()=>localStorage.length),Number(optedIn));
  if(optedIn){
   const record=await page.evaluate(k=>JSON.parse(localStorage.getItem(k)),preference);
   assert.deepEqual(Object.keys(record).sort(),['email','expires']);
   assert.equal(record.email,'fixture@example.invalid');
   const newTab=await context.newPage();
   let requests=0;
   await newTab.route('https://*.supabase.co/**',route=>{requests++;return route.abort();});
   await newTab.goto(url+'#equipe');
   assert.equal(await newTab.getByLabel('Courriel').inputValue(),record.email);
   assert.equal(await newTab.getByLabel('Mot de passe').inputValue(),'');
   assert.equal(requests,0,'le rappel local de l’adresse n’ouvre pas de connexion');
   await newTab.close();
  }
  userFails=true;
  const before=business.length;
  await page.reload();
  await button('Réessayer d’ouvrir l’espace équipe').waitFor();
  assert.equal(business.length,before);
  userFails=false;
  await button('Réessayer d’ouvrir l’espace équipe').click();
  await button('Créer un colis').waitFor();
  await page.reload();
  await button('Créer un colis').waitFor();
  assert.equal(logins,2);
  if(width===320)assert(rotations>=3);
  const count=business.length;
  if(width===390){
   await page.evaluate(()=>{const key='colispret:team:1';const r=JSON.parse(sessionStorage.getItem(key));r.deadline=Date.now()-1;sessionStorage.setItem(key,JSON.stringify(r));});
  }else if(width===1440)revoked=true;
  else await button('Se déconnecter').click();
  await page.reload();
  await button('Se connecter').waitFor();
  assert.equal(await page.evaluate(()=>sessionStorage.length),0);
  revoked=false;
  if(optedIn){
   assert.equal(await page.getByLabel('Courriel').inputValue(),'fixture@example.invalid');
   await button('Oublier cette adresse').click();
   assert.equal(await page.getByLabel('Courriel').inputValue(),'');
   assert.equal(await page.evaluate(k=>localStorage.getItem(k),preference),null);
  }
  await login();
  await button('Annuler la connexion').click();
  await button('Se connecter').waitFor();
  assert.equal(business.length,count);
  assert.deepEqual(errors,[]);
  await context.close();
 }
 console.log('Connexion MFA : challenge avant données, code incorrect, code à zéro initial, annulation, nouvelle connexion et adresse facultative sans session durable ; 320/390/1440.');
}finally{await browser.close();}
