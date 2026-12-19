begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('e7400000-0000-4000-8000-00000000000'||g)::uuid,'parcel-driver-'||g||'@example.invalid',now(),false from generate_series(1,7) g;
insert into cp_private.sites(id,name,kind) values
 ('e7410000-0000-4000-8000-000000000001','Agence scan-colis','both'),
 ('e7410000-0000-4000-8000-000000000002','Bureau externe scan-colis','both');
insert into cp_private.actors(user_id,operator_id,role,site_id)
select ('e7400000-0000-4000-8000-00000000000'||g)::uuid,
 case when g in (2,3,6,7) then 'TR-988'||g::text else 'TG-988'||g::text end,
 case when g in (2,3,6,7) then 'carrier' else 'agency' end,
 (case when g in (4,7) then 'e7410000-0000-4000-8000-000000000002' else 'e7410000-0000-4000-8000-000000000001' end)::uuid
 from generate_series(1,7) g;
update cp_private.actors set active=false where user_id='e7400000-0000-4000-8000-000000000006';
update cp_private.actors set first_name='Yasmine',last_name='Test' where user_id='e7400000-0000-4000-8000-000000000002';
insert into cp_private.team_admins(user_id,role) values
 ('e7400000-0000-4000-8000-000000000001','dev_admin'),
 ('e7400000-0000-4000-8000-000000000004','tata_admin');
set local role anon;
do $$ begin
 begin perform public.cp_admin_assign_carrier_checked(null,null,null,null,null); raise exception 'anon'; exception when insufficient_privilege then null; end;
 begin perform public.cp_link_existing_scan_account(null,null,null,null,null); raise exception 'anon link'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$
declare
 owner constant uuid:='e7400000-0000-4000-8000-000000000001';
 driver1 constant uuid:='e7400000-0000-4000-8000-000000000002';
 driver2 constant uuid:='e7400000-0000-4000-8000-000000000003';
 foreign_admin constant uuid:='e7400000-0000-4000-8000-000000000004';
 clerk constant uuid:='e7400000-0000-4000-8000-000000000005';
 office constant uuid:='e7410000-0000-4000-8000-000000000001';
 d constant jsonb:='{"sender":{"name":"A","address":"Exemple","city":"Test"},"recipient":{"name":"B","address":"Exemple","city":"Test"}}';
 profile uuid; occupied_profile uuid; parcel uuid; sibling uuid; vehicle uuid; wrote jsonb;
begin
 perform set_config('request.jwt.claim.sub',owner::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 profile:=(public.cp_save_transport_profile('Test','Transport','','',null,office)->>'id')::uuid;
 vehicle:=(public.cp_save_transport_vehicle(profile,'TRK-SCAN','Test')->>'id')::uuid;
 parcel:=(public.cp_create_profile_parcel(d,office,profile,vehicle)->>'id')::uuid;
 sibling:=(public.cp_create_profile_parcel(d,office,profile,null)->>'id')::uuid;
 occupied_profile:=(public.cp_save_transport_profile('Autre','Transport','','',null,office)->>'id')::uuid;
 perform public.cp_link_transport_account(occupied_profile,driver2);
 wrote:=public.cp_available_scan_accounts(parcel);
 if jsonb_array_length(wrote)<>1 or wrote#>>'{0,user_id}' is distinct from driver1::text
    or wrote#>>'{0,name}' is distinct from 'Yasmine Test'
    or (select count(*) from jsonb_object_keys(wrote->0))<>4 then raise exception 'eligible/minimal driver list'; end if;
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 begin
  perform public.cp_link_existing_scan_account(parcel,profile,driver1,'draft',0); raise exception 'link without MFA';
 exception when insufficient_privilege then if sqlerrm<>'CP_CARRIER_MFA_REQUIRED' then raise; end if;
 end;
 begin
  perform public.cp_admin_assign_carrier_checked(parcel,driver1,null,profile,'draft'); raise exception 'missing MFA';
 exception when insufficient_privilege then if sqlerrm<>'CP_CARRIER_MFA_REQUIRED' then raise; end if;
 end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 perform set_config('request.jwt.claim.sub',foreign_admin::text,true);
 begin
  perform public.cp_available_scan_accounts(parcel); raise exception 'cross bureau list';
 exception when insufficient_privilege then null; end;
 begin
  perform public.cp_link_existing_scan_account(parcel,profile,driver1,'draft',0); raise exception 'cross bureau link';
 exception when insufficient_privilege then null; end;
 begin
  perform public.cp_admin_assign_carrier_checked(parcel,driver1,null,profile,'draft'); raise exception 'cross bureau';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',clerk::text,true);
 begin
  perform public.cp_admin_assign_carrier_checked(parcel,driver1,null,profile,'draft'); raise exception 'clerk edits';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',owner::text,true);
 begin
  perform public.cp_admin_assign_carrier_checked(parcel,driver2,null,profile,'draft'); raise exception 'unlinked driver';
 exception when invalid_parameter_value then if sqlerrm<>'carrier_unavailable' then raise; end if;
 end;
 begin
  perform public.cp_link_existing_scan_account(parcel,profile,driver1,'draft',1); raise exception 'outdated revision link';
 exception when serialization_failure then null; end;
 begin
  perform public.cp_link_existing_scan_account(parcel,profile,driver2,'draft',0); raise exception 'duplicate driver link';
 exception when unique_violation then if sqlerrm<>'carrier_linked' then raise; end if;
 end;
 wrote:=public.cp_link_existing_scan_account(parcel,profile,driver1,'draft',0);
 if wrote->>'carrier_user_id' is distinct from driver1::text or public.cp_get_parcel(parcel)->>'carrier_user_id' is not null
  or public.cp_get_parcel(sibling)->>'carrier_user_id' is not null then raise exception 'step 1 widened parcel scope'; end if;
 begin
  perform public.cp_link_existing_scan_account(parcel,profile,driver2,'draft',0); raise exception 'overwrites existing link';
 exception when serialization_failure then null; end;
 wrote:=public.cp_admin_assign_carrier_checked(parcel,driver1,null,profile,'draft');
 if wrote->>'carrier_user_id' is distinct from driver1::text or wrote->>'status' is distinct from 'draft'
  or jsonb_array_length(wrote->'events') is distinct from 0 then raise exception 'wrong stored association'; end if;
 if public.cp_get_parcel(parcel)->>'carrier_user_id' is distinct from driver1::text
  or public.cp_get_parcel(sibling)->>'carrier_user_id' is not null then raise exception 'not saved or widened to other parcel'; end if;
 begin
  perform public.cp_admin_assign_carrier_checked(parcel,driver1,null,profile,'draft'); raise exception 'stale assignment';
 exception when serialization_failure then null; end;
 perform set_config('request.jwt.claim.sub',driver1::text,true);
 if public.cp_get_parcel(parcel) is not null then raise exception 'driver accessed draft'; end if;
 perform set_config('request.jwt.claim.sub',owner::text,true);
 perform public.cp_advance_parcel(parcel,'draft',p_receipt_given=>true);
 perform public.cp_record_parcel_inspection(parcel,0,0,'accepted',null,null,null);
 perform public.cp_advance_parcel(parcel,'received');
 perform public.cp_advance_parcel(parcel,'labelled','Rayon A',p_scanned_id=>parcel);
 perform set_config('request.jwt.claim.sub',driver2::text,true);
 if public.cp_get_parcel(parcel) is not null then raise exception 'wrong driver can see parcel'; end if;
 perform set_config('request.jwt.claim.sub',driver1::text,true);
 if public.cp_get_parcel(parcel)->>'id' is distinct from parcel::text
  or public.cp_get_parcel(sibling) is not null then raise exception 'wrong stored visibility'; end if;
 if public.cp_advance_parcel(parcel,'stored',p_scanned_id=>parcel)->>'status' is distinct from 'collected' then
  raise exception 'right driver pickup rejected'; end if;
 perform set_config('request.jwt.claim.sub',owner::text,true);
 begin
  perform public.cp_admin_assign_carrier_checked(parcel,driver1,driver1,profile,'collected'); raise exception 'assignment after pickup';
 exception when invalid_parameter_value then if sqlerrm<>'assignment_unavailable' then raise; end if;
 end;
end $$;
reset role;
do $$ begin
 if (select count(*) from cp_private.admin_audit where action='assign_carrier' and actor_id='e7400000-0000-4000-8000-000000000001')<>1
 then raise exception 'unexpected audit count'; end if;
end $$;
rollback;
