-- Rollback-only fixture; all records fictitious.
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('a1000000-0000-4000-8000-00000000000'||g)::uuid,'route-fixture-'||g||'@example.invalid',now(),false from generate_series(1,4) g;
insert into cp_private.sites(id,name,kind,active) values
 ('a2000000-0000-4000-8000-000000000001','Test source','both',true),
 ('a2000000-0000-4000-8000-000000000002','Test arrivée initiale','depot',true),
 ('a2000000-0000-4000-8000-000000000003','Test autre arrivée compatible','both',true),
 ('a2000000-0000-4000-8000-000000000004','Test autre pays','depot',true),
 ('a2000000-0000-4000-8000-000000000005','Test archivé','depot',false),
 ('a2000000-0000-4000-8000-000000000006','Test aucun pays vérifié','depot',true),
 ('a2000000-0000-4000-8000-000000000007','Test départ uniquement','agency',true);
insert into cp_private.office_profiles(site_id,country) values
 ('a2000000-0000-4000-8000-000000000001','FR'),
 ('a2000000-0000-4000-8000-000000000002','Maroc'),
 ('a2000000-0000-4000-8000-000000000003','MA'),
 ('a2000000-0000-4000-8000-000000000004','France'),
 ('a2000000-0000-4000-8000-000000000005','Maroc'),
 ('a2000000-0000-4000-8000-000000000007','Maroc');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('a1000000-0000-4000-8000-000000000001','TG-910001','agency','a2000000-0000-4000-8000-000000000001'),
 ('a1000000-0000-4000-8000-000000000002','TG-910002','agency','a2000000-0000-4000-8000-000000000001'),
 ('a1000000-0000-4000-8000-000000000003','TG-910003','agency','a2000000-0000-4000-8000-000000000003'),
 ('a1000000-0000-4000-8000-000000000004','TR-910004','carrier','a2000000-0000-4000-8000-000000000001');
insert into cp_private.team_admins(user_id,role) values
 ('a1000000-0000-4000-8000-000000000001','dev_admin'),
 ('a1000000-0000-4000-8000-000000000003','tata_admin');
insert into cp_private.deposit_receipts(id,request_id,request_digest,site_id,created_by) values(
 'a4000000-0000-4000-8000-000000000001',gen_random_uuid(),'\x00','a2000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000001');
insert into cp_private.parcels(id,creator_id,origin_site_id,depot_site_id,carrier_user_id,stage,data,deposit_receipt_id,receipt_position)
select ('a3000000-0000-4000-8000-00000000000'||g)::uuid,
 'a1000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000002',
 'a1000000-0000-4000-8000-000000000004',(array[2,0,4,0,2])[g],jsonb_build_object('ref','FIXTURE','recipient',jsonb_build_object('country',case when g=4 then 'Pays non vérifié' else '  MAROC ' end,'name','PRIVACY-SENTINEL')),
 case when g=5 then 'a4000000-0000-4000-8000-000000000001'::uuid end,case when g=5 then 1 end
from generate_series(1,5) g;
insert into cp_private.events(parcel_id,stage,at,user_id,operator_id,role,site_id,location,extra)
values('a3000000-0000-4000-8000-000000000001',1,clock_timestamp(),'a1000000-0000-4000-8000-000000000001','TG-910001','agency','a2000000-0000-4000-8000-000000000001','',
 '{"receiptGiven":true,"termsVersion":"TG-DEPOT-01-PROJET"}');
set local role anon;
do $$begin
 begin perform public.cp_admin_parcel_destination_options(null); raise exception 'anonymous'; exception when insufficient_privilege then null; end;
end$$;
reset role;
set local role authenticated;
do $$
declare
 root constant text:='a1000000-0000-4000-8000-000000000001';
 staff constant text:='a1000000-0000-4000-8000-000000000002';
 other constant text:='a1000000-0000-4000-8000-000000000003';
 old_depot constant uuid:='a2000000-0000-4000-8000-000000000002';
 new_depot constant uuid:='a2000000-0000-4000-8000-000000000003';
 labelled constant uuid:='a3000000-0000-4000-8000-000000000001';
 draft constant uuid:='a3000000-0000-4000-8000-000000000002';
 handed constant uuid:='a3000000-0000-4000-8000-000000000003';
 unverified constant uuid:='a3000000-0000-4000-8000-000000000004';
 grouped constant uuid:='a3000000-0000-4000-8000-000000000005';
 before_view jsonb; before_public jsonb; result jsonb; i integer;
begin
 perform set_config('request.jwt.claim.sub',staff,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 begin perform public.cp_admin_parcel_destination_options(labelled); raise exception 'staff read'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',root,true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 begin perform public.cp_admin_reassign_parcel_destination(labelled,old_depot,new_depot,'labelled','Test motif',true); raise exception 'no MFA'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',other,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 begin perform public.cp_admin_parcel_destination_options(labelled); raise exception 'cross-office options'; exception when no_data_found then null; end;
 begin perform public.cp_admin_reassign_parcel_destination(labelled,old_depot,new_depot,'labelled','Test motif',true); raise exception 'cross-office mutation'; exception when no_data_found then null; end;
 perform set_config('request.jwt.claim.sub',root,true);
 result:=public.cp_admin_parcel_destination_options(labelled);
 if result->>'status'<>'labelled' or result->>'custody_confirmation_required'<>'true' or result->>'eligible'<>'true'
 or jsonb_array_length(result->'destinations')<>1 or result#>>'{destinations,0,id}'<>new_depot::text
 or result::text like '%PRIVACY-SENTINEL%'
 then raise exception 'invalid options %',result; end if;
 if public.cp_admin_parcel_destination_options(handed)->>'reason'<>'already_handed_over'
 or public.cp_admin_parcel_destination_options(grouped)->>'reason'<>'grouped'
 or public.cp_admin_parcel_destination_options(unverified)->>'reason'<>'country_not_verified'
 then raise exception 'bad disabled reasons'; end if;
 begin perform public.cp_admin_reassign_parcel_destination(handed,old_depot,new_depot,'collected','Test motif',true); raise exception 'after custody'; exception when object_not_in_prerequisite_state then null; end;
 begin perform public.cp_admin_reassign_parcel_destination(grouped,old_depot,new_depot,'labelled','Test motif',true); raise exception 'group split'; exception when object_not_in_prerequisite_state then null; end;
 begin perform public.cp_admin_reassign_parcel_destination(labelled,old_depot,new_depot,'draft','Test motif',true); raise exception 'stale state'; exception when serialization_failure then null; end;
 begin perform public.cp_admin_reassign_parcel_destination(labelled,old_depot,new_depot,'labelled','Test motif',false); raise exception 'no custody proof'; exception when object_not_in_prerequisite_state then null; end;
 for i in 4..7 loop
  begin perform public.cp_admin_reassign_parcel_destination(labelled,old_depot,('a2000000-0000-4000-8000-00000000000'||i)::uuid,'labelled','Test motif',true); raise exception 'unsafe candidate %',i; exception when invalid_parameter_value then null; end;
 end loop;
 before_view:=public.cp_get_parcel(labelled);
 before_public:=public.cp_track_public(before_view->>'tracking_number');
 result:=public.cp_admin_reassign_parcel_destination(labelled,old_depot,new_depot,'labelled','Test motif',true);
 if result#>>'{current_destination,id}'<>new_depot::text or result->>'status'<>'labelled' then raise exception 'wrong result'; end if;
 if (public.cp_get_parcel(labelled)-'depot_site_id') is distinct from (before_view-'depot_site_id') then raise exception 'documents/events changed'; end if;
 if public.cp_track_public(before_view->>'tracking_number') is distinct from before_public then raise exception 'public tracking changed'; end if;
 begin perform public.cp_admin_reassign_parcel_destination(labelled,old_depot,new_depot,'labelled','Test motif',true); raise exception 'stale destination'; exception when serialization_failure then null; end;
 perform public.cp_admin_reassign_parcel_destination(draft,old_depot,new_depot,'draft','Test draft');
end$$;
reset role;
do $$begin
 if (select count(*) from cp_private.admin_audit where action='reassign_arrival' and details->>'reason' in ('Test motif','Test draft'))<>2
 then raise exception 'audit missing or duplicate'; end if;
end$$;
rollback;
