import {PGlite} from '@electric-sql/pglite';
import {readFile,readdir} from 'node:fs/promises';

// A private, temporary database and synthetic Auth boundary: nothing connects to Supabase.
const root=new URL('../supabase/',import.meta.url);
const pg=new PGlite();
const files=[
 'office_reserves',
 'interoffice_transfer',
 'parcel_storage_move',
 'existing_account_roles','admin_account_activation',
 'site_archive_disposal',
 'parcel_removal_stepup','delete_parcel_draft',
 'parcel_management_status','parcel_scan_account_checked','parcel_inspection_workflow',
 'parcel_contact_permission','parcel_corrections',
 'transport_profiles','transport_profile_lifecycle','parcel_vehicle_checked','site_archiving',
 'parcel_status_correction','office_rename','pickup_dual_control','pricing','parcel_operations','parcel_pagination','deposit_receipts','parcel_arrival_reassignment'
];
try{
 await pg.exec(`
 create role anon;
 create role authenticated;
 create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous bool default false,is_sso_user bool default false,deleted_at timestamptz,banned_until timestamptz,confirmation_sent_at timestamptz);
 create table auth.mfa_factors(user_id uuid,status text);
 create table auth.sessions(id uuid primary key,user_id uuid not null references auth.users(id));
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
 grant usage on schema auth to anon,authenticated;`);
 const pause='202612200050_pause_public_tracking.sql';
 // Keep regression coverage of the dormant public tracking feature before deactivation.
 for(const file of (await readdir(new URL('migrations/',root))).filter(x=>x.endsWith('.sql')&&x!==pause).sort()){
  await pg.exec(await readFile(new URL('migrations/'+file,root),'utf8')).catch(error=>{throw new Error(file+': '+error.message);});
 }
 for(const file of files){
  await pg.exec(await readFile(new URL('tests/'+file+'.sql',root),'utf8')).catch(error=>{throw new Error(file+': '+error.message);});
  console.log(file+': OK');
  // Historical integration fixtures represent parcels from before inspections
  // were mandatory; the new-flow suite above verifies the real new default.
  if(file==='parcel_inspection_workflow')await pg.exec('alter table cp_private.parcels alter column inspection_required set default false');

 }
 await pg.exec(await readFile(new URL('migrations/'+pause,root),'utf8'));
 for(const file of ['public_tracking_pause','office_reserves']){
  await pg.exec(await readFile(new URL('tests/'+file+'.sql',root),'utf8'));
  console.log(file+': OK (public tracking disabled)');
 }
}finally{await pg.close();}
