-- Run as database owner in a dedicated test database, after migrations 001–003.
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('30000000-0000-4000-8000-00000000000'||g)::uuid,
       'cp-test-'||g||'@example.invalid',
       case when g=5 then null else clock_timestamp() end,false
from generate_series(1,6) g;
insert into cp_private.sites(id,name,kind) values
 ('40000000-0000-4000-8000-000000000001','Test équipe France','agency'),
 ('40000000-0000-4000-8000-000000000002','Test équipe Maroc','depot');
insert into cp_private.team_admins(user_id,role) values
 ('30000000-0000-4000-8000-000000000001','tata_admin'),
 ('30000000-0000-4000-8000-000000000002','dev_admin');

set local role anon;
do $$
begin
 begin perform public.cp_admin_team(); raise exception 'anonymous team access'; exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
do $$
declare
  admin uuid:='30000000-0000-4000-8000-000000000001';
  dev uuid:='30000000-0000-4000-8000-000000000002';
  matching_user uuid:='30000000-0000-4000-8000-000000000003';
  other uuid:='30000000-0000-4000-8000-000000000004';
  unverified uuid:='30000000-0000-4000-8000-000000000005';
  france uuid:='40000000-0000-4000-8000-000000000001';
  maroc uuid:='40000000-0000-4000-8000-000000000002';
  employee jsonb; unverified_invite jsonb; revoked_invite jsonb; staff jsonb; t text;
begin
  perform set_config('request.jwt.claim.sub',dev::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',dev,'aal','aal1')::text,true);
  if public.cp_my_admin()->>'role' is distinct from 'dev_admin' then raise exception 'missing technical role'; end if;
  begin perform public.cp_admin_add_site('Unauthorized office','depot'); raise exception 'AAL1 admin can add sites'; exception when insufficient_privilege then null; end;
  begin perform public.cp_admin_team(); raise exception 'AAL1 admin can read team PII'; exception when insufficient_privilege then null; end;
  begin perform public.cp_admin_invite('cp-test-6@example.invalid','TG-7006','agency',france);
    raise exception 'AAL1 admin can invite'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claims',jsonb_build_object('sub',dev,'aal','aal2')::text,true);
  if public.cp_admin_health()->>'status' is distinct from 'ok' then raise exception 'AAL2 admin health not available'; end if;
  begin perform public.cp_list_parcels(); raise exception 'technical admin can read parcel PII'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub',admin::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'aal','aal2')::text,true);
  if public.cp_my_admin()->>'role' is distinct from 'tata_admin' then raise exception 'Tata role missing'; end if;
  if public.cp_admin_add_site('Casablanca, Maroc','depot')->>'kind' is distinct from 'depot' then
      raise exception 'Tata admin could not create the office'; end if;
  begin perform public.cp_admin_add_site(' casablanca, Maroc ','depot'); raise exception 'duplicate office accepted'; exception when unique_violation then null; end;
  begin perform public.cp_admin_invite('cp-test-3@example.invalid','DP-7003','depot',france);
    raise exception 'wrong site kind accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.cp_admin_invite('cp-test-3@example.invalid','DP-7003','tata_admin',maroc);
    raise exception 'admin enrollment allowed'; exception when invalid_parameter_value then null; end;
  begin perform public.cp_admin_invite('cp-test-2@example.invalid','TG-7002','agency',france);
    raise exception 'dev enrolled for parcel data'; exception when unique_violation then null; end;
  begin perform public.cp_admin_revoke(p_user_id=>admin); raise exception 'admin revoked own staff role'; exception when insufficient_privilege then null; end;

  employee:=public.cp_admin_invite(' CP-TEST-3@example.invalid ','DP-7003','depot',maroc);
  t:=employee->>'token';
  if t is null or t !~ '^[a-f0-9]{64}$' or public.cp_admin_team()::text like '%'||t||'%'
    or public.cp_admin_team()->'invites'->0 ? 'token_hash' then raise exception 'secret missing or leaked'; end if;
  begin perform public.cp_admin_invite('cp-test-3@example.invalid','DP-7008','depot',maroc);
    raise exception 'duplicate email invited'; exception when unique_violation then null; end;
  unverified_invite:=public.cp_admin_invite('cp-test-5@example.invalid','TG-7005','agency',france);
  revoked_invite:=public.cp_admin_invite('cp-test-4@example.invalid','TR-7004','carrier',france);
  if not public.cp_admin_revoke(p_invite_id=>(revoked_invite->>'id')::uuid) then raise exception 'revoke failed'; end if;

  perform set_config('request.jwt.claim.sub',other::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',other,'aal','aal2')::text,true);
  begin perform public.cp_claim_invite(t); raise exception 'wrong mailbox accepted'; exception when insufficient_privilege then null; end;
  begin perform public.cp_claim_invite(revoked_invite->>'token'); raise exception 'revoked token accepted'; exception when insufficient_privilege then null; end;
  begin perform public.cp_admin_team(); raise exception 'external account can read team'; exception when insufficient_privilege then null; end;
  begin perform * from cp_private.team_invites; raise exception 'private invite read opened'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',unverified::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',unverified,'aal','aal2')::text,true);
  begin perform public.cp_claim_invite(unverified_invite->>'token'); raise exception 'unverified mailbox accepted'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub',matching_user::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',matching_user,'aal','aal2')::text,true);
  staff:=public.cp_claim_invite(t);
  if staff->>'role' is distinct from 'depot' or staff->>'operator_id' is distinct from 'DP-7003'
    or public.cp_my_actor()->>'site_id' is distinct from maroc::text then raise exception 'wrong privilege or site'; end if;
  if public.cp_my_admin() is not null then raise exception 'staff got admin privilege'; end if;
  begin perform public.cp_claim_invite(t); raise exception 'token reused'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub',admin::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'aal','aal2')::text,true);
  if not public.cp_admin_revoke(p_user_id=>matching_user) then raise exception 'staff revoke failed'; end if;
  perform set_config('request.jwt.claim.sub',matching_user::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',matching_user,'aal','aal2')::text,true);
  if public.cp_my_actor() is not null then raise exception 'disabled staff still active'; end if;
  begin perform public.cp_list_parcels(); raise exception 'existing session can read after revoke'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
