-- Fictitious fixtures; all changes roll back.
begin;
insert into auth.users(id) values ('b6600000-0000-4000-8000-000000000001'),('b6600000-0000-4000-8000-000000000002');
insert into cp_private.sites(id,name,kind) values ('b6600000-0000-4000-8000-000000000003','Test agence','agency'),('b6600000-0000-4000-8000-000000000004','Test dépôt','depot');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('b6600000-0000-4000-8000-000000000001','TG-802751','agency','b6600000-0000-4000-8000-000000000003'),
 ('b6600000-0000-4000-8000-000000000002','TR-802752','carrier','b6600000-0000-4000-8000-000000000003');

insert into cp_private.parcels(id,creator_id,origin_site_id,depot_site_id,carrier_user_id,stage,data)
select ('b6600000-0000-4000-8000-00000000000'||g)::uuid,
 'b6600000-0000-4000-8000-000000000001','b6600000-0000-4000-8000-000000000003',
 'b6600000-0000-4000-8000-000000000004','b6600000-0000-4000-8000-000000000002',g-5,
 '{"sender":{"name":"Privé","address":"Adresse privée","city":"Ville privée","phone":"0101010101"},"recipient":{"name":"Privé","address":"Adresse privée","city":"Ville privée"}}'
from generate_series(5,6) g;
insert into cp_private.events(parcel_id,stage,at,user_id,operator_id,role,site_id,location,extra)
values ('b6600000-0000-4000-8000-000000000006',1,'2026-01-05T23:10:00Z',
  'b6600000-0000-4000-8000-000000000001','TG-802751','agency','b6600000-0000-4000-8000-000000000003',
  'Adresse de réserve privée','{"proof":"Ne pas afficher"}');

do $$
declare c1 text; c2 text; p cp_private.parcels;
begin
 select * into p from cp_private.parcels where id='b6600000-0000-4000-8000-000000000006';
 select tracking_number into c2 from cp_private.parcels where id='b6600000-0000-4000-8000-000000000005';
 c1:=p.tracking_number;
 if c1 !~ '^TG(-[0-9A-F]{4}){5}$' or c1=c2 or
    cp_private.parcel_view(p,'agency')->>'tracking_number' is distinct from c1
 then raise exception 'Numéros clients invalides'; end if;
 perform set_config('test.track_expected',c1,true);
 perform set_config('test.track_draft',c2,true);
 perform set_config('test.track_table','cp_private.parcels'::regclass::oid::text,true);
end $$;

set local role anon;
do $$
declare c text:=current_setting('test.track_expected'); r jsonb;
begin
 r:=public.cp_track_public(lower(replace(c,'-',' ')));
 if r is distinct from '{"status":"received","updated_at":"2026-01-06","history":[{"status":"received","at":"2026-01-06"}]}'::jsonb then
   raise exception 'Projection publique inattendue';
 end if;
 if public.cp_track_public(current_setting('test.track_draft')) is not null or
    public.cp_track_public('b6600000-0000-4000-8000-000000000006') is not null or
    public.cp_track_public('TG-A') is not null or
    public.cp_track_public('TG-0000-0000-0000-0000-0000') is not null
 then raise exception 'Identifiant interne, brouillon ou partie de numéro accepté'; end if;
 if has_function_privilege('anon','public.cp_get_parcel(uuid)','execute') or
    has_table_privilege('anon',current_setting('test.track_table')::oid,'select') then
    raise exception 'Accès public trop étendu'; end if;
end $$;
reset role;
rollback;
