begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
 ('50000000-0000-4000-8000-000000000001','dev-approved@example.invalid',now(),false),
 ('50000000-0000-4000-8000-000000000002','outsider@example.invalid',now(),false),
 ('50000000-0000-4000-8000-000000000003','unconfirmed-admin@example.invalid',null,false);
insert into cp_private.admin_bootstrap(email,role) values
 ('dev-approved@example.invalid','dev_admin'),('unconfirmed-admin@example.invalid','tata_admin');
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000002',true);
  perform set_config('request.jwt.claims','{"sub":"50000000-0000-4000-8000-000000000002"}',true);
  if public.cp_activate_my_admin() then raise exception 'Outsider received admin role'; end if;
  perform set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000003',true);
  perform set_config('request.jwt.claims','{"sub":"50000000-0000-4000-8000-000000000003"}',true);
  if public.cp_activate_my_admin() then raise exception 'Unverified user received admin role'; end if;
  perform set_config('request.jwt.claim.sub','50000000-0000-4000-8000-000000000001',true);
  perform set_config('request.jwt.claims','{"sub":"50000000-0000-4000-8000-000000000001"}',true);
  if not public.cp_activate_my_admin() then raise exception 'Verified developer activation failed'; end if;
  if public.cp_my_admin()->>'role' is distinct from 'dev_admin' then raise exception 'Unexpected admin role'; end if;
  begin perform public.cp_admin_team(); raise exception 'AAL1 admin read team list'; exception when insufficient_privilege then null; end;
  begin perform public.cp_list_parcels(); raise exception 'Developer read parcel data'; exception when insufficient_privilege then null; end;
  if public.cp_activate_my_admin() then raise exception 'Admin enrollment reusable'; end if;
end $$;
reset role;
rollback;
