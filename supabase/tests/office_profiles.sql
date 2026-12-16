begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('83000000-0000-4000-8000-00000000000'||g)::uuid,'office-fixture-'||g||'@example.invalid',clock_timestamp(),false from generate_series(1,6) g;
insert into cp_private.sites(id,name,kind,active) values
 ('84000000-0000-4000-8000-000000000001','Test agence A','agency',true),
 ('84000000-0000-4000-8000-000000000002','Test dépôt A','depot',true),
 ('84000000-0000-4000-8000-000000000003','Test ancienne agence','agency',false);
insert into cp_private.actors(user_id,operator_id,role,site_id,active) values
 ('83000000-0000-4000-8000-000000000003','TG-8303','agency','84000000-0000-4000-8000-000000000001',true),
 ('83000000-0000-4000-8000-000000000004','DP-8304','depot','84000000-0000-4000-8000-000000000002',true),
 ('83000000-0000-4000-8000-000000000005','TR-8305','carrier','84000000-0000-4000-8000-000000000001',false);
insert into cp_private.team_admins(user_id,role,active) values
 ('83000000-0000-4000-8000-000000000001','dev_admin',true),
 ('83000000-0000-4000-8000-000000000002','tata_admin',true),
 ('83000000-0000-4000-8000-000000000006','dev_admin',false);
set local role anon;
do $$
begin
 begin perform public.cp_office_profiles(); raise exception 'anonymous RPC allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"aal":"aal2"}',true);
do $$
declare a uuid:='84000000-0000-4000-8000-000000000001'; d uuid:='84000000-0000-4000-8000-000000000002'; r jsonb;
begin
 perform set_config('request.jwt.claim.sub','83000000-0000-4000-8000-000000000001',true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 begin perform public.cp_office_profiles(); raise exception 'admin list without MFA'; exception when insufficient_privilege then null; end;
 begin perform public.cp_set_office_profile(a,'','','','','',''); raise exception 'admin write without MFA'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 begin perform 1 from cp_private.office_profiles; raise exception 'direct read allowed'; exception when insufficient_privilege then null; end;
 r:=public.cp_set_office_profile(a,'42 rue Fictive','42000','Saint-Étienne','France','+33 4 00 00 00 00','agence@example.invalid');
 if r->>'city'<>'Saint-Étienne' or r->>'name'<>'Test agence A' then raise exception 'unexpected profile'; end if;
 if not exists (select from jsonb_array_elements(public.cp_office_profiles()) e where e->>'id'=d::text) then raise exception 'admin misses depot'; end if;
 if exists (select from jsonb_array_elements(public.cp_office_profiles()) e where e->>'name'='Test ancienne agence') then raise exception 'inactive exposed'; end if;
 begin perform public.cp_set_office_profile(a,'','','','','123','x'); raise exception 'bad contact accepted'; exception when invalid_parameter_value then null; end;
 perform set_config('request.jwt.claim.sub','83000000-0000-4000-8000-000000000002',true);
 r:=public.cp_set_office_profile(d,'','','Rabat','Maroc','+212 5 00 00 00 00','');
 if r->>'city'<>'Rabat' then raise exception 'Tata admin unable to edit'; end if;
 perform set_config('request.jwt.claim.sub','83000000-0000-4000-8000-000000000003',true);
 r:=public.cp_office_profiles();
 if jsonb_array_length(r)<>1 or r#>>'{0,id}'<>a::text then raise exception 'agency cross-site read'; end if;
 begin perform public.cp_set_office_profile(a,'','','','','',''); raise exception 'staff write'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','83000000-0000-4000-8000-000000000004',true);
 r:=public.cp_office_profiles();
 if jsonb_array_length(r)<>1 or r#>>'{0,id}'<>d::text then raise exception 'depot cross-site read'; end if;
 perform set_config('request.jwt.claim.sub','83000000-0000-4000-8000-000000000005',true);
 begin perform public.cp_office_profiles(); raise exception 'inactive operator read'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','83000000-0000-4000-8000-000000000006',true);
 begin perform public.cp_set_office_profile(a,'','','','','',''); raise exception 'revoked administrator write'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
 if (select count(*) from cp_private.admin_audit where resource='office_profiles')<>2 or exists(select from cp_private.admin_audit where resource='office_profiles' and details::text like '%@%') then raise exception 'Office audit missing or contains contact values'; end if;
end $$;
rollback;
