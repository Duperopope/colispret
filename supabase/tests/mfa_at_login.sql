-- Fictitious accounts, two assurance levels, no permanent changes.
begin;
insert into auth.users(id,email,email_confirmed_at) values
 ('d3800000-0000-4000-8000-000000000001','enrolled-mfa@example.invalid',now()),
 ('d3800000-0000-4000-8000-000000000002','unenrolled-mfa@example.invalid',now());
insert into cp_private.sites(id,name,kind) values ('d3800000-0000-4000-8000-000000000003','Fixture MFA','agency');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('d3800000-0000-4000-8000-000000000001','TG-1736851','agency','d3800000-0000-4000-8000-000000000003'),
 ('d3800000-0000-4000-8000-000000000002','TG-1736852','agency','d3800000-0000-4000-8000-000000000003');
insert into cp_private.team_admins(user_id,role) values
 ('d3800000-0000-4000-8000-000000000001','tata_admin'),
 ('d3800000-0000-4000-8000-000000000002','tata_admin');
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values
 ('d3800000-0000-4000-8000-000000000004','d3800000-0000-4000-8000-000000000001','totp','verified',now(),now()),
 ('d3800000-0000-4000-8000-000000000005','d3800000-0000-4000-8000-000000000002','totp','unverified',now(),now());

set local role authenticated;
do $$
begin
 perform set_config('request.jwt.claim.sub','d3800000-0000-4000-8000-000000000001',true);
 perform set_config('request.jwt.claims','{"sub":"d3800000-0000-4000-8000-000000000001","aal":"aal1"}',true);
 if public.cp_my_admin() is not null or public.cp_my_actor() is not null then raise exception 'Role before MFA'; end if;
 begin perform public.cp_page_parcels(); raise exception 'Parcels before MFA'; exception when insufficient_privilege then null; end;
 begin perform public.cp_search_contacts('customer'); raise exception 'Customers before MFA'; exception when insufficient_privilege then null; end;
 begin perform public.cp_admin_team(); raise exception 'Administration before MFA'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"sub":"d3800000-0000-4000-8000-000000000001","aal":"aal2"}',true);
 if public.cp_my_admin()->>'role' is distinct from 'tata_admin' or public.cp_my_actor()->>'role' is distinct from 'agency' then
   raise exception 'Access missing after MFA';
 end if;
 perform public.cp_page_parcels(); perform public.cp_admin_team();
 perform set_config('request.jwt.claim.sub','d3800000-0000-4000-8000-000000000002',true);
 perform set_config('request.jwt.claims','{"sub":"d3800000-0000-4000-8000-000000000002","aal":"aal1"}',true);
 if public.cp_my_actor()->>'role' is distinct from 'agency' then raise exception 'Unfinished MFA blocks onboarding'; end if;
 begin perform public.cp_admin_team(); raise exception 'Unenrolled administration open'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
