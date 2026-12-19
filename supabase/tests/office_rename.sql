-- Fictive fixtures; changes rolled back.
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
 ('d1000000-0000-4000-8000-000000000001','office-rename-admin@example.invalid',now(),false),
 ('d1000000-0000-4000-8000-000000000002','office-rename-agent@example.invalid',now(),false),
 ('d1000000-0000-4000-8000-000000000003','office-rename-driver@example.invalid',now(),false);
insert into cp_private.sites(id,name,kind) values
 ('d2000000-0000-4000-8000-000000000001','Test renom bureau Lyon','both'),
 ('d2000000-0000-4000-8000-000000000002','Test renom bureau Rabat','depot');
insert into cp_private.team_admins(user_id,role) values
 ('d1000000-0000-4000-8000-000000000001','tata_admin');
insert into cp_private.actors(user_id,operator_id,role,site_id,active) values
 ('d1000000-0000-4000-8000-000000000002','TG-991808','agency','d2000000-0000-4000-8000-000000000001',true),
 ('d1000000-0000-4000-8000-000000000003','TR-991809','carrier','d2000000-0000-4000-8000-000000000001',true);
insert into cp_private.parcels(id,creator_id,origin_site_id,depot_site_id,carrier_user_id,stage,data)
values ('d3000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000002',
 'd2000000-0000-4000-8000-000000000001','d2000000-0000-4000-8000-000000000002','d1000000-0000-4000-8000-000000000003',0,'{}');
do $$
declare s constant uuid:='d2000000-0000-4000-8000-000000000001';
 a constant text:='d1000000-0000-4000-8000-000000000001'; initial constant text:='Test renom bureau Lyon';
 renamed constant text:='Test renom bureau Lyon Sud'; before_audit bigint; result jsonb;
begin
 if has_function_privilege('anon','public.cp_admin_rename_site(uuid,text,text)','execute') or
   not has_function_privilege('authenticated','public.cp_admin_rename_site(uuid,text,text)','execute') then
  raise exception 'unexpected RPC grants'; end if;
 select count(*) into before_audit from cp_private.admin_audit where resource='sites' and target_id=s;
 perform set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000002',true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 begin perform public.cp_admin_rename_site(s,initial,renamed); raise exception 'agent rename allowed';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',a,true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 begin perform public.cp_admin_rename_site(s,initial,renamed); raise exception 'AAL1 rename allowed';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 begin perform public.cp_admin_rename_site(s,initial,' '); raise exception 'blank rename allowed';
 exception when invalid_parameter_value then if sqlerrm<>'CP_SITE_INVALID_NAME' then raise; end if; end;
 begin perform public.cp_admin_rename_site(s,initial,' test renom bureau rabat '); raise exception 'duplicate rename allowed';
 exception when unique_violation then if sqlerrm<>'CP_SITE_NAME_CONFLICT' then raise; end if; end;
 result:=public.cp_admin_rename_site(s,initial,'  '||renamed||' ');
 if result->>'id'<>s::text or result->>'name'<>renamed or result->>'kind'<>'both' or result->>'active'<>'true' then
  raise exception 'wrong result: %',result; end if;
 begin perform public.cp_admin_rename_site(s,initial,'Test stale conflict'); raise exception 'stale rename allowed';
 exception when sqlstate '55000' then if sqlerrm<>'CP_SITE_RENAME_CONFLICT' then raise; end if; end;
 perform public.cp_admin_rename_site(s,renamed,renamed);
 if (select count(*) from cp_private.admin_audit where resource='sites' and target_id=s)<>before_audit+1 or
   not exists(select from cp_private.admin_audit where resource='sites' and target_id=s and actor_id=a::uuid and action='update') then
  raise exception 'rename audit missing or wrong'; end if;
 if not exists(select from cp_private.actors where operator_id='TG-991808' and site_id=s and active) or
   not exists(select from cp_private.parcels where id='d3000000-0000-4000-8000-000000000001' and origin_site_id=s and stage=0) then
  raise exception 'office history/assignment modified'; end if;
end $$;
rollback;
