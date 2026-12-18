import assert from 'node:assert/strict';
import {chromium,devices} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import QRCode from 'qrcode';
import {darija} from '../src/team-darija.js';

// Acts only on the local preview. Every API call is intercepted; no real records.
const base=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert.equal(new URL(base).hostname,'127.0.0.1');
const output=resolve(process.env.GUIDE_OUTPUT||'public/guides/v1');
const scratch=resolve(process.env.GUIDE_FRAMES||'/tmp/colis-guide-frames');
await mkdir(output,{recursive:true});await mkdir(scratch,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
const id='11111111-1111-4111-8111-111111111111', origin='22222222-2222-4222-8222-222222222222',dest='33333333-3333-4333-8333-333333333333';
const packageId='44444444-4444-4444-8444-444444444444',driver='55555555-5555-4555-8555-555555555555',profile='66666666-6666-4666-8666-666666666666';
const operator='77777777-7777-4777-8777-777777777777';
const office='88888888-8888-4888-8888-888888888888';
const qr=await QRCode.toBuffer('CP1:'+packageId,{width:500});
const token='demo.'+Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url')+'.demo';
const fixture={
 origin:{id:origin,kind:'both',name:'Lyon · Bureau fictif',active:true,address:'1 rue Fictive',postal_code:'69000',city:'Lyon',country:'France',phone:'',email:'bureau@example.invalid'},
 destination:{id:dest,kind:'both',name:'Rabat · Bureau fictif',active:true,address:'2 rue Fictive',postal_code:'10000',city:'Rabat',country:'Maroc',phone:'',email:''},
 driver:{user_id:driver,role:'carrier',operator_id:'TR-9902',site_id:origin,active:true,email:'conducteur@example.invalid',first_name:'Nabil',last_name:'Exemple'},
 operator:{user_id:operator,role:'agency',operator_id:'TG-9903',site_id:origin,active:true,email:'equipe@example.invalid',first_name:'Nora',last_name:'Exemple'}
};
const captions={
 parcels:[
  ['Touchez « Créer un colis ».','ضغط على « سجّل كولي جديد ».'],
  ['Choisissez le trajet, le bureau d’arrivée et le transporteur.','اختار الاتجاه، مكتب الوصول والنقّال.'],
  ['Renseignez les deux clients, puis enregistrez.','عمّر معلومات المرسِل والمستلم، ومن بعد سجّل.'],
  ['Vérifiez le colis. Le bon et l’étiquette QR sont sur sa fiche.','تأكّد من الكولي. الوصل وإيتيكيت QR كاينين فالفيشة.']
 ],
 scan:[
  ['Ouvrez Scanner. Utilisez la caméra ou une photo du QR.','حلّ سكان QR. استعمل الكاميرا ولا تصويرة ديال QR.'],
  ['L’image est lue sur l’appareil. Vérifiez le colis et l’étape proposée.','التصويرة كتتقرا فالجهاز. تأكّد من الكولي والمرحلة اللي بانت.']
 ],
 contacts:[
  ['Recherchez un client dans le carnet.','قلّب على الزبون فدفتر الزبناء.'],
  ['Si nécessaire, créez une fiche : elle pourra resservir pour un envoi.','إلا احتجتي، صايب فيشة باش تعاود تستعملها فإرسالية.'],
  ['La fiche est prête. Elle peut servir au départ ou à l’arrivée.','الفيشة واجدة. تقدر تستعملها للمرسِل ولا للمستلم.']
 ],
 transport:[
  ['Ouvrez une fiche transporteur.','حلّ فيشة ديال النقّال.'],
  ['Ajoutez un véhicule par immatriculation ou numéro de parc.','زيد الطوموبيل بالنمرة ديالها ولا بالرقم ديالها فالبارك.'],
  ['Le compte du conducteur, lié séparément, sert au scan.','حساب السائق كيتربط بوحدو وكيستعمل للسكان.']
 ],
 admin:[
  ['Ouvrez Comptes, puis Équipe.','حلّ الحسابات ومن بعد الفريق.'],
  ['Préparez l’invitation avec l’adresse, le rôle et le bureau.','وجّد الدعوة بالإيميل والدور والمكتب.'],
  ['Vérifiez les détails, puis créez l’invitation.','تأكّد من المعلومات، ومن بعد صايب الدعوة.']
 ],
 offices:[
  ['Dans Réglages, ouvrez Bureaux.','فالإعدادات، حلّ المكاتب.'],
  ['Choisissez le bureau et vérifiez ses coordonnées.','اختار المكتب وتأكّد من معلومات الاتصال ديالو.'],
  ['Enregistrez les coordonnées professionnelles.','سجّل معلومات الاتصال ديال الخدمة.']
 ],
 cities:[
  ['Ouvrez Villes et couleurs.','حلّ المدن والألوان.'],
  ['Recherchez la destination et choisissez la couleur de sa bande.','قلّب على المدينة واختار لون الشريط ديالها.'],
  ['Enregistrez pour appliquer la couleur aux étiquettes.','سجّل باش اللون يبان فالإتيكيتات.']
 ],
 'admin-sites':[
  ['Dans Comptes, ouvrez Bureaux.','فالحسابات، حلّ المكاتب.'],
  ['Ajoutez un bureau et choisissez sa fonction.','زيد مكتب واختار الدور ديالو.'],
  ['Retirez un bureau inutilisé sans effacer l’historique.','حيّد مكتب ما بقا كيستعمل بلا ما تمسح التاريخ.']
 ],
 'admin-access':[
  ['Sur un compte actif, ouvrez Droits administrateur.','فحساب خدام، حلّ صلاحيات التسيير.'],
  ['Vérifiez le compte exact avant de confirmer l’invitation.','تأكّد من الحساب الصحيح قبل ما تأكّد الدعوة.'],
  ['Aucun code à envoyer. Le compte confirmé activera les droits à la connexion.','ما خاصك تصيفط حتى كود. الحساب المؤكّد كيفعّل الصلاحيات ملي كيدخل.']
 ],
 'my-access':[
  ['Votre compte affiche votre matricule.','الحساب ديالك كيبين الرقم المهني.'],
  ['Si le responsable a ajouté un accès, reconnectez-vous avec la même adresse.','إلا المسؤول زاد ليك الولوج، دخل من جديد بنفس الإيميل.']
 ],
 'proof-demo':[
  ['Dans Réglages, ouvrez Essai de remise. Ce n’est pas un vrai colis.','فالإعدادات، حلّ تجربة التسليم. هادا ماشي كولي حقيقي.'],
  ['Générez une carte et une signature fictives. N’importez pas de vraie pièce.','صايب بطاقة وتوقيع ديال التجربة. ما تحمّل حتى وثيقة حقيقية.']
 ]
};
async function run(lang){
 const tx=s=>lang==='ary'?darija[s]||s:s;
 const c=await browser.newContext({...devices['Pixel 7'],viewport:{width:420,height:728},deviceScaleFactor:1,locale:'fr-FR',reducedMotion:'reduce'});
 const p=await c.newPage();p.setDefaultTimeout(7500);
 const frames={};
 let mode='admin',sites=[{...fixture.origin},{...fixture.destination}],palette={},vehicles=[],carriers=[],accounts=[],contacts=[
  {id:'client-fixture',address:{name:'Mina Exemple',firstName:'Mina',lastName:'Exemple',address:'1 rue Fictive',city:'Lyon',country:'France'}}
 ];
 const fleet={id:profile,first_name:'Nabil',last_name:'Exemple',company:'Transport fictif',phone:'',carrier_user_id:null};
 let row={id:packageId,status:'draft',created_at:'2026-01-01T10:00:00Z',tracking_number:'TG-1234-ABCD-E012-4567-FACE',
  data:{ref:'COLIS-EXEMPLE',sender:{name:'Mina Exemple',city:'Lyon',country:'France'},recipient:{name:'Nora Exemple',city:'Rabat',country:'Maroc'}},events:[]};
 await p.route('**/*',async route=>{
  const u=new URL(route.request().url());
  if(u.origin===new URL(base).origin)return route.continue();
  if(!u.hostname.endsWith('.supabase.co'))return route.abort();
  const method=u.pathname.split('/').pop(),a=route.request().postDataJSON()||{};
  let j;
  switch(method){
   case 'token':j={access_token:token,refresh_token:'demo',user:{id},expires_in:3600};break;
   case 'user':j={id,factors:[]};break;
   case 'logout':return route.fulfill({status:204});
   case 'cp_my_actor':j={user_id:id,site_id:mode==='depot'?dest:origin,operator_id:mode==='depot'?'DP-9901':'TG-9901',role:mode==='depot'?'depot':'agency'};break;
   case 'cp_my_admin':j=mode==='admin'?{role:'dev_admin'}:null;break;
   case 'cp_activate_my_admin':case 'cp_activate_my_admin_invite':j=false;break;
   case 'cp_city_colors':j=palette;break;
   case 'cp_page_parcels':j={parcels:[row],next_cursor:null};break;
   case 'cp_get_parcel':assert.equal(a.p_id,packageId);j=row;break;
   case 'cp_dispatch_options':j={depots:[fixture.destination],carriers:[fixture.driver],profiles:[{...fleet,vehicles}]};break;
   case 'cp_create_profile_parcel':
    assert.equal(a.p_depot_site_id,dest);assert.equal(a.p_data.sender.country,'France');assert.equal(a.p_data.recipient.country,'Maroc');
    j=row={...row,data:a.p_data};break;
   case 'cp_search_contacts':j={contacts:contacts.filter(q=>q.address.name.toLowerCase().includes(String(a.p_query||'').toLowerCase())),next:null};break;
   case 'cp_save_contact':j={id:'client-nouveau',address:a.p_address};contacts.push(j);break;
   case 'cp_transport_directory':j={carriers:[fixture.driver],profiles:[{...fleet,vehicles}]};break;
   case 'cp_save_transport_vehicle':assert.equal(a.p_profile_id,profile);j={id:'vehicule-fictif',identifier:a.p_identifier,label:a.p_label};vehicles.push(j);break;
   case 'cp_admin_health':j={status:'ok',schema_version:'fixture'};break;
   case 'cp_admin_team':j={sites,operators:[fixture.operator,fixture.driver],admins:[],invites:accounts,admin_invites:[]};break;
   case 'cp_admin_invite_named':assert.equal(a.p_site_id,origin);j={id:'staff-fixture',token:'fictif',expires_at:'2100-01-01'};accounts.push({...a,id:j.id,email:a.p_email,role:a.p_role,operator_id:a.p_operator_id,site_id:origin,expires_at:j.expires_at});break;
   case 'cp_admin_invite_owner_account':assert.equal(a.p_user_id,operator);j={id:'admin-fixture',email:fixture.operator.email,expires_at:'2100-01-01'};break;
   case 'cp_admin_add_site':j={id:office,kind:a.p_kind,name:a.p_name,active:true};sites.push(j);break;
   case 'cp_admin_set_site_active':assert.equal(a.p_site_id,office);sites=sites.map(s=>s.id===office?{...s,active:a.p_active}:s);j=true;break;
   case 'cp_office_profiles':j=sites.slice(0,2);break;
   case 'cp_set_office_profile':assert.equal(a.p_site_id,dest);j={...fixture.destination,city:a.p_city};sites[1]=j;break;
   case 'cp_set_city_color':assert.equal(a.p_city,'rabat');j=palette={...palette,[a.p_city]:a.p_color};break;
   default:throw Error('RPC non simulée : '+method);
  }
  return route.fulfill({json:j});
 });
 const button=label=>p.getByRole('button',{name:tx(label),exact:true});
 const nav=label=>p.getByRole('navigation',{name:tx('Espace équipe')}).getByRole('button',{name:tx(label),exact:true});
 const field=label=>p.getByLabel(tx(label),{exact:true});
 const at=s=>p.locator(s);
 const match=(selector,label)=>p.locator(selector).filter({hasText:label});
 async function shot(key,target,index){
  if(target)for(let attempt=0;;attempt++){
   try{
    await target.waitFor();
    await target.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest'}));
    break;
   }catch(e){if(attempt>=3)throw e;}
  }
  await p.evaluate(()=>document.fonts.ready);
  await p.locator('[data-guide-highlight]').evaluateAll(els=>els.forEach(e=>e.removeAttribute('data-guide-highlight')));
  if(target)await target.evaluate(el=>el.setAttribute('data-guide-highlight',''));
  await p.evaluate(({caption,rtl})=>{
   document.querySelectorAll('[data-guide-overlay]').forEach(x=>x.remove());
   const style=document.createElement('style');style.dataset.guideOverlay='';
   style.textContent='[data-guide-highlight]{outline:3px solid #e6a759!important;outline-offset:3px!important}';
   document.head.append(style);
   const v=document.createElement('div');v.dataset.guideOverlay='';
   v.dir=rtl?'rtl':'ltr';
   v.style.cssText='position:fixed;z-index:2000;bottom:67px;left:8px;right:8px;background:#102e2df5;color:#fff4db;border:1px solid #d5ad6e;border-radius:12px;padding:12px 14px;font:650 16px/1.35 system-ui;text-align:start;pointer-events:none';
   v.textContent=caption;
   (document.querySelector('dialog[open]:last-of-type')||document.body).append(v);
   const target=document.querySelector('[data-guide-highlight]')?.getBoundingClientRect();
   const note=v.getBoundingClientRect();
   if(target && target.bottom+8>note.top && target.top-8<note.bottom){
    v.style.bottom='auto';
    v.style.top='70px';
   }
  },{caption:(captions[key][index]||captions[key][0])[lang==='ary'?1:0],rtl:lang==='ary'});
  const file=resolve(scratch,key+'-'+lang+'-'+index+'.png');
  await p.screenshot({path:file,scale:'css'});
  await p.evaluate(()=>document.querySelectorAll('[data-guide-overlay]').forEach(e=>e.remove()));
  (frames[key]??=[]).push(file);
 }
 async function signin(){
  await p.goto(base+'#equipe');
  await p.locator('input[name=email]').fill('demo@example.invalid');
  await p.locator('input[name=password]').fill('mot de passe fictif');
  await p.locator('.cp-auth-form button.primary').click();
  await at('.cp-work-links').waitFor();
  if(lang==='ary'&&await p.locator('#contenu').getAttribute('dir')!=='rtl')await p.getByRole('button',{name:'الدارجة المغربية',exact:true}).click();
  assert.equal(await p.locator('#contenu').getAttribute('dir'),lang==='ary'?'rtl':'ltr');
  assert.equal(await p.locator('.cp-mobile-dock .cp-work-links').count(),1);
 }
 try{
 await signin();
 await shot('parcels',button('Créer un colis'),0);await button('Créer un colis').click();
 await at('select[name=depot]').selectOption(dest);await at('select[name=profile]').selectOption(profile);
 await shot('parcels',at('select[name=depot]'),1);
 for(const [name,value] of Object.entries({'sender.firstName':'Mina','sender.lastName':'Exemple','sender.address':'1 rue Fictive','sender.city':'Lyon','recipient.firstName':'Nora','recipient.lastName':'Exemple','recipient.address':'2 rue Fictive','recipient.city':'Rabat',ref:'COLIS-EXEMPLE'}))await at('[name="'+name+'"]').fill(value);
 await shot('parcels',button('Enregistrer le colis'),2);await button('Enregistrer le colis').click();
 await shot('parcels',button('Étiquette QR'),3);
 await nav('Scanner un colis partagé').click();
 await shot('scan',button('Importer une photo'),0);
 await field('Photo du QR du colis').setInputFiles({name:'qr-fictif.png',mimeType:'image/png',buffer:qr});
 await shot('scan',p.getByRole('heading',{name:'COLIS-EXEMPLE',exact:true}),1);
 await nav('Carnet clients').click();
 await field('Rechercher un client').fill('Mina');
 await Promise.all([p.waitForResponse(r=>r.url().endsWith('/cp_search_contacts')&&r.request().postDataJSON().p_query==='Mina'),button('Rechercher').click()]);
 await shot('contacts',p.getByText('Mina Exemple',{exact:true}),0);
 await button('Nouvelle fiche').click();await field('Nom').fill('Fictif');await field('Prénom').fill('Client');
 await field('Numéro et rue').fill('3 rue Fictive');await field('Ville').fill('Lyon');
 await shot('contacts',button('Enregistrer la fiche'),1);await button('Enregistrer la fiche').click();
 await shot('contacts',p.getByText('Client Fictif',{exact:true}),2);
 await nav('Transport').click();
 const fleetCard=match('.cp-fleet-item','Nabil Exemple');
 await shot('transport',fleetCard,0);await fleetCard.click();
 await button('Ajouter un véhicule').click();await field('Identifiant du véhicule').fill('PARC-07');
 await shot('transport',field('Identifiant du véhicule'),1);await button('Enregistrer').click();
 await shot('transport',button('Lier un compte existant'),2);
 await nav('Comptes et accès').click();
 await shot('admin',button('Équipe'),0);await button('Équipe').click();await button('Ajouter un compte').click();
 const form=at('#cp-invite-form');
 await form.getByLabel(tx('Nom'),{exact:true}).fill('Exemple');await form.getByLabel(tx('Prénom'),{exact:true}).fill('Nora');
 await form.getByLabel(tx('Adresse e-mail'),{exact:true}).fill('invitation@example.invalid');
 await shot('admin',form.getByLabel(tx('Adresse e-mail'),{exact:true}),1);
 await form.locator('select').selectOption(origin);
 await shot('admin',button('Créer l’invitation'),2);await button('Créer l’invitation').click();
 await p.getByText(/invitation@example.invalid/).first().waitFor();
 const account=match('.cp-person-card','Nora Exemple');
 const promote=account.getByRole('button',{name:tx('Préparer l’invitation administrateur')});
 await shot('admin-access',promote,0);await promote.click();
 await shot('admin-access',button('Confirmer l’invitation administrateur'),1);await button('Confirmer l’invitation administrateur').click();
 await shot('admin-access',p.getByText(tx('Accès administrateur préparé pour'),{exact:false}).first(),2);
 const adminNav=p.getByRole('group',{name:tx('Sections d’administration')});
 await shot('admin-sites',adminNav.getByRole('button',{name:tx('Bureaux'),exact:true}),0);await adminNav.getByRole('button',{name:tx('Bureaux'),exact:true}).click();
 await field('Nom du bureau').fill('Casablanca · Bureau fictif');
 await shot('admin-sites',button('Ajouter le bureau'),1);await button('Ajouter le bureau').click();
 const remove=match('.cp-account-record','Casablanca').getByRole('button',{name:tx('Retirer le bureau')});
 await remove.click();
 await shot('admin-sites',button('Confirmer le retrait du bureau'),2);await button('Confirmer le retrait du bureau').click();
 await p.getByText(tx('Bureau retiré. L’historique est conservé.'),{exact:true}).waitFor();
 await nav('Réglages').click();
 await shot('offices',at('.cp-office-profiles h2'),0);
 await at('.cp-office-profiles select').selectOption(dest);await button('Modifier les coordonnées').click();
 await shot('offices',field('Ville'),1);
 await field('Ville').fill('Rabat');
 await shot('offices',button('Enregistrer les coordonnées'),2);await button('Enregistrer les coordonnées').click();
 await p.getByText(tx('Coordonnées du bureau enregistrées.'),{exact:true}).waitFor();
 await shot('cities',button('Villes et couleurs'),0);await button('Villes et couleurs').click();
 await field('Chercher ou ajouter une ville').fill('Rabat');
 await button('Choisir une couleur').click();
 const swatch=at('[data-city-color="#286c59"]');
 await shot('cities',swatch,1);await swatch.click();await button('Enregistrer la couleur').click();
 await p.getByText(tx('Couleur enregistrée pour')+' Rabat.',{exact:true}).waitFor();await shot('cities',at('.cp-city-swatch'),2);
 await button('Se déconnecter').click();mode='operator';await signin();
 await button('Mon compte d’équipe').click();
 await shot('my-access',p.getByRole('heading',{name:tx('Mon compte d’équipe'),exact:true}).last(),0);
 await shot('my-access',at('.cp-setup details summary').first(),1);
 await button('Se déconnecter').click();mode='depot';await signin();
 await nav('Réglages').click();await button('Essai de remise').click();
 await shot('proof-demo',button('Générer la carte et la signature factices'),0);
 await button('Générer la carte et la signature factices').click();
 await shot('proof-demo',at('.cp-proof-demo img').first(),1);
 for(const [key,shots] of Object.entries(frames)){
  if(process.env.GUIDE_TOPIC&&key!==process.env.GUIDE_TOPIC)continue;
  const list=resolve(scratch,key+'-'+lang+'.txt');
  await writeFile(list,shots.map(s=>"file '"+s+"'\nduration 4\n").join('')+"file '"+shots.at(-1)+"'\n");
  const clip=resolve(output,key+'-'+lang+'.mp4');
  const f=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','concat','-safe','0','-i',list,'-vf','fps=15,format=yuv420p','-t',String(shots.length*4),'-vcodec','libx264','-preset','veryfast','-crf','25','-movflags','+faststart',clip],{encoding:'utf8'});
  if(f.error||f.status!==0)throw Error(f.stderr||f.error?.message);
  console.log(lang,key,shots.length*4+'s');
 }
 }finally{await c.close();}
}
try{for(const lang of (process.env.GUIDE_LANGUAGE?[process.env.GUIDE_LANGUAGE]:['fr','ary']))await run(lang);}finally{await browser.close();}
