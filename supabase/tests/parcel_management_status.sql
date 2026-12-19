begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('e9100000-0000-4000-8000-00000000000'||g)::uuid,'management-'||g||'@example.invalid',now(),false from generate_series(1,5) g;
insert into cp_private.sites(id,name,kind) values
 ('e9200000-0000-4000-8000-000000000001','Test départ','both'),
 ('e9200000-0000-4000-8000-000000000002','Bureau distinct','both');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('e9100000-0000-4000-8000-000000000001','TG-890501','agency','e9200000-0000-4000-8000-000000000001'),
 ('e9100000-0000-4000-8000-000000000002','TG-890502','agency','e9200000-0000-4000-8000-000000000001'),
 ('e9100000-0000-4000-8000-000000000003','TG-890503','agency','e9200000-0000-4000-8000-000000000002'),
 ('e9100000-0000-4000-8000-000000000004','TR-890504','carrier','e9200000-0000-4000-8000-000000000001'),
 ('e9100000-0000-4000-8000-000000000005','DP-890505','depot','e9200000-0000-4000-8000-000000000002');
insert into cp_private.team_admins(user_id,role) values
 ('e9100000-0000-4000-8000-000000000001','dev_admin'),
 ('e9100000-0000-4000-8000-000000000003','tata_admin');
set local role anon;
do $$ begin
 begin perform public.cp_parcel_management_status(null); raise exception 'anonymous read'; exception when insufficient_privilege then null; end;
 begin perform public.cp_set_parcel_management_status(null,0,'draft',0,'stored','Fictif'); raise exception 'anonymous write'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$
declare
 root constant text:='e9100000-0000-4000-8000-000000000001';
 staff constant text:='e9100000-0000-4000-8000-000000000002';
 other constant text:='e9100000-0000-4000-8000-000000000003';
 driver constant text:='e9100000-0000-4000-8000-000000000004';
 depot_user constant text:='e9100000-0000-4000-8000-000000000005';
 office constant uuid:='e9200000-0000-4000-8000-000000000001';
 depot constant uuid:='e9200000-0000-4000-8000-000000000002';
 contacts constant jsonb:='{"sender":{"name":"A","address":"Exemple","city":"Test"},"recipient":{"name":"B","address":"Exemple","city":"Test"}}';
 profile uuid; vehicle_id uuid; r jsonb; info jsonb; first_id uuid; second_id uuid; tracking text; receipt_id text;
 who text; dst text; expected int:=0; old_tracking jsonb; scratch jsonb;
begin
 perform set_config('request.jwt.claim.sub',root,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 profile:=(public.cp_save_transport_profile('Test','Transport','','',null,office)->>'id')::uuid;
 perform public.cp_link_transport_account(profile,driver::uuid);
 vehicle_id:=(public.cp_save_transport_vehicle(profile,'VH-533','')->>'id')::uuid;
 r:=public.cp_create_deposit_receipt(gen_random_uuid(),contacts,'[{"ref":"Un"},{"ref":"Deux"}]',depot,profile,vehicle_id);
 first_id:=(r#>>'{parcels,0,id}')::uuid; second_id:=(r#>>'{parcels,1,id}')::uuid;
 tracking:=r#>>'{parcels,0,tracking_number}'; receipt_id:=r->>'id';
 perform set_config('colispret.management_test_id',first_id::text,true);
 perform public.cp_advance_parcel(first_id,'draft',p_receipt_given=>true);
 old_tracking:=public.cp_track_public(tracking);
 info:=public.cp_parcel_management_status(first_id);
 if info->>'status' is not null or info->>'revision'<>'0' or jsonb_array_length(info->'targets')<>10
 then raise exception 'automatic default or choices wrong'; end if;
 foreach who in array array[staff,other,driver,depot_user] loop
  perform set_config('request.jwt.claim.sub',who,true);
  begin
   perform public.cp_parcel_management_status(first_id);
   raise exception 'unauthorized read';
  exception when insufficient_privilege then null; end;
  begin
   perform public.cp_set_parcel_management_status(first_id,0,'received',0,'delivered','Faux');
   raise exception 'unauthorized write';
  exception when insufficient_privilege then null; end;
 end loop;
 perform set_config('request.jwt.claim.sub',root,true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 begin
  perform public.cp_set_parcel_management_status(first_id,0,'received',0,'delivered','Sans MFA');
  raise exception 'MFA ignored';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 begin
  perform public.cp_set_parcel_management_status(first_id,0,'received',0,'wrong','Invalide');
  raise exception 'invalid arbitrary state';
 exception when invalid_parameter_value then null; end;
 foreach dst in array array['draft','received','inspection','labelled','stored','saturday','collected','transit','depot','delivered'] loop
  r:=public.cp_set_parcel_management_status(first_id,expected,'received',0,dst,'État provisoire');
  expected:=expected+1;
  if r->>'management_status' is distinct from dst or (r->>'management_revision')::int<>expected
    or r->>'status'<>'received' or jsonb_array_length(r->'events')<>1 or r->>'deposit_receipt_id' is distinct from receipt_id
    or public.cp_track_public(tracking) is distinct from old_tracking
  then raise exception 'override changed true stage, receipt or events'; end if;
 end loop;
 if public.cp_get_parcel(second_id) ? 'management_status' or public.cp_get_parcel(second_id)->>'status'<>'draft'
 then raise exception 'other group member changed'; end if;
 if not exists(select from jsonb_array_elements(public.cp_page_parcels()->'parcels') e
  where e->>'id'=first_id::text and e->>'management_status'='delivered' and e->>'status'='received')
 then raise exception 'administrative state absent from agency list'; end if;
 begin
  perform public.cp_advance_parcel(first_id,'received');
  raise exception 'administrative delivery bypassed physical inspection';
 exception when object_not_in_prerequisite_state then null; end;
 perform public.cp_record_parcel_inspection(first_id,0,0,'accepted','');
 perform public.cp_advance_parcel(first_id,'received');
 begin
  perform public.cp_set_parcel_management_status(first_id,expected,'received',0,'stored','Vieille fiche');
  raise exception 'stale verified status accepted';
 exception when serialization_failure then null; end;
 perform public.cp_advance_parcel(first_id,'labelled',p_location=>'A-01',p_scanned_id=>first_id);
 perform set_config('request.jwt.claim.sub',driver,true);
 r:=public.cp_get_parcel(first_id);
 if r ? 'management_status' or public.cp_track_public(tracking) ? 'management_status'
 then raise exception 'internal state leaked'; end if;
 begin
  perform public.cp_advance_parcel(first_id,'stored',p_scanned_id=>second_id);
  raise exception 'manual status bypassed wrong pickup QR';
 exception when invalid_parameter_value then null; end;
 perform public.cp_advance_parcel(first_id,'stored',p_scanned_id=>first_id);
 perform public.cp_advance_parcel(first_id,'collected');
 perform set_config('request.jwt.claim.sub',depot_user,true);
 perform public.cp_advance_parcel(first_id,'transit',p_location=>'B-01',p_scanned_id=>first_id);
 begin
  perform public.cp_advance_parcel(first_id,'depot',p_scanned_id=>first_id);
  raise exception 'administrative delivered faked proof';
 exception when invalid_parameter_value then null; end;
 perform set_config('request.jwt.claim.sub',root,true);
 r:=public.cp_set_parcel_management_status(first_id,expected,'depot',0,null,'Revenir au suivi');
 if r->>'management_status' is not null or (r->>'management_revision')::int<>expected+1 or r->>'status'<>'depot'
  or jsonb_array_length(r->'events')<>6
 then raise exception 'clear override corrupted true events'; end if;
 info:=public.cp_parcel_management_status(first_id);
 if jsonb_array_length(info->'history')<>11 or info#>>'{history,0,reason}'<>'Revenir au suivi'
  or info#>>'{history,0,verified_status}'<>'depot' or info#>>'{history,0,previous_status}'<>'delivered'
 then raise exception 'audit evidence incomplete'; end if;
 begin
  perform public.cp_set_parcel_management_status(first_id,expected,'depot',0,'stored','Version périmée');
  raise exception 'stale manual revision accepted';
 exception when serialization_failure then null; end;
 scratch:=public.cp_create_profile_parcel(contacts,depot,profile,vehicle_id);
 if not public.cp_delete_parcel_draft((scratch->>'id')::uuid,scratch->>'tracking_number')
 then raise exception 'ordinary draft no longer removable'; end if;
 scratch:=public.cp_create_profile_parcel(contacts,depot,profile,vehicle_id);
 perform public.cp_set_parcel_management_status((scratch->>'id')::uuid,0,'draft',0,'inspection','Note interne');
 begin
  perform public.cp_delete_parcel_draft((scratch->>'id')::uuid,scratch->>'tracking_number');
  raise exception 'audit-bearing draft deleted';
 exception when object_not_in_prerequisite_state then null; end;
end $$;
reset role;
do $$
declare p constant uuid:=current_setting('colispret.management_test_id')::uuid;
begin
 if exists(select from cp_private.events where parcel_id=p and stage=7)
  or (select count(*) from cp_private.parcel_management_revisions where parcel_id=p)<>11
 then raise exception 'deliveries or management audit incorrect'; end if;
end $$;
rollback;
