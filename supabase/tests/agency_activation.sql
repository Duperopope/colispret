begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
 ('20000000-0000-4000-8000-000000000001','approved@example.invalid',now(),false),
 ('20000000-0000-4000-8000-000000000002','outsider@example.invalid',now(),false),
 ('20000000-0000-4000-8000-000000000003','unconfirmed@example.invalid',null,false);
insert into cp_private.sites(id,name,kind) values ('30000000-0000-4000-8000-000000000001','Test agence activation','agency');
insert into cp_private.agency_invitations(email,site_id,operator_id) values
 ('approved@example.invalid','30000000-0000-4000-8000-000000000001','TG-9901'),
 ('unconfirmed@example.invalid','30000000-0000-4000-8000-000000000001','TG-9902');
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000002',true);
  if public.cp_activate_my_agency() then raise exception 'Outsider granted membership'; end if;
  perform set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000003',true);
  if public.cp_activate_my_agency() then raise exception 'Unverified email activated'; end if;
  perform set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',true);
  if not public.cp_activate_my_agency() then raise exception 'Allowlisted activation failed'; end if;
  if public.cp_my_actor()->>'operator_id' is distinct from 'TG-9901' then raise exception 'Incorrect actor'; end if;
  if public.cp_activate_my_agency() then raise exception 'Invitation reusable'; end if;
end $$;
reset role;
rollback;
