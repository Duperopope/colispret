-- Rollback-only security and custody fixture. No real parcel or account.
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('91000000-0000-4000-8000-00000000000'||g)::uuid,'ops-'||g||'@example.invalid',now(),false from generate_series(1,5) g;
insert into cp_private.sites(id,name,kind) values
 ('92000000-0000-4000-8000-000000000001','Test départ','both'),
 ('92000000-0000-4000-8000-000000000002','Test autre bureau','both');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('91000000-0000-4000-8000-000000000001','TG-890001','agency','92000000-0000-4000-8000-000000000001'),
 ('91000000-0000-4000-8000-000000000002','TR-890002','carrier','92000000-0000-4000-8000-000000000001'),
 ('91000000-0000-4000-8000-000000000003','TG-890003','agency','92000000-0000-4000-8000-000000000002'),
 ('91000000-0000-4000-8000-000000000004','TG-890004','agency','92000000-0000-4000-8000-000000000001');
insert into cp_private.team_admins(user_id,role) values
 ('91000000-0000-4000-8000-000000000001','dev_admin'),
 ('91000000-0000-4000-8000-000000000003','tata_admin'),
 ('91000000-0000-4000-8000-000000000005','tata_admin');
insert into cp_private.parcels(id,creator_id,origin_site_id,depot_site_id,carrier_user_id,stage,data)
values('93000000-0000-4000-8000-000000000001','91000000-0000-4000-8000-000000000004','92000000-0000-4000-8000-000000000001',
 '92000000-0000-4000-8000-000000000002','91000000-0000-4000-8000-000000000002',3,'{"ref":"DOC-FIXE","weight":5,"handling":["fragile"]}');
insert into cp_private.parcels(id,creator_id,origin_site_id,depot_site_id,carrier_user_id,stage,data)
values('93000000-0000-4000-8000-000000000002','91000000-0000-4000-8000-000000000004','92000000-0000-4000-8000-000000000001',
 '92000000-0000-4000-8000-000000000002','91000000-0000-4000-8000-000000000002',2,'{"ref":"DEJA-ETIQUETE"}');
insert into cp_private.events(parcel_id,stage,at,user_id,operator_id,role,site_id,location,extra)
values('93000000-0000-4000-8000-000000000001',1,clock_timestamp(),'91000000-0000-4000-8000-000000000004','TG-890004','agency','92000000-0000-4000-8000-000000000001','',
 '{"receiptGiven":true,"termsVersion":"TG-DEPOT-01-PROJET"}');
set local role anon;
do $$begin
 begin perform public.cp_admin_parcel_operations(null); raise exception 'anonymous'; exception when insufficient_privilege then null; end;
end$$;
reset role;
set local role authenticated;
do $$
declare
 root constant text:='91000000-0000-4000-8000-000000000001';
 staff constant text:='91000000-0000-4000-8000-000000000004';
 carrier constant text:='91000000-0000-4000-8000-000000000002';
 cross_office constant text:='91000000-0000-4000-8000-000000000003';
 global_only constant text:='91000000-0000-4000-8000-000000000005';
 pid constant uuid:='93000000-0000-4000-8000-000000000001';
 before_parcel jsonb; before_public jsonb; result jsonb; code text; labelled constant uuid:='93000000-0000-4000-8000-000000000002';
begin
 perform set_config('request.jwt.claim.sub',staff,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 before_parcel:=public.cp_get_parcel(pid);
 code:=before_parcel->>'tracking_number';
 before_public:=public.cp_track_public(code);
 begin perform public.cp_admin_update_parcel_operations(pid,0,true,'','Motif'); raise exception 'Staff can change'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',root,true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 begin perform public.cp_admin_update_parcel_operations(pid,0,true,'','Motif'); raise exception 'Admin can change without MFA'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 perform set_config('request.jwt.claim.sub',cross_office,true);
 begin perform public.cp_admin_update_parcel_operations(pid,0,true,'','Motif'); raise exception 'Cross office update'; exception when no_data_found then null; end;
 if jsonb_array_length(public.cp_admin_held_parcels()->'parcels')<>0 then raise exception 'Cross office list'; end if;
 perform set_config('request.jwt.claim.sub',global_only,true);
 begin perform public.cp_admin_update_parcel_operations(pid,0,true,'','Motif'); raise exception 'Global without office'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',root,true);
 result:=public.cp_admin_update_parcel_operations(labelled,0,true,'Vérifier le bureau','Correction avant stockage');
 if result->>'held'<>'true' then raise exception 'Labelled hold rejected'; end if;
 if jsonb_array_length(public.cp_admin_held_parcels()->'parcels')<>1 then raise exception 'Held labelled parcel missing'; end if;
 begin perform public.cp_advance_parcel(labelled,'labelled','A-02',false,labelled,null); raise exception 'Held parcel storage succeeded';
 exception when object_not_in_prerequisite_state then
  if sqlerrm<>'CP_PARCEL_ON_HOLD' then raise; end if;
 end;
 if public.cp_get_parcel(labelled)->>'status'<>'labelled' then raise exception 'Hold altered the label stage'; end if;
 perform public.cp_admin_update_parcel_operations(labelled,1,false,'Vérifier le bureau','Vérification terminée');
 result:=public.cp_admin_update_parcel_operations(pid,0,true,'Consigne interne','Contrôle dépôt');
 if result->>'revision'<>'1' or result->>'held'<>'true' or result#>>'{history,0,operator_id}'<>'TG-890001' then raise exception 'Bad hold %',result; end if;
 if (public.cp_admin_held_parcels(p_tracking_number=>lower(code))->'parcels'->0 ? 'operational_hold') is not true then raise exception 'Missing hold search'; end if;
 if public.cp_track_public(code) is distinct from before_public then raise exception 'Public tracking changed'; end if;
 if public.cp_get_parcel(pid)-'operational_hold' is distinct from before_parcel then raise exception 'Documents/document event modified'; end if;
 begin perform public.cp_admin_update_parcel_operations(pid,0,false,'','Motif'); raise exception 'Stale write accepted'; exception when serialization_failure then null; end;
 perform set_config('request.jwt.claim.sub',carrier,true);
 begin perform public.cp_advance_parcel(pid,'stored',null,false,pid,null); raise exception 'Blocked pickup succeeded';
 exception when object_not_in_prerequisite_state then
  if sqlerrm<>'CP_PARCEL_ON_HOLD' then raise; end if;
 end;
 if jsonb_array_length(public.cp_get_parcel(pid)->'events')<>1 then raise exception 'Scan event persisted despite hold'; end if;
 if public.cp_get_parcel(pid)::text like '%Consigne interne%' then raise exception 'Private note leaked'; end if;
 perform set_config('request.jwt.claim.sub',root,true);
 result:=public.cp_admin_update_parcel_operations(pid,1,false,'Consigne confirmée','Contrôle terminé');
 if result->>'revision'<>'2' or result->>'held'<>'false' or result#>>'{history,1,note}'<>'Consigne interne' then raise exception 'Bad release or audit %',result; end if;
 if jsonb_array_length(public.cp_admin_held_parcels()->'parcels')<>0 then raise exception 'Released parcel still listed'; end if;
 perform set_config('request.jwt.claim.sub',carrier,true);
 perform public.cp_advance_parcel(pid,'stored',null,false,pid,null);
 if public.cp_get_parcel(pid)->>'status'<>'collected' then raise exception 'Pickup after release did not advance'; end if;
 perform set_config('request.jwt.claim.sub',root,true);
 begin perform public.cp_admin_update_parcel_operations(pid,2,true,'','Motif'); raise exception 'Can alter an already picked-up parcel';
 exception when object_not_in_prerequisite_state then
  if sqlerrm<>'CP_PARCEL_NOT_STORED' then raise; end if;
 end;
 if jsonb_array_length(public.cp_admin_parcel_operations(pid)->'history')<>2 then raise exception 'Audit missing after pickup'; end if;
end$$;
reset role;
insert into cp_private.parcels(id,creator_id,origin_site_id,depot_site_id,carrier_user_id,stage,data)
select ('94000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,
 '91000000-0000-4000-8000-000000000004','92000000-0000-4000-8000-000000000001',
 '92000000-0000-4000-8000-000000000002','91000000-0000-4000-8000-000000000002',3,'{}'
from generate_series(1,31) g;
set local role authenticated;
do $$
declare first_page jsonb; second_page jsonb; i integer;
begin
 perform set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000001',true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 for i in 1..31 loop
  perform public.cp_admin_update_parcel_operations(('94000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,0,true,'','Motif fictif');
 end loop;
 first_page:=public.cp_admin_held_parcels();
 if jsonb_array_length(first_page->'parcels')<>30 or first_page#>>'{next_cursor,id}' is null then raise exception 'Missing keyset cursor'; end if;
 second_page:=public.cp_admin_held_parcels((first_page#>>'{next_cursor,created_at}')::timestamptz,
  (first_page#>>'{next_cursor,id}')::uuid);
 if jsonb_array_length(second_page->'parcels')<>1 or second_page->>'next_cursor' is not null then raise exception 'Incorrect second page'; end if;
 if jsonb_array_length(public.cp_admin_held_parcels(p_tracking_number=>second_page#>>'{parcels,0,tracking_number}')->'parcels')<>1 then raise exception 'Search missed oldest held parcel'; end if;
 perform set_config('request.jwt.claim.sub','91000000-0000-4000-8000-000000000003',true);
 if jsonb_array_length(public.cp_admin_held_parcels()->'parcels')<>0 then raise exception 'Cross office list'; end if;
end$$;
rollback;
