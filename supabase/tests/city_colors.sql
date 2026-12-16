begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous) values
 ('40000000-0000-4000-8000-000000000001','city-agency@example.invalid',now(),false),
 ('40000000-0000-4000-8000-000000000002','city-carrier@example.invalid',now(),false);
insert into cp_private.sites(id,name,kind) values ('40000000-0000-4000-8000-000000000003','Test couleurs','agency');
insert into cp_private.actors(user_id,operator_id,role,site_id,active) values
 ('40000000-0000-4000-8000-000000000001','TG-9801','agency','40000000-0000-4000-8000-000000000003',true),
 ('40000000-0000-4000-8000-000000000002','TR-9802','carrier','40000000-0000-4000-8000-000000000003',true);
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',true);
  perform set_config('request.jwt.claims','{"sub":"40000000-0000-4000-8000-000000000001"}',true);
  if public.cp_set_city_color('Ville Fictive 1','#112233',null)->>'ville fictive 1' is distinct from '#112233' then raise exception 'Entry not stored'; end if;
  perform public.cp_set_city_color('Ville Fictive 2','#445566',null);
  begin perform public.cp_set_city_color('Ville Fictive 1','#445566',null); raise exception 'Stale change accepted'; exception when serialization_failure then null; end;
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000002',true);
  perform set_config('request.jwt.claims','{"sub":"40000000-0000-4000-8000-000000000002"}',true);
  if public.cp_city_colors()->>'ville fictive 1' is distinct from '#112233' then raise exception 'Shared color not visible'; end if;
  begin perform public.cp_set_city_color('Ville Fictive 1',null,'#112233'); raise exception 'Carrier changed setting'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub','40000000-0000-4000-8000-000000000001',true);
  perform set_config('request.jwt.claims','{"sub":"40000000-0000-4000-8000-000000000001"}',true);
  if public.cp_set_city_color('Ville Fictive 1',null,'#112233')->>'ville fictive 2' is distinct from '#445566' then raise exception 'Another city changed'; end if;
end $$;
reset role;
rollback;
