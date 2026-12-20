import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
import {connectedParcelQR} from '../src/parcel-qr.js';
import {qrDataUrl} from '../src/qr.js';

const pageUrl=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(pageUrl).hostname));
const id='44444444-4444-4444-8444-444444444444',foreign='55555555-5555-4555-8555-555555555555';
const site='22222222-2222-4222-8222-222222222222',uid='11111111-1111-4111-8111-111111111111';
const when=new Date().toISOString();
const fragment=parcelId=>new URL(connectedParcelQR(parcelId)).hash;
const newLabel=Buffer.from((await qrDataUrl(connectedParcelQR(id))).split(',')[1],'base64');
const token='fixture.'+Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url')+'.fixture';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
try{
 for(const route of ['guest','login-agency','expired-agency','agency','carrier','depot']){
  const expired=route==='expired-agency',signinFromLink=route==='login-agency'||expired,role=signinFromLink?'agency':route;
  const c=await browser.newContext({...devices['Pixel 7'],viewport:{width:390,height:770}});
  const p=await c.newPage();p.setDefaultTimeout(7500);
  if(expired)await p.clock.install();
  const marker='TG-00AB-CD34-EF56-AB78-CD90',issuedTitle='QR-FICTIF-01';
  const base={id,source_site_id:site,tracking_number:marker,created_at:when,
   data:{ref:issuedTitle,sender:{city:'Lyon'},recipient:{city:'Rabat'}},events:[]};
  const shown=role==='agency'?{...base,status:'labelled',data:{...base.data,sender:{name:'Déposant fictif',city:'Lyon'}}}:
   role==='depot'?{...base,status:'transit',data:{...base.data,recipient:{name:'Contact fictif',city:'Rabat'}}}:
   {...base,status:'stored'};
  const calls=[],writes=[],errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  await p.route('https://*.supabase.co/**',route=>{
   const name=new URL(route.request().url()).pathname.split('/').pop();
   let data;
   calls.push(name);
   if(name==='logout')return route.fulfill({status:204});
   if(name==='cp_get_parcel'){
    const a=route.request().postDataJSON();
    if(a.p_id!==id)return route.fulfill({status:403,json:{code:'42501',message:'Colis inaccessible'}});
    return route.fulfill({json:shown});
   }
   if(name==='cp_my_office_reserves')return route.fulfill({json:{configured:false,reserves:[]}});
  if(name==='cp_advance_parcel'){writes.push(name);return route.fulfill({json:shown});}
   const dataByName={token:{access_token:token,refresh_token:'fixture',expires_in:3600,user:{id:uid}},
    user:{id:uid,factors:[]},cp_my_actor:{user_id:uid,role,site_id:site,operator_id:'TG-9901'},
    cp_my_admin:role==='agency'?{role:'dev_admin'}:null,cp_activate_my_admin:false,cp_activate_my_admin_invite:false,
    cp_city_colors:{},cp_page_parcels:{parcels:[],next_cursor:null},cp_admin_held_parcels:{parcels:[],next_cursor:null}};
   data=dataByName[name];
   assert.notEqual(data,undefined,'Unmocked API: '+name);
   return route.fulfill({json:data});
  });
  const button=(name,root=p)=>root.getByRole('button',{name,exact:true});
  async function signIn(){
   await p.getByLabel('Courriel').fill('team@example.invalid');
   await p.getByLabel('Mot de passe').fill('mot de passe fictif');
   await button('Se connecter').click();
   await p.getByRole('region',{name:'Suivi partagé'}).waitFor();
   await p.waitForFunction(()=>document.querySelector('.cp-work-bar')&&!document.body.textContent.includes('Communication avec le serveur…'));
  }
  if(role==='guest'){
   await p.goto(pageUrl+fragment(id));
   await p.getByRole('link',{name:'Connexion',exact:true}).waitFor();
   assert.equal(new URL(p.url()).hash,'');
   assert.equal(calls.length,0);
   assert.equal(await p.getByText(marker,{exact:true}).count(),0);
   assert.equal(await p.getByText(issuedTitle,{exact:true}).count(),0);
   assert.equal(await p.locator('#suivi,.tg-track-trigger').count(),0);
   assert.equal(calls.length,0);
  }else{
   await p.goto(pageUrl+(signinFromLink&&!expired?fragment(id):'#equipe'));
   if(expired){
    await signIn();
    await p.clock.fastForward(16*60*1000);
    await button('Se connecter').waitFor();
    assert.equal(calls.filter(x=>x==='logout').length,1);
    assert.equal(calls.filter(x=>x==='cp_get_parcel').length,0);
    calls.length=0;
    await p.evaluate(hash=>{location.hash=hash;},fragment(id));
   }
   if(signinFromLink){
    await p.getByRole('link',{name:'Connexion',exact:true}).waitFor();
    assert.equal(new URL(p.url()).hash,'');
    assert.equal(calls.length,0);
    await p.getByRole('link',{name:'Connexion',exact:true}).click();
    assert.equal(calls.filter(x=>x==='cp_get_parcel').length,0);
   }
   await signIn();
   if(!signinFromLink){
    await p.evaluate(hash=>{location.hash=hash;},fragment(foreign));
    await p.getByText('Ce QR ne correspond à aucun colis auquel vous avez accès.',{exact:true}).waitFor();
    assert.equal(await p.locator('.cp-parcel-detail').count(),0);
    await p.evaluate(hash=>{location.hash=hash;},fragment(id));
   }
   const detail=p.locator('.cp-parcel-detail');
   await detail.waitFor();
   if(signinFromLink)assert.equal(calls.filter(x=>x==='cp_get_parcel').length,1);
   assert.equal(new URL(p.url()).hash,'#equipe');
   const scanLabels={agency:'Scanner pour le stockage',carrier:'Scanner pour l’enlèvement',depot:'Scanner pour la réception au dépôt'};
   await button(scanLabels[role],detail).waitFor();
   assert.equal(await p.getByText('QR reconnu. Vérifiez le colis avant de continuer.').count(),0);
   assert.equal(writes.length,0);
   await button(scanLabels[role],detail).click();
   await p.getByLabel('Photo du QR du colis').setInputFiles({name:'nouveau-qr.png',mimeType:'image/png',buffer:newLabel});
   await p.getByText('QR reconnu. Vérifiez le colis avant de continuer.').waitFor();
   assert.equal(writes.length,0);
   if(role==='carrier')assert.ok(!calls.includes('cp_page_parcels'));
  }
  assert.deepEqual(errors,[]);
  await c.close();
 }
 console.log('QR : page publique sans requête, ouverture par rôle et visibilité serveur, scan séparé et anciennes étiquettes compatibles.');
}finally{await browser.close();}
