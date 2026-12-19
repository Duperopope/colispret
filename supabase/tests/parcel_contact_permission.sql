begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('e6200000-0000-4000-8000-00000000000'||g)::uuid,'parcel-grant-'||g||'@example.invalid',now(),false from generate_series(1,6) g;
insert into cp_private.sites(id,name,kind) values
 ('e6300000-0000-4000-8000-000000000001','Agence test permission','both'),
 ('e6300000-0000-4000-8000-000000000002','Bureau externe permission','both');
insert into cp_private.actors(user_id,operator_id,role,site_id)
select ('e6200000-0000-4000-8000-00000000000'||g)::uuid,
 case when g=4 then 'TR-9906' when g=5 then 'DP-9907' else 'TG-99'||(g+20)::text end,
 case when g=4 then 'carrier' when g=5 then 'depot' else 'agency' end,
 (case when g=6 then 'e6300000-0000-4000-8000-000000000002' else 'e6300000-0000-4000-8000-000000000001' end)::uuid
 from generate_series(2,6) g;
insert into cp_private.team_admins(user_id,role) values
 ('e6200000-0000-4000-8000-000000000001','dev_admin'),
 ('e6200000-0000-4000-8000-000000000003','tata_admin');
set local role anon;
do $$ begin
 begin perform public.cp_my_parcel_permissions(); raise exception 'anon'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$
declare
 owner constant uuid:='e6200000-0000-4000-8000-000000000001';
 staff constant uuid:='e6200000-0000-4000-8000-000000000002';
 tata constant uuid:='e6200000-0000-4000-8000-000000000003';
 driver constant uuid:='e6200000-0000-4000-8000-000000000004';
 depot constant uuid:='e6200000-0000-4000-8000-000000000005';
 foreign_staff constant uuid:='e6200000-0000-4000-8000-000000000006';
 site constant uuid:='e6300000-0000-4000-8000-000000000001';
 other_site constant uuid:='e6300000-0000-4000-8000-000000000002';
 who uuid;
begin
 perform set_config('request.jwt.claim.sub',staff::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 if public.cp_my_parcel_permissions() is distinct from '{"correct_contacts":false}'::jsonb then raise exception 'default grant'; end if;
 begin
  perform public.cp_admin_set_parcel_contact_permission(staff,site,true,false); raise exception 'self-grant';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',owner::text,true);
 begin
  perform public.cp_admin_set_parcel_contact_permission(staff,site,true,false); raise exception 'MFA bypass';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 foreach who in array array[driver,depot,tata] loop
  begin
   perform public.cp_admin_set_parcel_contact_permission(who,site,true,false); raise exception 'bad target';
  exception when insufficient_privilege then null; end;
 end loop;
 begin
  perform public.cp_admin_set_parcel_contact_permission(staff,other_site,true,false); raise exception 'wrong site';
 exception when serialization_failure then null; end;
 perform set_config('request.jwt.claim.sub',tata::text,true);
 begin
  perform public.cp_admin_set_parcel_contact_permission(foreign_staff,other_site,true,false); raise exception 'foreign Tata grant';
 exception when insufficient_privilege then null; end;
 perform public.cp_admin_set_parcel_contact_permission(staff,site,true,false);
 if public.cp_admin_parcel_contact_permission(staff)->>'correct_contacts' <> 'true' then raise exception 'grant not visible'; end if;
 begin
  perform public.cp_admin_set_parcel_contact_permission(staff,site,false,false); raise exception 'stale grant overwrite';
 exception when serialization_failure then null; end;
 perform set_config('request.jwt.claim.sub',staff::text,true);
 if public.cp_my_parcel_permissions() is distinct from '{"correct_contacts":true}'::jsonb then raise exception 'grant not usable'; end if;
 perform set_config('request.jwt.claim.sub',owner::text,true);
 perform public.cp_admin_set_parcel_contact_permission(staff,site,false,true);
 perform set_config('request.jwt.claim.sub',staff::text,true);
 if public.cp_my_parcel_permissions() is distinct from '{"correct_contacts":false}'::jsonb then raise exception 'revoke not enforced'; end if;
 perform set_config('request.jwt.claim.sub',owner::text,true);
 perform public.cp_admin_set_parcel_contact_permission(staff,site,true,false);
end $$;
reset role;
do $$
declare staff constant uuid:='e6200000-0000-4000-8000-000000000002';
begin
 perform set_config('request.jwt.claim.sub',staff::text,true);
 if cp_private.can_correct_parcel_contacts('e6300000-0000-4000-8000-000000000002') then raise exception 'foreign access'; end if;
 update cp_private.actors set active=false where user_id=staff;
 update cp_private.actors set active=true where user_id=staff;
 if public.cp_my_parcel_permissions() is distinct from '{"correct_contacts":false}'::jsonb then raise exception 'reactivation revived grant'; end if;
 if (select count(*) from cp_private.admin_audit where resource='parcel_contact_grants' and target_id=staff)<>4 then raise exception 'wrong audit count'; end if;
end $$;
rollback;
