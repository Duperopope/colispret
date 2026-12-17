-- Synthetic accounts only; rollback includes the invitation audit.
begin;
insert into auth.users(id,email,email_confirmed_at,confirmation_sent_at,is_anonymous,is_sso_user)
 select ('79000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,
 'onboard-'||g||'@example.invalid',now(),now()-interval '1 minute',false,false from generate_series(1,20) g;
insert into cp_private.sites(id,name,kind) values ('79000000-0000-4000-8001-000000000001','Test équipe','both');
insert into cp_private.team_admins(user_id,role) values ('79000000-0000-4000-8000-000000000001','dev_admin');
set local role anon;
do $$
begin
 begin perform public.cp_activate_my_team(); raise exception 'anonymous'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$
declare dev uuid:='79000000-0000-4000-8000-000000000001'; bureau uuid:='79000000-0000-4000-8001-000000000001';
 role_name text; prefix text;
begin
 perform set_config('request.jwt.claim.sub',dev::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',dev,'aal','aal2')::text,true);
 for g in 2..18 loop
  role_name:=case g when 3 then 'carrier' when 4 then 'depot' else 'agency' end;
  prefix:=case g when 3 then 'TR-' when 4 then 'DP-' else 'TG-' end;
  perform public.cp_admin_invite_named('Onboard-'||g||'@example.invalid',prefix||(790000+g)::text,role_name,bureau,'Test','Nouveau');
 end loop;
 perform public.cp_admin_invite_owner_named('onboard-19@example.invalid','Test','Admin');
end $$;
reset role;
update auth.users set email_confirmed_at=null where email='onboard-5@example.invalid';
update auth.users set is_anonymous=true where email='onboard-6@example.invalid';
update auth.users set confirmation_sent_at=null where email='onboard-7@example.invalid';
update auth.users set banned_until=now()+interval '1 day' where email='onboard-8@example.invalid';
update auth.users set deleted_at=now() where email='onboard-9@example.invalid';
update auth.users set is_sso_user=true where email='onboard-10@example.invalid';
update cp_private.team_invites set expires_at=now()-interval '1 minute' where email='onboard-11@example.invalid';
update cp_private.team_invites set revoked_by=created_by,revoked_at=now() where email='onboard-12@example.invalid';
insert into cp_private.actors(user_id,operator_id,role,site_id,active) values
 ('79000000-0000-4000-8000-000000000013','TG-799913','agency','79000000-0000-4000-8001-000000000001',false);
insert into cp_private.team_admins(user_id,role,active) values ('79000000-0000-4000-8000-000000000014','tata_admin',false);
insert into auth.mfa_factors(id,user_id,factor_type,status,created_at,updated_at) values
 ('79000000-0000-4000-8002-000000000015','79000000-0000-4000-8000-000000000015','totp','verified',now(),now());
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('79000000-0000-4000-8000-000000000020','TG-790017','agency','79000000-0000-4000-8001-000000000001');
update cp_private.sites set active=false where id='79000000-0000-4000-8001-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub','79000000-0000-4000-8000-000000000018',true);
select set_config('request.jwt.claims','{"sub":"79000000-0000-4000-8000-000000000018","aal":"aal1","email":"onboard-18@example.invalid"}',true);
do $$ begin if public.cp_activate_my_team() then raise exception 'inactive office'; end if; end $$;
reset role;
update cp_private.sites set active=true where id='79000000-0000-4000-8001-000000000001';
update cp_private.team_admins set active=false where user_id='79000000-0000-4000-8000-000000000001';
set local role authenticated;
do $$ begin if public.cp_activate_my_team() then raise exception 'inactive issuer'; end if; end $$;
reset role;
update cp_private.team_admins set active=true where user_id='79000000-0000-4000-8000-000000000001';
update auth.users set email='other-account@example.invalid' where email='onboard-18@example.invalid';
set local role authenticated;
do $$
declare uid uuid; claims jsonb; actor jsonb; expected text;
begin
 for g in 1..20 loop
  uid:=('79000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid;
  claims:=jsonb_build_object('sub',uid,'aal','aal1','email',case when g=16 then 'stale@example.invalid' else 'ONBOARD-'||g||'@example.invalid' end);
  perform set_config('request.jwt.claim.sub',uid::text,true);
  perform set_config('request.jwt.claims',claims::text,true);
  if g in (2,3,4,15) then
   if g=15 then
    if public.cp_activate_my_team() then raise exception 'missing MFA'; end if;
    perform set_config('request.jwt.claims',(claims||'{"aal":"aal2"}'::jsonb)::text,true);
   end if;
   if public.cp_activate_my_team() is not true then raise exception 'missing activation %',g; end if;
   if public.cp_activate_my_team() then raise exception 'duplicate activation %',g; end if;
   actor:=public.cp_my_actor();
   expected:=case g when 3 then 'carrier' when 4 then 'depot' else 'agency' end;
   if actor->>'role' is distinct from expected or actor->>'user_id' is distinct from uid::text then raise exception 'incorrect role %',g; end if;
  elsif public.cp_activate_my_team() then raise exception 'unexpected activation %',g;
  end if;
 end loop;
end $$;
reset role;
do $$
begin
 if (select count(*) from cp_private.team_invites where email like 'onboard-%@example.invalid' and claimed_at is not null)<>4
 or (select count(*) from cp_private.actors where operator_id in ('TG-790002','TR-790003','DP-790004','TG-790015') and first_name='Test' and last_name='Nouveau')<>4
 or (select count(*) from cp_private.admin_audit a join cp_private.team_invites t on t.id=a.target_id where t.email like 'onboard-%@example.invalid' and a.actor_id=t.claimed_by and a.resource='team_invites' and a.details->>'claimed'='true')<>4
 or exists(select from cp_private.admin_invites where email='onboard-19@example.invalid' and claimed_at is not null)
 then raise exception 'names, access boundary, audit or duplicate changed'; end if;
end $$;
rollback;
