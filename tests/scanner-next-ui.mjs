// Exercises actual PNG QR decoding and connected scanner against fictitious, intercepted records.
import {chromium,devices} from 'playwright';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import {darija} from '../src/team-darija.js';
import {wordsFor} from '../src/public-language.js';

const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
const ids=['40a8049f-fff0-4451-bd3a-1e77dfec3f21','83cab4e2-d919-4d29-9acf-0bd60b6f501b','f3f2092b-8c11-4aa3-8ccf-68482c0c3025'];
const site='a85a79dc-250e-4e8c-9424-ccf1ce7da9ba';
const qr=async value=>({name:'qr.png',mimeType:'image/png',buffer:Buffer.from((await QRCode.toDataURL(value,{width:400,margin:4})).split(',')[1],'base64')});
const pictures=await Promise.all([...ids.map(id=>'CP1:'+id),'https://example.invalid/'].map(qr));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
try{
 for(const [device,ary] of [[{viewport:{width:1366,height:850},locale:'fr-FR'},false],[{...devices['Pixel 7'],locale:'ar-MA',timezoneId:'Africa/Casablanca'},true]]){
  const c=await browser.newContext(device);
  const p=await c.newPage();
  p.setDefaultTimeout(7500);
  const authLabels=wordsFor(ary?'ary':'fr');
  const tx=s=>ary?darija[s]||s:s;
  const btn=s=>p.getByRole('button',{name:tx(s),exact:true});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  const rows=ids.map((id,i)=>({
   id,status:i===2?'transit':'stored',created_at:'2026-01-01T10:00:00.000Z',source_site_id:site,agency_site_id:site,
   tracking_number:'TG-00A'+i+'-CD34-EF56-AB78-CD90',data:{ref:'CP-SCAN-'+i,sender:{city:'Lyon'},recipient:{city:'Rabat'}},events:[]
  }));
  const calls=[];
  let waitForRelease,hold=null;
  await p.route('https://*.supabase.co/**',async route=>{
   const req=route.request(),name=new URL(req.url()).pathname.split('/').pop(),args=req.postDataJSON();
   const row=rows.find(x=>x.id===args?.p_id);
   calls.push(name);
   if(name==='cp_get_parcel'&&hold){waitForRelease();await hold;}
   const responses={
    token:{access_token:'scanner-carrier',refresh_token:'scanner-refresh',expires_in:3600,user:{id:'scanner-fictif'}},
    user:{id:'scanner-fictif',factors:[]},cp_my_admin:null,cp_activate_my_admin:false,cp_activate_my_admin_invite:false,
    cp_my_actor:{user_id:'scanner-fictif',role:'carrier',site_id:site,operator_id:'TR-SCAN'},
    cp_city_colors:{},cp_my_parcel_permissions:{correct_contacts:false},cp_page_parcels:{parcels:rows,next_cursor:null},cp_get_parcel:row||null,
   };
   if(name==='cp_my_office_reserves')return route.fulfill({json:{configured:false,reserves:[]}});
  if(name==='cp_advance_parcel'){
    assert.equal(args.p_id,ids[0]);assert.equal(args.p_scanned_id,ids[0]);assert.equal(args.p_expected_status,'stored');
    row.status='collected';return route.fulfill({json:row});
   }
   assert(Object.hasOwn(responses,name),'Unexpected request: '+name);
   return route.fulfill({json:responses[name]});
  });
  const image=p.getByLabel(tx('Photo du QR du colis'),{exact:true});
  const next=btn('Scanner un autre colis');
  const dialog=p.getByRole('dialog',{name:tx('Scanner un autre colis'),exact:true});
  const mutations=()=>calls.filter(x=>x==='cp_advance_parcel').length;
  const lookups=()=>calls.filter(x=>x==='cp_get_parcel').length;
  await p.goto(url+'#equipe');
  await p.getByLabel(authLabels.email,{exact:true}).fill('conducteur@example.invalid');
  await p.getByLabel(authLabels.password,{exact:true}).fill('compte de test');
  await p.getByRole('button',{name:authLabels.signIn,exact:true}).click();
  await btn('Scanner un colis').click();
  assert.equal(await p.locator('#cp-scan-reference').count(),0);
  await image.setInputFiles(pictures[3]);
  await p.getByText(tx('Ce QR ne correspond pas à un colis ColisPrêt.'),{exact:true}).waitFor();
  assert.equal(lookups(),0);
  await image.setInputFiles(pictures[0]);
  await next.waitFor();
  assert.equal(mutations(),0,'Lire ne change aucun statut.');
  await btn('Confirmer l’enlèvement').click();
  await btn('Confirmer le départ vers la destination').waitFor();
  assert.equal(mutations(),1);
  await next.click();await dialog.waitFor();
  const prior=lookups();
  await image.setInputFiles(pictures[0]);
  await p.getByRole('alert').getByText(tx('Ce colis vient d’être scanné. Présentez le QR d’un autre colis.'),{exact:true}).waitFor();
  assert.equal(lookups(),prior,'Le doublon local n’appelle pas le serveur.');
  const pending=new Promise(resolve=>{waitForRelease=resolve;});
  let unblock;hold=new Promise(resolve=>{unblock=resolve;});
  await image.setInputFiles(pictures[1]);await pending;
  await p.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  unblock();hold=null;
  await next.click();await dialog.waitFor();
  await image.setInputFiles(pictures[2]);
  await next.waitFor();
  assert.equal(await btn('Confirmer l’enlèvement').count(),0,'Un QR ne donne pas les droits du dépôt.');
  assert.equal(mutations(),1);
  await next.click();await dialog.waitFor();
  await image.setInputFiles(pictures[1]);
  await btn('Confirmer l’enlèvement').waitFor();
  assert.equal(mutations(),1);
  assert.equal(calls.filter(name=>name==='token').length,1,'Même session opérateur.');
  await btn('Retour au scanner').click();
  await btn('Scanner un colis').waitFor();
  for(const name of ['Colis','Bureaux','Carnet clients','Transport','Comptes et accès','Mon compte d’équipe','Actualiser'])
   assert.equal(await btn(name).count(),0,'Le conducteur ne voit pas '+name);
  assert(!calls.includes('cp_page_parcels'),'Le scanner ne charge pas la liste des colis.');
  assert(!calls.includes('cp_city_colors'),'Le scanner ne charge pas les couleurs des villes.');
  assert.equal(await next.count(),0);
  assert.deepEqual(errors,[]);
  console.log(ary?'Darija, mobile : QR successifs, doublon, fermeture, aucun changement implicite.':'Français, bureau : QR successifs, doublon, fermeture, aucun changement implicite.');
  await c.close();
 }
}finally{await browser.close();}
