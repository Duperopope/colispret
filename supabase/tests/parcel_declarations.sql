-- Disposable fixture passed to the actual SQL RPC under authenticated/anon roles.
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('81000000-0000-4000-8000-00000000000'||g)::uuid,'register-'||g||'@example.invalid',now(),false from generate_series(1,5) g;
insert into cp_private.sites(id,name,kind) values
 ('82000000-0000-4000-8000-000000000001','Test France','both'),
 ('82000000-0000-4000-8000-000000000002','Test Maroc','both');
insert into cp_private.sites(id,name,kind,active) values
 ('82000000-0000-4000-8000-000000000003','Test retiré sans historique','agency',false),
 ('82000000-0000-4000-8000-000000000004','Test retiré avec historique','agency',false),
 ('82000000-0000-4000-8000-000000000005','Test arrivée seule','depot',true);
insert into cp_private.office_profiles(site_id,country) values('82000000-0000-4000-8000-000000000002','Maroc');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('81000000-0000-4000-8000-000000000001','TG-9901','agency','82000000-0000-4000-8000-000000000001'),
 ('81000000-0000-4000-8000-000000000002','TR-9902','carrier','82000000-0000-4000-8000-000000000001'),
 ('81000000-0000-4000-8000-000000000003','TG-9903','agency','82000000-0000-4000-8000-000000000002'),
 ('81000000-0000-4000-8000-000000000005','TR-9905','carrier','82000000-0000-4000-8000-000000000002');
insert into cp_private.team_admins(user_id,role) values('81000000-0000-4000-8000-000000000004','dev_admin');
insert into cp_private.parcels(id,creator_id,origin_site_id,depot_site_id,carrier_user_id,stage,data) values
 ('83000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000001','82000000-0000-4000-8000-000000000001','82000000-0000-4000-8000-000000000002','81000000-0000-4000-8000-000000000002',1,'{"sender":{"name":"PRIVATE_FIXTURE"}}'),
 ('83000000-0000-4000-8000-000000000002','81000000-0000-4000-8000-000000000003','82000000-0000-4000-8000-000000000002','82000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000005',1,'{}');
insert into cp_private.parcel_declarations(id,site_id,parcel_id,actor_id,created_at,label,quantity)
select gen_random_uuid(),'82000000-0000-4000-8000-000000000001','83000000-0000-4000-8000-000000000001',
 '81000000-0000-4000-8000-000000000001',t,'Test semaine',1
from generate_series('2026-03-29 22:00:00+00'::timestamptz,'2026-03-29 22:01:40+00'::timestamptz,'1 second'::interval) t;
insert into cp_private.parcel_declarations(id,site_id,parcel_id,actor_id,created_at,label,quantity) values
 (gen_random_uuid(),'82000000-0000-4000-8000-000000000001','83000000-0000-4000-8000-000000000001','81000000-0000-4000-8000-000000000001','2026-04-05 22:00:00+00','Limite exclue',1);
insert into cp_private.parcel_declarations(id,site_id,parcel_id,actor_id,created_at,label,quantity) values
 (gen_random_uuid(),'82000000-0000-4000-8000-000000000002','83000000-0000-4000-8000-000000000002','81000000-0000-4000-8000-000000000003','2026-04-05 22:00:00+00','Semaine Casablanca',1);
insert into cp_private.parcel_declarations(id,site_id,actor_id,created_at,label,quantity) values
 (gen_random_uuid(),'82000000-0000-4000-8000-000000000004','81000000-0000-4000-8000-000000000001','2026-03-30 12:00:00+00','Ancien signalement',1);
set local role anon;
do $$begin
 begin perform public.cp_declaration_sites(); raise exception 'anonymous'; exception when insufficient_privilege then null; end;
end$$;
reset role;
set local role authenticated;
do $$
declare
 a constant uuid:='82000000-0000-4000-8000-000000000001';
 b constant uuid:='82000000-0000-4000-8000-000000000002';
 p constant uuid:='83000000-0000-4000-8000-000000000001';
 other constant uuid:='83000000-0000-4000-8000-000000000002';
 request_id uuid:=gen_random_uuid(); result jsonb;
begin
 perform set_config('request.jwt.claim.sub','81000000-0000-4000-8000-000000000001',true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 if jsonb_array_length(public.cp_declaration_sites())<>1 then raise exception 'office leak'; end if;
 begin perform public.cp_weekly_declarations(b,'2026-03-30'); raise exception 'cross-office report'; exception when insufficient_privilege then null; end;
 begin perform public.cp_add_parcel_declaration(other,'Essai',1,request_id); raise exception 'cross-office write'; exception when no_data_found then null; end;
 if not public.cp_add_parcel_declaration(p,'Essai',2,request_id) or not public.cp_add_parcel_declaration(p,'Essai',2,request_id) then raise exception 'write/retry failed'; end if;
 if not public.cp_add_parcel_declaration(null,'Objet refusé',1,gen_random_uuid()) then raise exception 'stand-alone report failed'; end if;
 result:=public.cp_weekly_declarations(a,'2026-03-30');
 if jsonb_array_length(result->'rows')<>100 or result->>'next_cursor' is null or result::text like '%PRIVATE_FIXTURE%' then raise exception 'bad first page'; end if;
 result:=public.cp_weekly_declarations(a,'2026-03-30',(result->>'next_cursor')::uuid);
 if jsonb_array_length(result->'rows')<>1 or result->>'next_cursor' is not null or result::text like '%Limite exclue%' then raise exception 'bad second page / boundary'; end if;
 perform set_config('request.jwt.claim.sub','81000000-0000-4000-8000-000000000002',true);
 begin perform public.cp_add_parcel_declaration(null,'Objet refusé',1,gen_random_uuid()); raise exception 'driver can write'; exception when insufficient_privilege then null; end;
 begin perform public.cp_weekly_declarations(a,'2026-03-30'); raise exception 'driver can read'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','81000000-0000-4000-8000-000000000004',true);
 begin perform public.cp_weekly_declarations(a,'2026-03-30'); raise exception 'admin read at AAL1'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 result:=public.cp_declaration_sites();
 if jsonb_array_length(result)<>3 or result#>>'{1,timezone}'<>'Africa/Casablanca'
    or result#>>'{2,active}'<>'false' or result::text like '%sans historique%' or result::text like '%arrivée seule%' then raise exception 'admin offices'; end if;
 if jsonb_array_length(public.cp_weekly_declarations('82000000-0000-4000-8000-000000000004','2026-03-30')->'rows')<>1 then raise exception 'archived history'; end if;
 if jsonb_array_length(public.cp_weekly_declarations(b,'2026-03-30')->'rows')<>1 then raise exception 'Casablanca boundary'; end if;
end$$;
rollback;
