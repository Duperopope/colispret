-- Dedicated test database; run as owner after 001–008. Fixtures roll back.
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('80000000-0000-4000-8000-00000000000'||g)::uuid,
       'cp-owner-test-'||g||'@example.invalid',clock_timestamp(),false
from generate_series(1,5) g;
insert into cp_private.sites(id,name,kind) values
 ('81000000-0000-4000-8000-000000000001','Test équipe France','agency'),
 ('81000000-0000-4000-8000-000000000002','Test équipe Maroc','depot');
insert into cp_private.team_admins(user_id,role) values
 ('80000000-0000-4000-8000-000000000001','dev_admin'),
 ('80000000-0000-4000-8000-000000000002','tata_admin');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('80000000-0000-4000-8000-000000000003','TR-8003','carrier','81000000-0000-4000-8000-000000000001'),
 ('80000000-0000-4000-8000-000000000005','TG-8005','agency','81000000-0000-4000-8000-000000000001');
set local role authenticated;
do $$
declare
  owner_id uuid:='80000000-0000-4000-8000-000000000001';
  admin_id uuid:='80000000-0000-4000-8000-000000000002';
  carrier_id uuid:='80000000-0000-4000-8000-000000000003';
  outsider uuid:='80000000-0000-4000-8000-000000000004';
  employee uuid:='80000000-0000-4000-8000-000000000005';
  france uuid:='81000000-0000-4000-8000-000000000001';
  maroc uuid:='81000000-0000-4000-8000-000000000002';
  i jsonb; t text; result jsonb;
begin
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'aal','aal2')::text,true);
  if public.cp_admin_add_site('Test agence 2','agency')->>'kind' is distinct from 'agency' then raise exception 'owner cannot add office'; end if;
  if public.cp_admin_team()#>>'{admins,0,role}' is distinct from 'dev_admin' then raise exception 'owner cannot list admins'; end if;
  begin perform public.cp_list_parcels(); raise exception 'owner automatically granted a parcel role'; exception when insufficient_privilege then null; end;
  begin perform public.cp_admin_revoke_owner(p_user_id=>owner_id); raise exception 'owner was removed'; exception when insufficient_privilege then null; end;
  i:=public.cp_admin_invite_owner('cp-owner-test-5@example.invalid');
  t:=i->>'token';
  if t is null or public.cp_admin_team()::text like '%'||t||'%' then raise exception 'secret missing or leaked'; end if;
  if not public.cp_admin_update_operator(carrier_id,'DP-8003','depot',maroc,true) then raise exception 'owner cannot edit operator'; end if;
  if not exists(select from jsonb_array_elements(public.cp_admin_team()->'audit') a
     where a->>'actor_id'=owner_id::text and a->>'resource'='actors' and a#>>'{details,role}'='depot') then raise exception 'operator edit not audited'; end if;

  perform set_config('request.jwt.claim.sub',admin_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin_id,'aal','aal2')::text,true);
  begin perform public.cp_admin_invite_owner('cp-owner-test-4@example.invalid'); raise exception 'Tata admin elevated another admin'; exception when insufficient_privilege then null; end;
  begin perform public.cp_admin_revoke_owner(p_user_id=>owner_id); raise exception 'Tata admin tried to revoke owner'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub',outsider::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',outsider,'aal','aal2')::text,true);
  begin perform public.cp_claim_invite(t); raise exception 'other mailbox accepted'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub',employee::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',employee,'aal','aal2')::text,true);
  result:=public.cp_claim_invite(t);
  if result->>'role' is distinct from 'tata_admin' or public.cp_my_actor()->>'role' is distinct from 'agency'
     or public.cp_my_admin()->>'role' is distinct from 'tata_admin' then
    raise exception 'admin enrollment did not preserve operator role'; end if;
  begin perform public.cp_claim_invite(t); raise exception 'admin invite reused'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub',owner_id::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',owner_id,'aal','aal2')::text,true);
  if not public.cp_admin_revoke_owner(p_user_id=>employee) then raise exception 'owner cannot revoke admin'; end if;
  perform set_config('request.jwt.claim.sub',employee::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',employee,'aal','aal2')::text,true);
  if public.cp_my_admin() is not null or public.cp_my_actor()->>'role' is distinct from 'agency' then raise exception 'admin removal did not preserve operator'; end if;
end $$;
reset role;
rollback;
