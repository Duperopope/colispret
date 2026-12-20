import {PGlite} from '@electric-sql/pglite';
import {chromium,devices} from 'playwright';
import {mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
import QRCode from 'qrcode';
import {connectedParcelQR} from '../src/parcel-qr.js';

const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
const root=new URL('../supabase/migrations/',import.meta.url), sql=new PGlite(),dir=await mkdtemp(join(tmpdir(),'colispret-transfert-'));
const user=i=>'d8100000-0000-4000-8000-00000000000'+i,site=i=>'d8200000-0000-4000-8000-00000000000'+i;
const users={source:user(1),target:user(2),spare:user(3),driver:user(4),newDriver:user(5),depot:user(6),otherDriver:user(7)};
const locations={source:site(1),target:site(2),third:site(3),depot:site(4)};
const token='fixture.'+Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url')+'.fixture';
const log=[];
const direction=process.env.TRANSFER_DIRECTION||'local';
const international=direction!=='local';
const sourceCountry=direction==='MA-FR'?'Maroc':'France';
const targetCountry=direction==='FR-MA'?'Maroc':'France';
async function rpc(name,args={},actor=users.source,aal='aal2',role='authenticated'){
 assert.match(name,/^cp_[a-z0-9_]+$/);
 const values=Object.entries(args||{});
 for(const [key] of values)assert.match(key,/^p_[a-z0-9_]+$/);
 return sql.transaction(async tx=>{
  await tx.exec('set local role '+role);
  await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[actor||'',JSON.stringify({aal})]);
  return (await tx.query('select public.'+name+'('+values.map(([k],i)=>k+' => $'+(i+1)).join(',')+') as data',values.map(([,v])=>v))).rows[0].data;
 });
}
async function cameraFixture(id){
 const w=640,h=480,qr=QRCode.create(connectedParcelQR(id),{errorCorrectionLevel:'M'}).modules;
 const scale=Math.floor(320/qr.size),dx=(w-(qr.size*scale))>>1,dy=(h-(qr.size*scale))>>1;
 const luma=Buffer.alloc(w*h,235);
 for(let y=0;y<qr.size;y++)for(let x=0;x<qr.size;x++)if(qr.get(y,x))for(let j=0;j<scale;j++)
  luma.fill(16,(dy+y*scale+j)*w+dx+x*scale,(dy+y*scale+j)*w+dx+(x+1)*scale);
 const frame=Buffer.concat([Buffer.from('FRAME\n'),luma,Buffer.alloc(w*h/2,128)]);
 const path=join(dir,'qr.y4m');
 await writeFile(path,Buffer.concat([Buffer.from(`YUV4MPEG2 W${w} H${h} F15:1 Ip A1:1 C420\n`),...Array(15).fill(frame)]));
 return path;
}
let browser;
try{
 await sql.exec(`
 create role anon;
 create role authenticated;
 create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous bool default false,is_sso_user bool default false,deleted_at timestamptz,banned_until timestamptz,confirmation_sent_at timestamptz);
 create table auth.mfa_factors(user_id uuid,status text);
 create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id));
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
 grant usage on schema auth to anon,authenticated;`);
 for(const f of (await readdir(root)).filter(x=>x.endsWith('.sql')).sort())await sql.exec(await readFile(new URL(f,root),'utf8'));
 for(const [name,id] of Object.entries(locations)){
  const label={source:'Lyon Nord',target:'Lyon Sud',third:'Lyon Centre',depot:'Rabat dépôt'}[name];
  await sql.query('insert into cp_private.sites(id,name,kind) values ($1,$2,$3)',[id,label,name==='depot'?'depot':'both']);
  await sql.query('insert into cp_private.office_profiles(site_id,country) values ($1,$2)',[id,name==='source'?sourceCountry:name==='depot'||name==='target'?targetCountry:sourceCountry]);
 }
 for(const [name,id] of Object.entries(users)){
  const loc={source:'source',target:'target',spare:'third',driver:'source',newDriver:'target',depot:'depot',otherDriver:'source'}[name];
  const role=['driver','newDriver','otherDriver'].includes(name)?'carrier':name==='depot'?'depot':'agency';
  await sql.query('insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())',[id,name+'@example.invalid']);
  await sql.query('insert into cp_private.actors(user_id,operator_id,role,site_id,active) values($1,$2,$3,$4,true)',
   [id,(role==='agency'?'TG':role==='carrier'?'TR':'DP')+'-893'+id.at(-1),role,locations[loc]]);
  if(['source','target','spare'].includes(name))await sql.query("insert into cp_private.team_admins(user_id,role) values($1,'tata_admin')",[id]);
 }
 async function profile(actor,forSite,who){
  const prof=await rpc('cp_save_transport_profile',{p_first_name:'Transport',p_last_name:'Fictif',p_company:'',p_phone:'',p_id:null,p_site_id:forSite},actor);
  const vehicle=await rpc('cp_save_transport_vehicle',{p_profile_id:prof.id,p_identifier:'TEST-01',p_label:'Fourgon'},actor);
  await rpc('cp_link_transport_account',{p_profile_id:prof.id,p_carrier_user_id:who},actor);
  return {profile:prof.id,vehicle:vehicle.id};
 }
 const outbound=await profile(users.source,locations.source,users.driver),inbound=await profile(users.target,locations.target,users.newDriver);
 const ref='TRANSFERT-RECETTE-01';
 const data={ref,sender:{name:'Déposant fictif',address:'Rue de test',city:'Lyon',country:sourceCountry},recipient:{name:'Destinataire fictif',address:'Rue de test',city:'Rabat',country:targetCountry}};
 const p=await rpc('cp_create_profile_parcel',{p_data:data,p_depot_site_id:locations.depot,p_profile_id:outbound.profile,p_vehicle_id:outbound.vehicle});
 await rpc('cp_advance_parcel',{p_id:p.id,p_expected_status:'draft',p_receipt_given:true});
 await rpc('cp_record_parcel_inspection',{p_id:p.id,p_expected_revision:0,p_expected_status_revision:0,p_outcome:'accepted',p_reason:''});
 await rpc('cp_advance_parcel',{p_id:p.id,p_expected_status:'received'});
 await rpc('cp_advance_parcel',{p_id:p.id,p_expected_status:'labelled',p_location:'Bac A-02',p_scanned_id:p.id});
 if(international){
  const noVehicle=await rpc('cp_create_profile_parcel',{p_data:{...data,ref:'RECETTE-SANS-VEHICULE'},p_depot_site_id:locations.depot,p_profile_id:outbound.profile});
  await rpc('cp_advance_parcel',{p_id:noVehicle.id,p_expected_status:'draft',p_receipt_given:true});
  await rpc('cp_record_parcel_inspection',{p_id:noVehicle.id,p_expected_revision:0,p_expected_status_revision:0,p_outcome:'accepted',p_reason:''});
  await rpc('cp_advance_parcel',{p_id:noVehicle.id,p_expected_status:'received'});
  await rpc('cp_advance_parcel',{p_id:noVehicle.id,p_expected_status:'labelled',p_location:'Bac X',p_scanned_id:noVehicle.id});
  const unavailable=await rpc('cp_office_transfer_options',{p_parcel_id:noVehicle.id});
  assert.equal(unavailable.blocked,'transfer_transport_required');
  assert.equal(unavailable.targets[0].available,false);
  await assert.rejects(rpc('cp_request_office_transfer',{p_parcel_id:noVehicle.id,p_target_site:locations.target,p_expected_status_revision:0,p_reason:'Répartition',p_journey_ref:'ROUTE-01'}),/CP_TRANSFER_CARRIER_UNREADY/);
 }
 const original=await rpc('cp_get_parcel',{p_id:p.id});
 const targetReserve=await rpc('cp_admin_add_reserve',{p_site_id:locations.target,p_name:'Rayon Sud 3'},users.target);
 await assert.rejects(rpc('cp_track_public',{p_tracking_number:p.tracking_number},null,'aal1','anon'),{code:'42501'});
 assert.equal(original.status,'stored');
 const capture=await cameraFixture(p.id);
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-video-capture='+capture]});
 async function signIn(name,width){
  const actor=users[name],c=await browser.newContext({...(width<500?devices['Pixel 7']:{}),viewport:{width,height:820},locale:'fr-FR',permissions:['camera']});
  const page=await c.newPage(),errors=[];
  page.setDefaultTimeout(7500);page.on('pageerror',err=>errors.push(err.message));
  await page.route('https://*.supabase.co/**',async route=>{
   const action=new URL(route.request().url()).pathname.split('/').pop();log.push([name,action]);
   if(action==='token')return route.fulfill({json:{access_token:token,refresh_token:'fixture',expires_in:3600,user:{id:actor}}});
   if(action==='user')return route.fulfill({json:{id:actor,factors:[]}});
   assert.match(action,/^cp_/,'Unexpected external request');
   try{return await route.fulfill({json:await rpc(action,route.request().postDataJSON(),actor)});}
   catch(e){return route.fulfill({status:e.code==='42501'?403:e.code==='40001'?409:400,json:{code:e.code,message:e.message}});}
  });
  const button=(name,root=page)=>root.getByRole('button',{name,exact:true});
  await page.goto(url+'#equipe');
  await page.getByLabel('Courriel').fill(name+'@example.invalid');
  await page.getByLabel('Mot de passe').fill('mot de passe fictif');
  await button('Se connecter').click();
  return {page,button,errors};
 }
 const source=await signIn('source',360), target=await signIn('target',1440), spare=await signIn('spare',390), driver=international?await signIn('driver',360):null;
 const row=source.page.locator('.cp-parcel-row').filter({hasText:ref});
 await row.waitFor();
 await row.click();
 const detail=source.page.locator('.cp-parcel-detail');
 await source.button('Transférer vers un autre bureau',detail).click();
 const desk=who=>who.page.getByRole('region',{name:'Transferts entre bureaux',exact:true});
 const requestZone=source.page.getByRole('region',{name:'Demander un transfert',exact:true});
 const targetChooser=requestZone.getByRole('combobox',{name:'Bureau qui recevra le colis',exact:true});
 await targetChooser.selectOption(locations.target);
 assert.equal(await targetChooser.locator('option[value="'+locations.depot+'"]').count(),0,'Le bureau final est réservé au parcours de transport client');
 await requestZone.getByLabel('Motif du transfert',{exact:true}).fill('Répartir la charge du guichet');
 if(international){
  assert(await source.button('Enregistrer la demande',requestZone).isDisabled(),'La référence de transport est nécessaire');
  await assert.rejects(rpc('cp_request_office_transfer',{p_parcel_id:p.id,p_target_site:locations.target,p_expected_status_revision:0,p_reason:'Répartition'}),/CP_TRANSFER_JOURNEY_REQUIRED/);
  await requestZone.getByLabel('Référence du transport',{exact:true}).fill('ROUTE-TEST/12');
 }
 await source.button('Enregistrer la demande',requestZone).click();
 const releaseLabel=international?'Scanner pour préparer la remise':'Scanner pour expédier';
 await source.button(releaseLabel,desk(source)).waitFor();
 const requested=await rpc('cp_office_transfer_queue');
 assert.equal(requested.transfers.length,1);
 const id=requested.transfers[0].id;
 assert.equal(requested.transfers[0].state,'requested');
 await Promise.all([target,spare].map(who=>who.button('Transferts entre bureaux').click()));
 await target.page.getByText('En attente d’expédition par le bureau de départ.',{exact:true}).waitFor();
 assert.equal(await target.button('Préparer la réception',desk(target)).count(),0);
 await spare.page.getByText('Aucun transfert dans cette liste.',{exact:true}).first().waitFor();
 assert.equal(await spare.page.getByText(p.tracking_number,{exact:true}).count(),0);
 assert.equal(await rpc('cp_get_parcel',{p_id:p.id},users.target),null);
 assert.equal((await rpc('cp_get_parcel',{p_id:p.id})).source_site_id,locations.source);
 await source.button(releaseLabel,desk(source)).click();
 await source.button('Activer la caméra').click();
 const confirmRelease=international?'Confirmer la préparation':'Confirmer l’expédition';
 await source.button(confirmRelease).waitFor();
 assert.equal((await rpc('cp_office_transfer_queue')).transfers[0].state,'requested','Lire le QR ne déclenche pas l’expédition');
 await source.button(confirmRelease).click();
 if(international){
  await source.page.getByText(/Remise préparée/).waitFor();
  assert.equal((await rpc('cp_office_transfer_queue')).transfers[0].state,'awaiting_pickup');
  await target.button('Actualiser les transferts').click();
  await target.page.getByText('Le conducteur doit scanner le colis avant qu’il puisse partir.',{exact:true}).waitFor();
  assert.equal(await target.button('Préparer la réception',desk(target)).count(),0);
  await assert.rejects(rpc('cp_scan_office_transfer',{p_transfer_id:id,p_action:'receive',p_scanned_parcel:p.id},users.target),/non autorisé/);
  await assert.rejects(rpc('cp_scan_office_transfer',{p_transfer_id:id,p_action:'collect',p_scanned_parcel:p.id},users.otherDriver,'aal1'),/inaccessible/);
  assert.deepEqual((await rpc('cp_office_transfer_queue',{},users.otherDriver,'aal1')).transfers,[]);
  await driver.button('Transferts entre bureaux').click();
  await driver.button('Scanner pour prendre en charge',desk(driver)).click();
  const handover=driver.page.getByRole('dialog');
  await driver.button('Activer la caméra',handover).click();
  await driver.button('Confirmer la prise en charge',handover).waitFor();
  assert.equal((await rpc('cp_office_transfer_queue')).transfers[0].state,'awaiting_pickup');
  await driver.button('Confirmer la prise en charge',handover).click();
  await driver.page.getByText(/Prise en charge confirmée/).waitFor();
  assert.equal((await rpc('cp_office_transfer_queue',{},users.driver,'aal1')).transfers[0].reason,null);
 }else{
  await source.page.getByText(/Expédition confirmée/).waitFor();
 }
 assert.equal((await rpc('cp_office_transfer_queue')).transfers[0].state,'dispatched');
 assert.equal((await rpc('cp_get_parcel',{p_id:p.id})).source_site_id,locations.source,'La garde change à la réception, pas à l’expédition');
 await source.button('Retour aux colis',desk(source)).click();
 await source.button('Tous les colis',detail).click();
 const inTransit=source.page.locator('.cp-parcel-row').filter({hasText:ref});
 await inTransit.getByText('Transfert entre bureaux en cours',{exact:true}).waitFor();
 assert.equal(await inTransit.getByText(/Réserve.*Bac A-02/).count(),0,'Le colis expédié ne figure plus dans son ancien rangement');
 await assert.rejects(rpc('cp_advance_parcel',{p_id:p.id,p_expected_status:'stored',p_scanned_id:p.id},users.driver,'aal1'),
  /Transfert|transfert|Colis inaccessible|Étape non autorisée|parcel_status_stale|CP_TRANSFER/,'Le transporteur ne peut pas enlever un colis transféré');
 await target.button('Actualiser les transferts').click();
 await target.button('Préparer la réception',desk(target)).click();
 const receiving=target.page.getByRole('dialog');
 await receiving.getByRole('combobox',{name:'Réserve au bureau destinataire',exact:true}).selectOption(targetReserve.id);
 await receiving.getByRole('combobox',{name:'Fiche transporteur',exact:true}).selectOption(inbound.profile);
 await receiving.getByRole('combobox',{name:'Véhicule (facultatif)',exact:true}).selectOption(inbound.vehicle);
 await target.button('Scanner pour réceptionner',receiving).click();
 await target.button('Activer la caméra',receiving).click();
 await target.button('Confirmer la réception',receiving).waitFor();
 assert.equal((await rpc('cp_office_transfer_queue',{},users.target)).transfers[0].state,'dispatched','Le scan ne valide pas à lui seul la réception');
 await target.button('Confirmer la réception',receiving).click();
 await target.page.getByText(/Réception confirmée/).waitFor();
 const closed=await rpc('cp_office_transfer_queue',{p_include_closed:true},users.target);
 assert.equal(closed.transfers.find(t=>t.id===id).state,'received');
 const received=await rpc('cp_get_parcel',{p_id:p.id},users.target);
 assert.equal(received.status,'stored');
 assert.equal(received.depot_site_id,locations.depot,'Le bureau d’arrivée client ne change pas');
 assert.equal(received.source_site_id,locations.target);
 assert.equal(received.carrier_user_id,null,'Aucun accès conducteur automatique');
 assert.deepEqual(received.events,original.events,'Aucun ancien scan n’est réécrit');
 assert.equal((await rpc('cp_get_parcel',{p_id:p.id},users.driver,'aal1')),null);
 await assert.rejects(rpc('cp_track_public',{p_tracking_number:p.tracking_number},null,'aal1','anon'),{code:'42501'});
 await target.button('Retour aux colis').click();
 await target.page.locator('.cp-parcel-row').filter({hasText:ref}).click();
 await target.page.getByText(/Réserve.*Rayon Sud 3/).waitFor();
 await target.page.reload();
 const targetRow=target.page.locator('.cp-parcel-row').filter({hasText:ref});
 await target.page.locator('.cp-parcel-detail').or(targetRow).first().waitFor();
 if(await targetRow.isVisible())await targetRow.click();
 await target.page.getByText(/Réserve.*Rayon Sud 3/).waitFor();
 const assigned=await rpc('cp_admin_assign_carrier_checked',{p_parcel_id:p.id,p_carrier_user_id:users.newDriver,
  p_expected_carrier_id:null,p_expected_profile_id:inbound.profile,p_expected_status:'stored'},users.target);
 assert.equal(assigned.carrier_user_id,users.newDriver);
 const continuation=await rpc('cp_advance_parcel',{p_id:p.id,p_expected_status:'stored',p_scanned_id:p.id,
  ...(received.status_revision?{p_expected_revision:received.status_revision}:{})},users.newDriver,'aal1');
 assert.equal(continuation.status,'collected','Le nouveau bureau peut poursuivre le transport');
 for(const ctx of [source,target,spare,...(driver?[driver]:[])])assert.deepEqual(ctx.errors,[]);
 const history=await sql.query("select action,operator_id from cp_private.office_transfer_events where transfer_id=$1 order by revision",[id]);
 assert.deepEqual(history.rows.map(e=>e.action),international?['request','dispatch','collect','receive']:['request','dispatch','receive']);
 assert.equal(new Set(history.rows.map(e=>e.operator_id)).size,international?3:2);
 console.log(direction+': transfert inter-bureaux par QR caméra et base réelle locale, suivi inchangé, reprise par le nouveau conducteur.');

}finally{await browser?.close();await sql.close();await rm(dir,{recursive:true,force:true});}
