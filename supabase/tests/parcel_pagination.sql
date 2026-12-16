-- Dedicated test database only. Fixtures and changes are rolled back.
begin;
insert into auth.users(id) select ('51000000-0000-4000-8000-00000000000'||g)::uuid from generate_series(1,6) g;
insert into cp_private.sites(id,name,kind) values
 ('52000000-0000-4000-8000-000000000001','Agence A','agency'),
 ('52000000-0000-4000-8000-000000000002','Agence B','agency'),
 ('52000000-0000-4000-8000-000000000003','Dépôt A','depot'),
 ('52000000-0000-4000-8000-000000000004','Dépôt B','depot');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('51000000-0000-4000-8000-000000000001','TG-5001','agency','52000000-0000-4000-8000-000000000001'),
 ('51000000-0000-4000-8000-000000000002','TG-5002','agency','52000000-0000-4000-8000-000000000002'),
 ('51000000-0000-4000-8000-000000000003','TR-5003','carrier','52000000-0000-4000-8000-000000000001'),
 ('51000000-0000-4000-8000-000000000004','DP-5004','depot','52000000-0000-4000-8000-000000000003'),
 ('51000000-0000-4000-8000-000000000005','DP-5005','depot','52000000-0000-4000-8000-000000000004');

insert into cp_private.parcels(id,created_at,creator_id,origin_site_id,depot_site_id,carrier_user_id,stage,data)
select ('53000000-0000-4000-8000-'||lpad(g::text,12,'0'))::uuid,
  '2026-01-01 10:00:00+00'::timestamptz + (g/2) * interval '1 microsecond',
  '51000000-0000-4000-8000-000000000001','52000000-0000-4000-8000-000000000001',
  '52000000-0000-4000-8000-000000000003','51000000-0000-4000-8000-000000000003',
  case when g=1 then 5 when g=2 then 3 else 0 end,
  '{"sender":{"name":"Privé A","city":"Lyon"},"recipient":{"name":"Privé B","city":"Rabat"}}'::jsonb
from generate_series(1,203) g;
insert into cp_private.parcels(id,created_at,creator_id,origin_site_id,depot_site_id,carrier_user_id,stage,data)
values ('53000000-0000-4000-8000-000000000999','2026-02-01T10:00:00Z','51000000-0000-4000-8000-000000000002',
  '52000000-0000-4000-8000-000000000002','52000000-0000-4000-8000-000000000004','51000000-0000-4000-8000-000000000003',5,
  '{"sender":{"name":"Hors périmètre A","city":"Lyon"},"recipient":{"name":"Hors périmètre B","city":"Rabat"}}');

set local role anon;
do $$
begin
  begin perform public.cp_page_parcels(); raise exception 'anonymous page granted'; exception when insufficient_privilege then null; end;
  begin perform public.cp_get_parcel(null); raise exception 'anonymous lookup granted'; exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
do $$
declare page jsonb; names text[]; cursor_json jsonb; row_data jsonb;
  parcel_a constant uuid:='53000000-0000-4000-8000-000000000001';
  parcel_b constant uuid:='53000000-0000-4000-8000-000000000002';
  parcel_foreign constant uuid:='53000000-0000-4000-8000-000000000999';
  missing constant uuid:='53000000-0000-4000-8000-000000000888';
begin
  perform set_config('request.jwt.claim.sub','51000000-0000-4000-8000-000000000006',true);
  begin perform public.cp_page_parcels(); raise exception 'unassigned user granted'; exception when insufficient_privilege then null; end;
  begin perform public.cp_get_parcel(parcel_a); raise exception 'unassigned lookup granted'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub','51000000-0000-4000-8000-000000000001',true);
  if jsonb_array_length(public.cp_list_parcels())<>200 then raise exception 'legacy list compatibility'; end if;
  if public.cp_get_parcel(parcel_a)#>>'{data,sender,name}' is distinct from 'Privé A' then raise exception 'oldest lookup failed'; end if;
  if public.cp_get_parcel(parcel_foreign) is not null or public.cp_get_parcel(missing) is not null then raise exception 'hidden lookup oracle'; end if;
  begin perform public.cp_page_parcels(p_before_id=>parcel_a); raise exception 'partial cursor accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.cp_page_parcels('infinity',parcel_a); raise exception 'infinite cursor accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.cp_page_parcels(p_limit=>101); raise exception 'oversize page accepted'; exception when invalid_parameter_value then null; end;
  begin perform public.cp_page_parcels(p_limit=>null); raise exception 'null limit accepted'; exception when invalid_parameter_value then null; end;
  page:=public.cp_page_parcels(p_limit=>99);
  if (page#>>'{next_cursor,created_at}') !~ '\.[0-9]{6}Z$' then raise exception 'imprecise cursor %',page->'next_cursor'; end if;
  names:=array(select x->>'id' from jsonb_array_elements(page->'parcels') x);
  if cardinality(names)<>99 then raise exception 'wrong first page size'; end if;
  loop
    cursor_json:=page->'next_cursor';
    exit when cursor_json='null'::jsonb;
    page:=public.cp_page_parcels((cursor_json->>'created_at')::timestamptz,(cursor_json->>'id')::uuid,99);
    names:=names||array(select x->>'id' from jsonb_array_elements(page->'parcels') x);
    if cardinality(names)>203 then raise exception 'pagination repeated rows'; end if;
  end loop;
  if names is distinct from array(select '53000000-0000-4000-8000-'||lpad(g::text,12,'0') from generate_series(203,1,-1) g) then raise exception 'invalid order or unseen records'; end if;
  perform set_config('request.jwt.claim.sub','51000000-0000-4000-8000-000000000003',true);
  page:=public.cp_page_parcels();
  if jsonb_array_length(page->'parcels')<>2 or page::text like '%Privé%' then raise exception 'carrier page leakage'; end if;
  row_data:=public.cp_get_parcel(parcel_a);
  if row_data#>>'{data,sender,city}' is distinct from 'Lyon' or row_data::text like '%Privé%' then raise exception 'carrier lookup leakage'; end if;
  if public.cp_get_parcel(parcel_foreign) is not null then raise exception 'carrier origin site leakage'; end if;
  perform set_config('request.jwt.claim.sub','51000000-0000-4000-8000-000000000004',true);
  page:=public.cp_page_parcels();
  row_data:=public.cp_get_parcel(parcel_a);
  if jsonb_array_length(page->'parcels')<>1 or row_data#>>'{data,recipient,name}' is distinct from 'Privé B'
    or row_data#>'{data,sender,name}' is not null then raise exception 'depot projection failed'; end if;
  if public.cp_get_parcel(parcel_b) is not null or public.cp_get_parcel(parcel_foreign) is not null then raise exception 'depot scope failed'; end if;
end $$;
reset role;
rollback;
