-- Fictive fixture only; rollback leaves no state.
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('c1000000-0000-4000-8000-00000000000'||g)::uuid,'admin-fictif-'||g||'@example.invalid',now(),false from generate_series(1,6) g;
insert into cp_private.sites(id,name,kind) values ('c2000000-0000-4000-8000-000000000001','Bureau fictif activation','both');
insert into cp_private.team_admins(user_id,role) values
 ('c1000000-0000-4000-8000-000000000001','dev_admin'),
 ('c1000000-0000-4000-8000-000000000002','tata_admin');
insert into cp_private.actors(user_id,operator_id,role,site_id,active) values
 ('c1000000-0000-4000-8000-000000000003','TR-991203','carrier','c2000000-0000-4000-8000-000000000001',true),
 ('c1000000-0000-4000-8000-000000000004','TG-991204','agency','c2000000-0000-4000-8000-000000000001',true),
 ('c1000000-0000-4000-8000-000000000006','TG-991206','agency','c2000000-0000-4000-8000-000000000001',true);

do $$
declare
 owner_uid constant text:='c1000000-0000-4000-8000-000000000001';
 tata_uid constant text:='c1000000-0000-4000-8000-000000000002';
 target_uid constant uuid:='c1000000-0000-4000-8000-000000000003';
 other_uid constant text:='c1000000-0000-4000-8000-000000000004';
 legacy_uid constant text:='c1000000-0000-4000-8000-000000000005';
 changed_uid constant uuid:='c1000000-0000-4000-8000-000000000006';
 prepared jsonb; legacy jsonb; pending_id uuid;
begin
 if has_function_privilege('anon','public.cp_activate_my_admin_invite()','execute') then raise exception 'anonymous activation'; end if;
 perform set_config('request.jwt.claim.sub',tata_uid,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 begin perform public.cp_admin_invite_owner_account(target_uid); raise exception 'tata admin can invite';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',owner_uid,true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 begin perform public.cp_admin_invite_owner_account(target_uid); raise exception 'owner invite without MFA';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 legacy:=public.cp_admin_invite_owner('admin-fictif-5@example.invalid');
 prepared:=public.cp_admin_invite_owner_account(target_uid);
 if prepared?'token' or prepared->>'email'<>'admin-fictif-3@example.invalid' then raise exception 'token or wrong email returned'; end if;
 if exists(select from cp_private.team_admins where user_id=target_uid) then raise exception 'immediate privilege escalation'; end if;
 if not public.cp_admin_revoke_owner(p_invite_id=>(prepared->>'id')::uuid) then raise exception 'pending revoke failed'; end if;

 perform set_config('request.jwt.claim.sub',target_uid::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal1","email":"admin-fictif-3@example.invalid"}',true);
 if public.cp_activate_my_admin_invite() then raise exception 'revoked activated'; end if;
 perform set_config('request.jwt.claim.sub',owner_uid,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 prepared:=public.cp_admin_invite_owner_account(target_uid);pending_id:=(prepared->>'id')::uuid;
 if not exists(select from jsonb_array_elements(public.cp_admin_team()->'admin_invites') x
    where x->>'id'=pending_id::text and x->>'target_user_id'=target_uid::text and not (x?'token_hash')) then raise exception 'bad audit/exposure'; end if;
 perform public.cp_admin_invite_owner_account(changed_uid);
 update auth.users set email='new-fictif@example.invalid' where id=changed_uid;

 perform set_config('request.jwt.claim.sub',changed_uid::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal1","email":"new-fictif@example.invalid"}',true);
 if public.cp_activate_my_admin_invite() then raise exception 'changed email accepted'; end if;
 perform set_config('request.jwt.claim.sub',other_uid,true);
 perform set_config('request.jwt.claims','{"aal":"aal1","email":"admin-fictif-3@example.invalid"}',true);
 if public.cp_activate_my_admin_invite() then raise exception 'wrong UUID accepted'; end if;
 perform set_config('request.jwt.claim.sub',legacy_uid,true);
 perform set_config('request.jwt.claims','{"aal":"aal1","email":"admin-fictif-5@example.invalid"}',true);
 if public.cp_activate_my_admin_invite() then raise exception 'legacy code silently converted'; end if;
 if not (legacy?'token') then raise exception 'lost legacy compatibility'; end if;
 perform set_config('request.jwt.claim.sub',target_uid::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal1","email":"wrong@example.invalid"}',true);
 if public.cp_activate_my_admin_invite() then raise exception 'JWT wrong email accepted'; end if;
 perform set_config('request.jwt.claims','{"aal":"aal1","email":"admin-fictif-3@example.invalid"}',true);
 if not public.cp_activate_my_admin_invite() or public.cp_activate_my_admin_invite() then raise exception 'activation or replay wrong'; end if;
 if public.cp_my_actor()->>'operator_id' is distinct from 'TR-991203' or public.cp_my_admin()->>'role' is distinct from 'tata_admin' then raise exception 'actor not preserved'; end if;
 begin perform public.cp_admin_team(); raise exception 'admin ops allowed before MFA';
 exception when insufficient_privilege then null; end;
 if not exists(select from cp_private.admin_audit where target_id=pending_id and actor_id=target_uid and details @> '{"claimed":true}') then raise exception 'activation audit missing'; end if;
 perform set_config('request.jwt.claim.sub',owner_uid,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 if not public.cp_admin_revoke_owner(p_user_id=>target_uid) then raise exception 'active revoke failed'; end if;
 perform set_config('request.jwt.claim.sub',target_uid::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal1","email":"admin-fictif-3@example.invalid"}',true);
 if public.cp_my_admin() is not null or public.cp_activate_my_admin_invite() then raise exception 'revoked role replayed'; end if;
 if public.cp_my_actor()->>'operator_id' is distinct from 'TR-991203' then raise exception 'revocation changed operational role'; end if;
end $$;
rollback;
