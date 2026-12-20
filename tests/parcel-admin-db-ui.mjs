import {PGlite} from '@electric-sql/pglite';
import {chromium,devices} from 'playwright';
import {readFile,readdir} from 'node:fs/promises';
import assert from 'node:assert/strict';

const url=process.env.BASE_URL||'http://127.0.0.1:35982/colispret/';
assert(['localhost','127.0.0.1'].includes(new URL(url).hostname));
const root=new URL('../supabase/migrations/',import.meta.url);
const sql=new PGlite(), admin='e8100000-0000-4000-8000-000000000001',
 driver='e8100000-0000-4000-8000-000000000002', secondDriver='e8100000-0000-4000-8000-000000000004',
 origin='e8200000-0000-4000-8000-000000000001', destination='e8200000-0000-4000-8000-000000000002';
const token='fixture.'+Buffer.from(JSON.stringify({aal:'aal2'})).toString('base64url')+'.fixture';
const paths=[];
const driverFor=index=>index===1?driver:'e8100000-0000-4000-8000-00000000000'+(index+3);
async function rpc(name,args={},user=admin,aal='aal2',role='authenticated'){
 assert.match(name,/^cp_[a-z0-9_]+$/);
 const values=Object.entries(args||{});
 for(const [key] of values)assert.match(key,/^p_[a-z0-9_]+$/);
 return sql.transaction(async tx=>{
  await tx.exec('set local role '+role);
  await tx.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",[user||'',JSON.stringify({aal})]);
  return (await tx.query('select public.'+name+'('+values.map(([k],i)=>k+' => $'+(i+1)).join(',')+') as data',values.map(([,v])=>v))).rows[0].data;
 });
}
let browser;
try{
 await sql.exec(`
 create role anon;
 create role authenticated;
 create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous bool default false,is_sso_user bool default false,deleted_at timestamptz,banned_until timestamptz,confirmation_sent_at timestamptz);
 create table auth.mfa_factors(user_id uuid,status text);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
 grant usage on schema auth to anon,authenticated;`);
 for(const f of (await readdir(root)).filter(x=>x.endsWith('.sql')).sort()) await sql.exec(await readFile(new URL(f,root),'utf8'));
 const seeds=(await readFile(new URL('../supabase/tests/parcel_inspection_workflow.sql',import.meta.url),'utf8')).split('set local role authenticated;')[0].replace(/^begin;\s*/, '');
 await sql.exec(seeds);
 // This workspace uses a synthetic Postgres instance. All app RPCs below run migrations
 // and actual role checks; only the Supabase Auth transport is stubbed.
 await sql.query("update cp_private.actors set role='carrier',operator_id='TR-880404',site_id=$1 where user_id=$2",[origin,secondDriver]);
 const occupied=await rpc('cp_save_transport_profile',{p_first_name:'Transport',p_last_name:'Archivé',p_company:'',p_phone:'',p_id:null,p_site_id:origin});
 await rpc('cp_link_transport_account',{p_profile_id:occupied.id,p_carrier_user_id:secondDriver});
 await sql.query('update cp_private.transport_profiles set active=false where id=$1',[occupied.id]);
 for(const index of [2,3]){
  await sql.query('insert into auth.users(id,email,email_confirmed_at) values ($1,$2,now())',[driverFor(index),'driver-'+index+'@example.invalid']);
  await sql.query("insert into cp_private.actors(user_id,operator_id,role,site_id,active) values($1,$2,'carrier',$3,true)",[driverFor(index),'TR-88110'+index,origin]);
 }
 async function create(index){
  const prof=await rpc('cp_save_transport_profile',{p_first_name:'Transport',p_last_name:'Test '+index,p_company:'',p_phone:'',p_id:null,p_site_id:origin});
  const v=await rpc('cp_save_transport_vehicle',{p_profile_id:prof.id,p_identifier:'TEST-'+index,p_label:'Fourgon'});
  const data={ref:'FIXTURE-ADMIN-'+index,sender:{name:'Déposant fictif',address:'Rue de test',city:'Lyon',country:'France'},recipient:{name:'Destinataire fictif',address:'Rue de test',city:'Rabat',country:'Maroc'}};
  const p=await rpc('cp_create_profile_parcel',{p_data:data,p_depot_site_id:destination,p_profile_id:prof.id,p_vehicle_id:v.id});
  await rpc('cp_advance_parcel',{p_id:p.id,p_expected_status:'draft',p_receipt_given:true});
  await rpc('cp_record_parcel_inspection',{p_id:p.id,p_expected_revision:0,p_expected_status_revision:0,p_outcome:'accepted',p_reason:''});
  await rpc('cp_advance_parcel',{p_id:p.id,p_expected_status:'received'});
  await rpc('cp_advance_parcel',{p_id:p.id,p_expected_status:'labelled',p_location:'Bac 2',p_scanned_id:p.id});
  return {id:p.id,ref:data.ref,profile:prof.id,tracking:p.tracking_number};
 }
 browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined});
 for(const [index,width] of [[1,360],[2,1440],[3,390]]){
  const fixture=await create(index), selectedDriver=driverFor(index);
  const c=await browser.newContext({...(width<500?devices[index===3?'iPhone 13':'Pixel 7']:{}),viewport:{width,height:820},locale:'fr-FR'});
  const p=await c.newPage(),errors=[];
  p.setDefaultTimeout(7500);
  p.on('pageerror',err=>errors.push(err.message));
  await p.route('https://*.supabase.co/**',async route=>{
   const name=new URL(route.request().url()).pathname.split('/').pop();paths.push(name);
   if(name==='token')return route.fulfill({json:{access_token:token,refresh_token:'fixture',expires_in:3600,user:{id:admin}}});
   if(name==='user')return route.fulfill({json:{id:admin,factors:[]}});
   assert.match(name,/^cp_/,'Unexpected external request');
   try{return await route.fulfill({json:await rpc(name,route.request().postDataJSON())});}
   catch(e){return route.fulfill({status:e.code==='42501'?403:e.code==='40001'?409:400,json:{code:e.code,message:e.message}});}
  });
  const button=(name,root=p)=>root.getByRole('button',{name,exact:true});
  await p.goto(url+'#equipe');
  await p.getByLabel('Courriel').fill('admin@example.invalid');
  await p.getByLabel('Mot de passe').fill('mot de passe fictif');
  await button('Se connecter').click();
  const row=p.locator('.cp-parcel-row').filter({hasText:fixture.ref}), detail=p.locator('.cp-parcel-detail');
  await row.click();
  const noHorizontalScroll=()=>p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);
  assert(await noHorizontalScroll(),'Fiche colis : défilement horizontal');
  const transport=detail.getByRole('region',{name:'Transport',exact:true});
  await button('Associer le compte pour le scan',transport).click();
  const account=p.getByRole('dialog',{name:'Compte de scan du colis'});
  const original=await rpc('cp_get_parcel',{p_id:fixture.id});
  await assert.rejects(rpc('cp_track_public',{p_tracking_number:fixture.tracking},null,'aal1','anon'),{code:'42501'});
  const picker=account.getByRole('combobox',{name:'Compte conducteur existant',exact:true});
  await picker.waitFor();
  assert(await noHorizontalScroll(),'Association : défilement horizontal');
  assert.equal(original.carrier_user_id,null);
  assert.equal(await button('Confirmer l’association',account).count(),0);
  assert.equal(await button('Lier à cette fiche',account).isEnabled(),false);
  assert.equal(await picker.locator('option').evaluateAll(options=>options.some(x=>x.value==='e8100000-0000-4000-8000-000000000004')),false,'Un conducteur déjà affecté à une fiche archivée est exclu');
  await picker.selectOption(selectedDriver);
  await button('Lier à cette fiche',account).click();
  await account.getByRole('status').getByText('Compte lié à la fiche. Confirmez maintenant pour ce colis.').waitFor();
  assert.equal((await rpc('cp_get_parcel',{p_id:fixture.id})).carrier_user_id,null,'Le lien à la fiche ne modifie pas implicitement un colis existant');
  assert.equal(await rpc('cp_get_parcel',{p_id:fixture.id},selectedDriver,'aal1'),null,'Le conducteur ne voit pas un colis non confirmé');
  await button('Confirmer l’association',account).waitFor();
  if(process.env.RECETTE_SCREENSHOTS&&index===1)await account.screenshot({path:process.env.RECETTE_SCREENSHOTS+'/association-mobile.png'});
  await button('Confirmer l’association',account).click();
  await account.waitFor({state:'hidden'});
  assert.equal((await rpc('cp_get_parcel',{p_id:fixture.id})).carrier_user_id,selectedDriver);
  const fromDriver=await rpc('cp_get_parcel',{p_id:fixture.id},selectedDriver,'aal1');
  assert.equal(fromDriver.status,'stored');
  assert.deepEqual(fromDriver.data.sender,{city:'Lyon'});
  assert.equal(await rpc('cp_get_parcel',{p_id:fixture.id},secondDriver,'aal1'),null);
  assert.deepEqual((await rpc('cp_get_parcel',{p_id:fixture.id})).events,original.events);
  const writes=await sql.query("select count(*)::int as count from cp_private.admin_audit where target_id=$1 and action='assign_carrier'",[fixture.id]);
  assert.equal(writes.rows[0].count,1,'L’association doit laisser une seule trace');
  const move=p.getByRole('dialog',{name:'Modifier l’emplacement'});
  await transport.getByText('Réserve : Bac 2',{exact:false}).waitFor();
  await button('Modifier l’emplacement',transport).click();
  await move.getByLabel('Nouvel emplacement',{exact:true}).fill('Étagère B-12');
  await move.getByLabel('Motif du changement d’emplacement',{exact:true}).fill('Zone de rangement corrigée');
  const saveReserve=button('Enregistrer l’emplacement',move);
  assert.equal(await saveReserve.isEnabled(),false,'La présence physique doit être confirmée');
  await move.getByRole('checkbox').check();
  await saveReserve.click();
  await move.waitFor({state:'hidden'});
  await transport.getByText(/Réserve.*Étagère B-12/).waitFor();
  const moved=await rpc('cp_get_parcel',{p_id:fixture.id});
  assert.equal(moved.storage_location,'Étagère B-12');
  assert.equal(moved.storage_revision,1);
  assert.equal(moved.status,'stored');
  assert.equal(moved.source_site_id,original.source_site_id);
  assert.deepEqual(moved.events,original.events,'Le scan de stockage n’est pas réécrit');
  assert.equal((await rpc('cp_get_parcel',{p_id:fixture.id},selectedDriver,'aal1')).storage_location,'Étagère B-12');
  assert.equal(await rpc('cp_get_parcel',{p_id:fixture.id},secondDriver,'aal1'),null);
  const modal=p.getByRole('dialog',{name:'Statut du colis'});
  const chosen=modal.getByRole('combobox',{name:'Nouveau statut de gestion',exact:true});
  const save=button('Enregistrer le statut de gestion',modal);
  assert.equal(await detail.getByRole('heading',{name:'Prochaine étape',exact:true}).count(),0);
  await button('Corriger le statut : En stockage',detail).click();
  await chosen.waitFor();
  assert.deepEqual(await chosen.locator('option').evaluateAll(options=>options.map(x=>x.value)),
   ['', 'draft','received','inspection','labelled','stored','saturday','collected','transit','depot','delivered']);
  await chosen.selectOption('delivered');
  const newLabel=await chosen.locator('option:checked').innerText();
  assert.equal(await save.isEnabled(),false,'Toute correction exige un motif');
  await modal.getByLabel('Motif de la correction',{exact:true}).fill('Correction test sans remise');
  if(process.env.RECETTE_SCREENSHOTS&&index===1)await modal.screenshot({path:process.env.RECETTE_SCREENSHOTS+'/statut-mobile.png'});
  await save.click();
  await modal.waitFor({state:'hidden'});
  const manual=await rpc('cp_get_parcel',{p_id:fixture.id});
  assert.equal(manual.management_status,'delivered');
  assert.equal(manual.status,'stored');
  assert.deepEqual(manual.events,original.events);
  const fromDriverAfter=await rpc('cp_get_parcel',{p_id:fixture.id},selectedDriver,'aal1');
  assert.equal(fromDriverAfter.status,'stored');
  assert.equal(fromDriverAfter.management_status,undefined);
  await p.reload();
  await detail.or(row).first().waitFor();
  if(await row.isVisible())await row.click();
  await detail.getByText('Compte conducteur associé',{exact:true}).waitFor();
  await detail.getByText(/Réserve.*Étagère B-12/).waitFor();
  await button('Tous les colis',detail).click();
  await button('Rechercher ou trier').click();
  await p.getByLabel('Filtrer par statut de gestion',{exact:true}).selectOption('delivered');
  await row.getByText(newLabel,{exact:true}).waitFor();
  assert.equal(await p.locator('.cp-parcel-row').count(),1);
  await row.click();
  await button('Corriger le statut : '+newLabel,detail).click();
  await chosen.waitFor();
  assert.equal(await chosen.inputValue(),'delivered');
  await modal.getByText('Historique du statut de gestion',{exact:true}).click();
  await modal.getByText('Correction test sans remise',{exact:true}).waitFor();
  await chosen.selectOption('');
  await modal.getByLabel('Motif de la correction',{exact:true}).fill('Retour au suivi vérifié');
  await save.click();
  await modal.waitFor({state:'hidden'});
  await button('Corriger le statut : En stockage',detail).waitFor();
  assert.equal((await rpc('cp_get_parcel',{p_id:fixture.id})).management_status,null);
  await assert.rejects(rpc('cp_track_public',{p_tracking_number:fixture.tracking},null,'aal1','anon'),{code:'42501'});
  assert.deepEqual(errors,[]);
  await c.close();
 }
 console.log(`Recette navigateur/SQL (${paths.length} requêtes) OK : ${[...new Set(paths)].join(', ')}`);
} finally {await browser?.close();await sql.close();}
