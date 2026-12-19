begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('e4100000-0000-4000-8000-00000000000'||g)::uuid,'vehicle-cas-'||g||'@example.invalid',now(),false from generate_series(1,5) g;
insert into cp_private.sites(id,name,kind) values
 ('e4200000-0000-4000-8000-000000000001','Test affectation (origine)','both'),
 ('e4200000-0000-4000-8000-000000000002','Test affectation (autre)','both');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('e4100000-0000-4000-8000-000000000001','TG-880401','agency','e4200000-0000-4000-8000-000000000001'),
 ('e4100000-0000-4000-8000-000000000002','TG-880402','agency','e4200000-0000-4000-8000-000000000001'),
 ('e4100000-0000-4000-8000-000000000003','TG-880403','agency','e4200000-0000-4000-8000-000000000002'),
 ('e4100000-0000-4000-8000-000000000004','TR-880404','carrier','e4200000-0000-4000-8000-000000000001');
insert into cp_private.team_admins(user_id,role) values
 ('e4100000-0000-4000-8000-000000000001','tata_admin'),
 ('e4100000-0000-4000-8000-000000000005','tata_admin');

set local role anon;
do $$ begin
  begin
    perform public.cp_set_parcel_vehicle_checked(null,null,null,null,null);
    raise exception 'anonymous assignment';
  exception when insufficient_privilege then null; end;
  begin
    perform public.cp_refresh_parcel_vehicle(null,null,null,null,null,null);
    raise exception 'anonymous refresh';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
do $$
declare
  admin constant text:='e4100000-0000-4000-8000-000000000001';
  staff constant text:='e4100000-0000-4000-8000-000000000002';
  outsider constant text:='e4100000-0000-4000-8000-000000000003';
  driver constant text:='e4100000-0000-4000-8000-000000000004';
  admin_without_office constant text:='e4100000-0000-4000-8000-000000000005';
  bureau constant uuid:='e4200000-0000-4000-8000-000000000001';
  d constant jsonb:='{"sender":{"name":"A","address":"Exemple","city":"Test"},"recipient":{"name":"B","address":"Exemple","city":"Test"}}';
  profile uuid; other_profile uuid; first_vehicle uuid; second_vehicle uuid; other_vehicle uuid; parcel uuid; result jsonb; forbidden text;
begin
  perform set_config('request.jwt.claim.sub',admin,true);
  perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
  profile:=(public.cp_save_transport_profile('Test','Transport','','',null,bureau)->>'id')::uuid;
  other_profile:=(public.cp_save_transport_profile('Autre','Transport','','',null,bureau)->>'id')::uuid;
  first_vehicle:=(public.cp_save_transport_vehicle(profile,'VH-401','')->>'id')::uuid;
  second_vehicle:=(public.cp_save_transport_vehicle(profile,'VH-402','')->>'id')::uuid;
  other_vehicle:=(public.cp_save_transport_vehicle(other_profile,'VH-403','')->>'id')::uuid;
  parcel:=(public.cp_create_profile_parcel(d,bureau,profile,null)->>'id')::uuid;
  perform public.cp_advance_parcel(parcel,'draft',p_receipt_given=>true);

  -- Two desk operators open the same Received parcel with no vehicle.
  result:=public.cp_set_parcel_vehicle_checked(parcel,first_vehicle,null,'received',profile);
  if result#>>'{transport,vehicle_identifier}' is distinct from 'VH-401' or result->>'status' is distinct from 'received'
    or jsonb_array_length(result->'events') is distinct from 1 then
    raise exception 'first assignment changed custody or returned the wrong vehicle';
  end if;
  -- Change only the fleet card, exactly as on the owner's phone.
  perform public.cp_save_transport_vehicle(profile,'VH-401-NEW','Fourgon blanc',first_vehicle);
  if public.cp_get_parcel(parcel)#>>'{transport,vehicle_identifier}' is distinct from 'VH-401' then
    raise exception 'editing the fleet overwrote the parcel';
  end if;
  begin
    perform public.cp_refresh_parcel_vehicle(parcel,first_vehicle,'received',profile,
      '{"identifier":"VH-401","label":""}', '{"identifier":"VH-401","label":""}');
    raise exception 'refresh accepted an out of date fleet target';
  exception when serialization_failure then null; end;
  -- Still the same physical vehicle. Store only its new metadata.
  result:=public.cp_refresh_parcel_vehicle(parcel,first_vehicle,'received',profile,
    '{"identifier":"VH-401","label":""}', '{"identifier":"VH-401-NEW","label":"Fourgon blanc"}');
  if result#>>'{transport,vehicle_identifier}' is distinct from 'VH-401-NEW'
    or result#>>'{transport,vehicle_id}' is distinct from first_vehicle::text
    or result#>>'{transport,vehicle_label}' is distinct from 'Fourgon blanc'
    or result->>'status' is distinct from 'received' or jsonb_array_length(result->'events') is distinct from 1 then
    raise exception 'correct vehicle metadata not confirmed or custody changed';
  end if;
  begin
    perform public.cp_refresh_parcel_vehicle(parcel,first_vehicle,'received',profile,
      '{"identifier":"VH-401","label":""}', '{"identifier":"VH-401-NEW","label":"Fourgon blanc"}');
    raise exception 'stale refresh overwrote the current snapshot';
  exception when serialization_failure then null; end;
  perform set_config('request.jwt.claim.sub',staff,true);
  perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
  begin
    perform public.cp_set_parcel_vehicle_checked(parcel,second_vehicle,null,'received',profile);
    raise exception 'stale assignment overwrote first operator';
  exception when serialization_failure then
    if sqlerrm<>'parcel_vehicle_stale' then raise; end if;
  end;
  begin
    perform public.cp_set_parcel_vehicle_checked(parcel,second_vehicle,first_vehicle,'draft',profile);
    raise exception 'stale stage permitted';
  exception when serialization_failure then null; end;
  begin
    perform public.cp_set_parcel_vehicle_checked(parcel,second_vehicle,first_vehicle,'received',other_profile);
    raise exception 'stale profile permitted';
  exception when serialization_failure then null; end;
  begin
    perform public.cp_set_parcel_vehicle_checked(parcel,other_vehicle,first_vehicle,'received',profile);
    raise exception 'different profile vehicle permitted';
  exception when invalid_parameter_value then null; end;
  if public.cp_get_parcel(parcel)#>>'{transport,vehicle_identifier}' is distinct from 'VH-401-NEW' then
    raise exception 'stale operation modified parcel';
  end if;
  -- Same bureau staff can act after choosing again against the current row.
  result:=public.cp_set_parcel_vehicle_checked(parcel,second_vehicle,first_vehicle,'received',profile);
  if result#>>'{transport,vehicle_identifier}' is distinct from 'VH-402' then raise exception 'fresh assignment failed'; end if;

  foreach forbidden in array array[outsider,driver,admin_without_office] loop
    perform set_config('request.jwt.claim.sub',forbidden,true);
    perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
    begin
      perform public.cp_set_parcel_vehicle_checked(parcel,first_vehicle,second_vehicle,'received',profile);
      raise exception 'foreign or non-agency operator assigned vehicle';
    exception when insufficient_privilege then null; end;
    begin
      perform public.cp_refresh_parcel_vehicle(parcel,second_vehicle,'received',profile,
        '{"identifier":"VH-402","label":""}', '{"identifier":"VH-402","label":""}');
      raise exception 'foreign or non-agency operator refreshed vehicle';
    exception when insufficient_privilege then null; end;
  end loop;
end $$;
reset role;
do $$ begin
  if (select count(*) from cp_private.admin_audit where action='set_vehicle' and actor_id in
    ('e4100000-0000-4000-8000-000000000001','e4100000-0000-4000-8000-000000000002')) <> 2
  then raise exception 'wrong number of audited vehicle writes'; end if;
  if (select count(*) from cp_private.admin_audit where action='refresh_vehicle'
    and actor_id='e4100000-0000-4000-8000-000000000001') <> 1
  then raise exception 'wrong number of audited refreshes'; end if;
end $$;
rollback;
