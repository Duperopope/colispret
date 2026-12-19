-- Dedicated disposable database; fixture activity is rolled back.
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('40000000-0000-4000-8000-00000000000'||g)::uuid,
 'tariff-test-'||g||'@example.invalid',clock_timestamp(),false from generate_series(1,5) g;
insert into cp_private.sites(id,name,kind,active) values
 ('41000000-0000-4000-8000-000000000001','Test France A','agency',true),
 ('41000000-0000-4000-8000-000000000002','Test France B','both',true);
insert into cp_private.team_admins(user_id,role) values('40000000-0000-4000-8000-000000000001','dev_admin');
insert into cp_private.actors(user_id,operator_id,role,site_id,active) values
 ('40000000-0000-4000-8000-000000000002','TG-4002','agency','41000000-0000-4000-8000-000000000001',true),
 ('40000000-0000-4000-8000-000000000003','TG-4003','agency','41000000-0000-4000-8000-000000000001',true),
 ('40000000-0000-4000-8000-000000000004','TG-4004','agency','41000000-0000-4000-8000-000000000002',true);
set local role authenticated;
do $$
declare admin uuid:='40000000-0000-4000-8000-000000000001';
 agent uuid:='40000000-0000-4000-8000-000000000002';
 colleague uuid:='40000000-0000-4000-8000-000000000003';
 other uuid:='40000000-0000-4000-8000-000000000004';
 a uuid:='41000000-0000-4000-8000-000000000001';
 b uuid:='41000000-0000-4000-8000-000000000002';
 first_rule jsonb; mine jsonb; r jsonb;
begin
 perform set_config('request.jwt.claim.sub',admin::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'aal','aal1')::text,true);
 begin perform public.cp_pricing_admin_list(a); raise exception 'admin MFA bypass'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',admin,'aal','aal2')::text,true);
 begin perform public.cp_pricing_admin_save(a,'FR-MA','EUR',100,0,''); raise exception 'missing minimum mode allowed'; exception when invalid_parameter_value then null; end;
 first_rule:=public.cp_pricing_admin_save(a,'FR-MA','EUR',100,0,'per_deposit');
 r:=public.cp_pricing_admin_save(a,'FR-MA','MAD',200,100,'per_deposit',p_agent_id=>agent,p_city=>' TÉTOUAN ');
 if r->>'city' is distinct from 'tetouan' then raise exception 'wrong city normalization'; end if;
 perform public.cp_pricing_admin_save(a,'FR-MA','MAD',300,100,'per_deposit',p_agent_id=>colleague);
 perform public.cp_pricing_admin_save(b,'MA-FR','MAD',500,100,'per_deposit',p_agent_id=>other);
 begin perform public.cp_pricing_admin_save(a,'FR-MA','EUR',100,0,'per_deposit'); raise exception 'duplicate rules allowed'; exception when unique_violation then null; end;
 begin perform public.cp_pricing_admin_save(a,'FR-MA','EUR',100,0,'per_deposit',p_agent_id=>other); raise exception 'cross-office assignment allowed'; exception when invalid_parameter_value then null; end;
 begin perform public.cp_pricing_admin_save(a,'FR-MA','EUR',100,0,'per_deposit',p_id=>(first_rule->>'id')::uuid,p_expected_revision=>2); raise exception 'stale edit allowed'; exception when serialization_failure then null; end;
 r:=public.cp_pricing_admin_save(a,'FR-MA','EUR',100,0,'per_parcel',p_id=>(first_rule->>'id')::uuid,p_expected_revision=>1);
 if r->>'minimumMode' <> 'per_parcel' then raise exception 'minimum policy not persisted'; end if;
 if r->>'revision' is distinct from '2' then raise exception 'revision not bumped'; end if;

 perform set_config('request.jwt.claim.sub',agent::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',agent,'aal','aal1')::text,true);
 mine:=public.cp_pricing_my_rules();
 if mine->>'officeId' is distinct from a::text or mine->>'agentId' is distinct from agent::text or jsonb_array_length(mine->'rules')<>2 then
  raise exception 'office and agent tariff scope should return two rows'; end if;
 if mine::text like '%'||colleague::text||'%' or mine::text like '%'||other::text||'%' then raise exception 'other agent rules leaked'; end if;
 begin perform public.cp_pricing_admin_list(a); raise exception 'non-admin pricing management'; exception when insufficient_privilege then null; end;
 begin perform * from cp_private.tariff_rules; raise exception 'direct read allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
rollback;
