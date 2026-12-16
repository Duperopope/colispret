// Local Vite shell, fake session and intercepted backend. No live users or invitations.
import {chromium} from 'playwright';
import {createServer} from 'vite';
import assert from 'node:assert/strict';

const path='/colispret/__transport-test';
const html=`<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<div class="cp-connected" id="root"></div><script type="module">
import {createElement} from 'react';
import {createRoot} from 'react-dom/client';
import '/src/style.css';
import '/src/connected.css';
import {signIn} from '/src/cloud.js';
import {TransportProfiles} from '/src/TransportProfiles.jsx';
await signIn('fixture@example.invalid','not-a-password');
createRoot(document.querySelector('#root')).render(createElement(TransportProfiles,{canEdit:location.hash!=='#agency',onClose:()=>{},onManageAccounts:site=>window.selectedSite=site}));
</script></html>`;
const server=await createServer({cacheDir:'node_modules/.vite-transport-tests',server:{host:'127.0.0.1',port:0},plugins:[{
 name:'transport-test-shell',configureServer(server){
  server.middlewares.use(path,async(req,res)=>{
   res.setHeader('content-type','text/html');
   res.end(await server.transformIndexHtml(path,html));
  });
 }
}]});
const sites=[{id:'one',kind:'agency',name:'Bureau nord',active:true},{id:'two',kind:'both',name:'Bureau sud',active:true},{id:'three',kind:'depot',name:'Arrivée',active:true}];
const directory={profiles:[],carriers:[{user_id:'driver',operator_id:'TR-0001'}]};
const errors=[],writes=[];
let browser;
try{
 await server.listen();
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 const page=await browser.newPage({viewport:{width:320,height:680},isMobile:true,hasTouch:true});
 page.setDefaultTimeout(5000);
 page.on('pageerror',e=>errors.push(e.message));
 const url='http://127.0.0.1:'+server.httpServer.address().port+path;
 await page.route('https://*.supabase.co/**',async route=>{
  const req=route.request(),name=new URL(req.url()).pathname.split('/').pop(),a=req.postDataJSON();
  const reply=json=>route.fulfill({json});
  switch(name){
   case 'token':return reply({access_token:'test',refresh_token:'test',expires_in:3600,user:{id:'fixture'}});
   case 'user':return reply({id:'fixture',factors:[]});
   case 'cp_admin_team':return reply({sites});
   case 'cp_dispatch_options':return reply(directory);
   case 'cp_transport_directory':return reply(a.p_site_id==='two'?directory:{profiles:[],carriers:[]});
   case 'cp_save_transport_profile':
    writes.push(a);
    directory.profiles[0]={id:'p',first_name:a.p_first_name,last_name:a.p_last_name,company:a.p_company,phone:a.p_phone,vehicles:directory.profiles[0]?.vehicles||[]};
    return reply({id:'p'});
   case 'cp_save_transport_vehicle':
    if(a.p_identifier==='DOUBLON')return route.fulfill({status:400,json:{code:'23505',message:'vehicle_duplicate'}});
    writes.push(a);
    directory.profiles[0].vehicles[0]={id:'v',identifier:a.p_identifier,label:a.p_label};
    return reply({id:'v'});
   case 'cp_link_transport_account':
    writes.push(a);
    directory.profiles[0].carrier_user_id=a.p_carrier_user_id;
    return reply({id:'p'});
   default:errors.push(name);return route.abort();
  }
 });
 const click=name=>page.getByRole('button',{name,exact:true}).click();
 const input=name=>name==='Bureau de départ'||name==='Compte du conducteur'?page.getByRole('combobox',{name,exact:true}):page.getByLabel(name,{exact:true});
 const fits=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'Débordement sur mobile');
 await page.goto(url);
 await input('Bureau de départ').selectOption('two');
 assert.equal(await input('Bureau de départ').locator('option').count(),2);
 await click('Créer une fiche transporteur');
 await fits();
 await input('Prénom').fill('Éloïse');
 await input('Nom').fill('Martin');
 await input('Téléphone (facultatif)').fill('0100000000');
 await click('Enregistrer');
 await page.getByText('Éloïse Martin',{exact:true}).waitFor();
 assert.deepEqual(writes,[{p_id:null,p_site_id:'two',p_first_name:'Éloïse',p_last_name:'Martin',p_company:'',p_phone:'0100000000'}]);
 await fits();
 await click('Ajouter un véhicule');
 await input('Identifiant du véhicule').fill('DOUBLON');
 await click('Enregistrer');
 await page.getByRole('alert').waitFor();
 assert.match(await page.getByRole('alert').innerText(),/déjà dans ce bureau/);
 await input('Identifiant du véhicule').fill('TATA-42');
 await input('Description (facultatif)').fill('Fourgon blanc');
 await click('Enregistrer');
 await click('Modifier le véhicule TATA-42');
 await input('Identifiant du véhicule').fill('TATA-43');
 await click('Enregistrer');
 await click('Modifier les coordonnées');
 await input('Entreprise (facultatif)').fill('Transport exemple');
 await click('Enregistrer');
 await click('Gérer les comptes conducteurs');
 assert.equal(await page.evaluate(()=>window.selectedSite),'two');
 assert.deepEqual(writes[2],{p_profile_id:'p',p_id:'v',p_identifier:'TATA-43',p_label:'Fourgon blanc'});
 assert.equal(writes[3].p_id,'p');
 await click('Lier un compte existant');
 await input('Compte du conducteur').selectOption('driver');
 await fits();
 await click('Confirmer le lien');
 await click('Gérer le lien');
 await input('Compte du conducteur').selectOption('');
 await click('Dissocier le compte');
 await click('Tous les transporteurs');
 assert.deepEqual(writes.slice(4),[{p_profile_id:'p',p_carrier_user_id:'driver'},{p_profile_id:'p',p_carrier_user_id:null}]);
 for(const q of ['eloise','TATA-43']){
  await input('Rechercher un transporteur').fill(q);
  await page.getByText('Éloïse Martin',{exact:true}).waitFor();
 }
 await page.setViewportSize({width:1280,height:800});
 await fits();
 await page.goto(url+'?test#agency');
 await page.getByText('Éloïse Martin',{exact:true}).click();
 await page.getByText('TATA-43',{exact:true}).waitFor();
 assert.deepEqual(await page.getByRole('button').allTextContents(),['Tous les transporteurs','Fermer']);
 assert.deepEqual(errors,[]);
 console.log('Transporteurs : création indépendante, véhicules, compte explicite, droits et mise en page vérifiés.');
}finally{
 await browser?.close();
 await server.close();
}
