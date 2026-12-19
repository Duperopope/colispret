begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('a1000000-0000-4000-8000-00000000000'||g)::uuid,'fleet-'||g||'@example.invalid',now(),false from generate_series(1,3) g;
insert into cp_private.sites(id,name,kind) values ('a2000000-0000-4000-8000-000000000001','Test départ flotte','both');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('a1000000-0000-4000-8000-000000000001','TG-880001','agency','a2000000-0000-4000-8000-000000000001'),
 ('a1000000-0000-4000-8000-000000000002','TG-880002','agency','a2000000-0000-4000-8000-000000000001'),
 ('a1000000-0000-4000-8000-000000000003','TR-880003','carrier','a2000000-0000-4000-8000-000000000001');
insert into cp_private.team_admins(user_id,role) values('a1000000-0000-4000-8000-000000000001','dev_admin');
insert into cp_private.transport_profiles(id,site_id,first_name,last_name,company,phone,carrier_user_id) values
 ('a3000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001','Unused','Profile','','',null),
 ('a3000000-0000-4000-8000-000000000002','a2000000-0000-4000-8000-000000000001','Open','Profile','','',null),
 ('a3000000-0000-4000-8000-000000000003','a2000000-0000-4000-8000-000000000001','Linked','Profile','','','a1000000-0000-4000-8000-000000000003'),
 ('a3000000-0000-4000-8000-000000000004','a2000000-0000-4000-8000-000000000001','Finished','Profile','','',null);
insert into cp_private.transport_vehicles(id,site_id,profile_id,identifier,label) values
 ('a4000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001','a3000000-0000-4000-8000-000000000001','UNUSED-01','Fourgon');
insert into cp_private.parcels(id,creator_id,origin_site_id,depot_site_id,carrier_user_id,stage,data,transport_profile_id,transport_snapshot) values
 ('a5000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000002','a2000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001',null,2,'{}','a3000000-0000-4000-8000-000000000002','{"company":"open"}'),
 ('a5000000-0000-4000-8000-000000000002','a1000000-0000-4000-8000-000000000002','a2000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000003',7,'{}','a3000000-0000-4000-8000-000000000004','{"company":"historical"}');
set local role authenticated;
do $$
declare
 site constant uuid:='a2000000-0000-4000-8000-000000000001';
 blank constant uuid:='a3000000-0000-4000-8000-000000000001';
 opened constant uuid:='a3000000-0000-4000-8000-000000000002';
 linked constant uuid:='a3000000-0000-4000-8000-000000000003';
 finished constant uuid:='a3000000-0000-4000-8000-000000000004';
 view_before jsonb; out jsonb;
begin
 perform set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000002',true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 begin perform public.cp_admin_transport_profile_lifecycle(blank,site,'delete_unused',true); raise exception 'staff delete'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000001',true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 begin perform public.cp_admin_transport_profile_lifecycle(blank,site,'delete_unused',true); raise exception 'without MFA'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 begin perform public.cp_admin_transport_profile_lifecycle(opened,site,'archive',true); raise exception 'busy archive'; exception when object_not_in_prerequisite_state then if sqlerrm<>'CP_TRANSPORT_IN_USE' then raise; end if; end;
 begin perform public.cp_admin_transport_profile_lifecycle(linked,site,'delete_unused',true); raise exception 'linked deletion'; exception when object_not_in_prerequisite_state then if sqlerrm<>'CP_TRANSPORT_LINKED' then raise; end if; end;
 view_before:=public.cp_get_parcel('a5000000-0000-4000-8000-000000000002');
 out:=public.cp_admin_transport_profile_lifecycle(finished,site,'archive',true);
 if out->>'action'<>'archive' then raise exception 'archive no ack'; end if;
 if public.cp_get_parcel('a5000000-0000-4000-8000-000000000002') is distinct from view_before then raise exception 'historical parcel modified'; end if;
 if public.cp_dispatch_options()::text like '%'||finished::text||'%' then raise exception 'archived in dispatch'; end if;
 if jsonb_array_length(public.cp_transport_directory(site)->'archived_profiles')<>1 then raise exception 'no archived list'; end if;
 begin perform public.cp_admin_transport_profile_lifecycle(finished,site,'restore',true); raise exception 'stale restore'; exception when serialization_failure then null; end;
 begin perform public.cp_admin_transport_profile_lifecycle(finished,site,'delete_unused',false); raise exception 'historical deletion'; exception when object_not_in_prerequisite_state then null; end;
 perform public.cp_admin_transport_profile_lifecycle(finished,site,'restore',false);
 if jsonb_array_length(public.cp_transport_directory(site)->'archived_profiles')<>0 then raise exception 'still archived'; end if;
 perform public.cp_admin_transport_profile_lifecycle(blank,site,'delete_unused',true);
 if public.cp_dispatch_options()::text like '%'||blank::text||'%' then raise exception 'unused profile still present'; end if;
end $$;
reset role;
do $$begin
 if exists(select from cp_private.transport_vehicles where identifier='UNUSED-01') then raise exception 'unused vehicle still present'; end if;
 if not exists(select from cp_private.admin_audit where action='delete_unused' and target_id='a3000000-0000-4000-8000-000000000001') then raise exception 'delete missing audit'; end if;
end$$;
rollback;
