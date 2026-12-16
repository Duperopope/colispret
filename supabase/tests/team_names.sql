begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('85000000-0000-4000-8000-00000000000'||g)::uuid,'test-name-'||g||'@example.invalid',clock_timestamp(),false from generate_series(1,3) g;
insert into cp_private.sites(id,name,kind) values ('86000000-0000-4000-8000-000000000001','Test names','both');
insert into cp_private.team_admins(user_id,role) values ('85000000-0000-4000-8000-000000000001','dev_admin');
set local role anon;
do $$
begin
 begin perform public.cp_admin_invite_named('test','TR-6001','carrier',null,'Test','Nom'); raise exception 'anonymous'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$
declare dev uuid:='85000000-0000-4000-8000-000000000001'; driver uuid:='85000000-0000-4000-8000-000000000002';
 manager uuid:='85000000-0000-4000-8000-000000000003'; office uuid:='86000000-0000-4000-8000-000000000001';
 staff jsonb; owner_code jsonb; team jsonb;
begin
 perform set_config('request.jwt.claim.sub',dev::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',dev,'aal','aal1')::text,true);
 begin perform public.cp_admin_invite_named('test-name-2@example.invalid','TR-6001','carrier',office,'Test','Nom'); raise exception 'AAL1'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',dev,'aal','aal2')::text,true);
 begin perform public.cp_admin_invite_named('test-name-2@example.invalid','TR-6001','carrier',office,'Test','  '); raise exception 'blank'; exception when invalid_parameter_value then null; end;
 staff:=public.cp_admin_invite_named('test-name-2@example.invalid','TR-6001','carrier',office,' Test ','El Exemple');
 owner_code:=public.cp_admin_invite_owner_named('test-name-3@example.invalid','Marie','Inspectrice');
 team:=public.cp_admin_team();
 if not (team->'invites' @> jsonb_build_array(jsonb_build_object('id',staff->>'id','first_name','Test'))) or not (team->'admin_invites' @> jsonb_build_array(jsonb_build_object('id',owner_code->>'id','last_name','Inspectrice')))
   or team::text like '%'||(staff->>'token')||'%' or team::text like '%'||(owner_code->>'token')||'%' then raise exception 'invite names or token leak'; end if;
 perform set_config('request.jwt.claim.sub',driver::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',driver,'aal','aal1')::text,true);
 perform public.cp_claim_invite(staff->>'token');
 begin perform public.cp_admin_update_operator_named(driver,'TR-6001','carrier',office,true,'Test','Autre'); raise exception 'self-edit'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',manager::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',manager,'aal','aal2')::text,true);
 perform public.cp_claim_invite(owner_code->>'token');
 team:=public.cp_admin_team();
 if not (team->'operators' @> jsonb_build_array(jsonb_build_object('user_id',driver,'last_name','El Exemple'))) or team->'admins' <> '[]'::jsonb then raise exception 'operator claim or privacy'; end if;
 begin perform public.cp_admin_invite_owner_named('staff@example.invalid','Test','Nom'); raise exception 'privilege'; exception when insufficient_privilege then null; end;
 if not public.cp_admin_update_operator_named(driver,'TR-6001','carrier',office,true,'Test','Modifié') then raise exception 'update failed'; end if;
 perform set_config('request.jwt.claim.sub',dev::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',dev,'aal','aal2')::text,true);
 team:=public.cp_admin_team();
 if not (team->'operators' @> jsonb_build_array(jsonb_build_object('user_id',driver,'last_name','Modifié'))) or not (team->'admins' @> jsonb_build_array(jsonb_build_object('user_id',manager,'first_name','Marie','last_name','Inspectrice'))) then raise exception 'admin names'; end if;
end $$;
rollback;
