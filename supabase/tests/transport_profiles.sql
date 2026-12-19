-- Fictitious accounts. Exercise both the ACLs and the custody flow, then roll back.
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('e1000000-0000-4000-8000-00000000000'||g)::uuid,'profiles-'||g||'@example.invalid',now(),false from generate_series(1,7) g;
insert into cp_private.sites(id,name,kind) values
 ('e2000000-0000-4000-8000-000000000001','Test profils','both'),
 ('e2000000-0000-4000-8000-000000000002','Test autre bureau','agency');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('e1000000-0000-4000-8000-000000000001','TG-880001','agency','e2000000-0000-4000-8000-000000000001'),
 ('e1000000-0000-4000-8000-000000000002','TR-880002','carrier','e2000000-0000-4000-8000-000000000001'),
 ('e1000000-0000-4000-8000-000000000003','TR-880003','carrier','e2000000-0000-4000-8000-000000000002'),
 ('e1000000-0000-4000-8000-000000000004','TG-880004','agency','e2000000-0000-4000-8000-000000000002'),
 ('e1000000-0000-4000-8000-000000000005','TG-880005','agency','e2000000-0000-4000-8000-000000000001'),
 ('e1000000-0000-4000-8000-000000000006','TR-880006','carrier','e2000000-0000-4000-8000-000000000001');
insert into cp_private.team_admins(user_id,role) values
 ('e1000000-0000-4000-8000-000000000001','tata_admin'),
 ('e1000000-0000-4000-8000-000000000007','tata_admin');

set local role anon;
do $$
begin
 begin perform public.cp_dispatch_options(); raise exception 'anonymous options'; exception when insufficient_privilege then null; end;
 begin perform public.cp_transport_directory(null); raise exception 'anonymous profiles'; exception when insufficient_privilege then null; end;
 begin perform public.cp_create_profile_parcel(null,null,null); raise exception 'anonymous create'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$
declare
 admin constant text:='e1000000-0000-4000-8000-000000000001';
 driver constant uuid:='e1000000-0000-4000-8000-000000000002';
 outside_driver constant uuid:='e1000000-0000-4000-8000-000000000003';
 outside_agency constant text:='e1000000-0000-4000-8000-000000000004';
 staff constant text:='e1000000-0000-4000-8000-000000000005';
 other_driver constant uuid:='e1000000-0000-4000-8000-000000000006';
 pure_admin constant text:='e1000000-0000-4000-8000-000000000007';
 bureau constant uuid:='e2000000-0000-4000-8000-000000000001';
 d jsonb:='{"sender":{"name":"A","address":"Exemple","city":"Test"},"recipient":{"name":"B","address":"Exemple","city":"Test"}}';
 profile uuid; second_profile uuid; vehicle uuid; parcel uuid; result jsonb; tracking text; wrong_vehicle uuid;
begin
 perform set_config('request.jwt.claim.sub',pure_admin,true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 begin perform public.cp_save_transport_profile('A','B','','',null,bureau); raise exception 'AAL1 created profile'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 profile:=(public.cp_save_transport_profile('Ada','Lovelace','TATA','0123',null,bureau)->>'id')::uuid;
 vehicle:=(public.cp_save_transport_vehicle(profile,'VEH-01','Fourgon')->>'id')::uuid;
 if public.cp_transport_directory(bureau)#>>'{profiles,0,vehicles,0,identifier}' is distinct from 'VEH-01' then raise exception 'directory empty'; end if;
 perform set_config('request.jwt.claim.sub',admin,true);
 second_profile:=(public.cp_save_transport_profile('X','Y','','')->>'id')::uuid;
 begin perform public.cp_save_transport_vehicle(second_profile,' veh-01 ',null); raise exception 'duplicate vehicle'; exception when unique_violation then null; end;
 begin perform public.cp_create_profile_parcel(d,bureau,second_profile,vehicle); raise exception 'vehicle from different profile'; exception when invalid_parameter_value then null; end;
 begin perform public.cp_link_transport_account(profile,outside_driver); raise exception 'linked outside driver'; exception when invalid_parameter_value then null; end;
 begin perform public.cp_link_transport_account(profile,staff::uuid); raise exception 'linked noncarrier'; exception when invalid_parameter_value then null; end;
 perform set_config('request.jwt.claim.sub',outside_agency,true);
 if public.cp_dispatch_options()->'profiles' is distinct from '[]'::jsonb then raise exception 'outside profiles leaked'; end if;
 begin perform public.cp_create_profile_parcel(d,bureau,profile); raise exception 'cross-site profile'; exception when invalid_parameter_value then null; end;
 perform set_config('request.jwt.claim.sub',staff,true);
 begin perform public.cp_transport_directory(bureau); raise exception 'non-admin directory'; exception when insufficient_privilege then null; end;
 begin perform public.cp_save_transport_vehicle(profile,'NEW',''); raise exception 'non-admin vehicle'; exception when insufficient_privilege then null; end;
 if public.cp_dispatch_options()#>>'{profiles,0,phone}' is not null then raise exception 'phone leaked'; end if;
 result:=public.cp_create_profile_parcel(d,bureau,profile);
 parcel:=(result->>'id')::uuid;
 tracking:=result->>'tracking_number';
 if result->>'carrier_user_id' is not null or result#>>'{transport,vehicle_identifier}' is not null
   then raise exception 'unexpected assignment or vehicle'; end if;
 perform public.cp_advance_parcel(parcel,'draft',p_receipt_given=>true);
 perform public.cp_advance_parcel(parcel,'received');
 perform public.cp_advance_parcel(parcel,'labelled','Rayon A',p_scanned_id=>parcel);
 perform set_config('request.jwt.claim.sub',driver::text,true);
 if public.cp_get_parcel(parcel) is not null then raise exception 'unassigned parcel visible'; end if;
 begin perform public.cp_advance_parcel(parcel,'stored',p_scanned_id=>parcel); raise exception 'unassigned pickup'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',admin,true);
 perform public.cp_save_transport_profile('Ada','Nouvelle','','',profile);
 perform public.cp_save_transport_vehicle(profile,'VEH-02','',vehicle);
 perform public.cp_link_transport_account(profile,driver);
 begin perform public.cp_link_transport_account(second_profile,driver); raise exception 'duplicated link'; exception when unique_violation then null; end;
 result:=public.cp_get_parcel(parcel);
 if result->>'carrier_user_id' is not null or result#>>'{transport,vehicle_identifier}' is not null
   or result#>>'{transport,last_name}' is distinct from 'Lovelace' then raise exception 'historic parcel changed'; end if;
 result:=public.cp_create_profile_parcel(d,bureau,profile);
 if result->>'carrier_user_id' is distinct from driver::text or result#>>'{transport,vehicle_id}' is not null then raise exception 'implicit driver or optional vehicle invalid'; end if;
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 begin perform public.cp_admin_assign_carrier(parcel,driver); raise exception 'AAL1 assigned'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 begin perform public.cp_admin_assign_carrier(parcel,other_driver); raise exception 'unlinked assigned'; exception when invalid_parameter_value then null; end;
 perform public.cp_admin_update_operator(driver,'TR-880002','carrier',bureau,false);
 begin perform public.cp_admin_assign_carrier(parcel,driver); raise exception 'inactive driver assigned'; exception when invalid_parameter_value then null; end;
 if public.cp_create_profile_parcel(d,bureau,profile)->>'carrier_user_id' is not null then raise exception 'inactive driver on new parcel'; end if;
 perform public.cp_admin_update_operator(driver,'TR-880002','carrier',bureau,true);
 result:=public.cp_admin_assign_carrier(parcel,driver);
 if result->>'carrier_user_id' is distinct from driver::text or jsonb_array_length(result->'events')<>3 then raise exception 'assignment changed custody'; end if;
 perform public.cp_link_transport_account(profile,null);
 if public.cp_get_parcel(parcel)->>'carrier_user_id' is distinct from driver::text then raise exception 'unlink rewrote parcel'; end if;
 perform set_config('request.jwt.claim.sub',driver::text,true);
 begin
  perform public.cp_advance_parcel(parcel,'stored',p_scanned_id=>parcel);
  raise exception 'pickup without vehicle';
 exception when invalid_parameter_value then
  if sqlerrm<>'vehicle_required' then raise; end if;
 end;
 begin perform public.cp_set_parcel_vehicle(parcel,vehicle); raise exception 'driver assigned vehicle'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',outside_agency,true);
 begin perform public.cp_set_parcel_vehicle(parcel,vehicle); raise exception 'other agency assigned vehicle'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',admin,true);
 wrong_vehicle:=(public.cp_save_transport_vehicle(second_profile,'INVALID-FOR-FIRST','')->>'id')::uuid;
 perform set_config('request.jwt.claim.sub',staff,true);
 begin perform public.cp_set_parcel_vehicle(parcel,wrong_vehicle); raise exception 'cross-profile assigned vehicle'; exception when invalid_parameter_value then null; end;
 result:=public.cp_set_parcel_vehicle(parcel,vehicle);
 if result#>>'{transport,vehicle_identifier}' is distinct from 'VEH-02'
    or result#>>'{transport,last_name}' is distinct from 'Lovelace' then raise exception 'assignment changed snapshot identity'; end if;
 perform set_config('request.jwt.claim.sub',admin,true);
 perform public.cp_save_transport_vehicle(profile,'VEH-03','Dernier libellé',vehicle);
 if public.cp_get_parcel(parcel)#>>'{transport,vehicle_identifier}' is distinct from 'VEH-02' then raise exception 'directory update rewrote parcel'; end if;
 perform set_config('request.jwt.claim.sub',driver::text,true);
 begin perform public.cp_advance_parcel(parcel,'stored'); raise exception 'pickup without QR'; exception when invalid_parameter_value then null; end;
 result:=public.cp_advance_parcel(parcel,'stored',p_scanned_id=>parcel);
 if result->>'status' is distinct from 'collected' or result->'transport' is distinct from '{"vehicle_identifier":"VEH-02","vehicle_label":""}'::jsonb then raise exception 'pickup or projection'; end if;
 if result->'data' is distinct from '{"ref":null,"sender":{"city":"Test"},"recipient":{"city":"Test"}}'::jsonb then raise exception 'unexpected driver parcel fields: %', result->'data'; end if;
 begin
  perform public.cp_advance_parcel(parcel,'stored',p_scanned_id=>parcel);
  raise exception 'duplicated pickup changed custody';
 exception when serialization_failure then null;
 end;
 if public.cp_get_parcel(parcel)->>'status' is distinct from 'collected'
    or jsonb_array_length(public.cp_get_parcel(parcel)->'events')<>4
 then raise exception 'duplicate pickup changed status or inserted an extra event'; end if;
 perform set_config('request.jwt.claim.sub',admin,true);
 begin perform public.cp_set_parcel_vehicle(parcel,vehicle); raise exception 'changed after pickup'; exception when invalid_parameter_value then null; end;
 begin perform public.cp_admin_assign_carrier(parcel,null); raise exception 'removed after pickup'; exception when invalid_parameter_value then null; end;
 if public.cp_track_public(tracking)::text ~ 'Lovelace|VEH-01|transport_snapshot|carrier_user_id' then raise exception 'tracking leak'; end if;
end $$;
reset role;
do $$
begin
 if not exists(select from cp_private.admin_audit where action='assign_carrier' and actor_id='e1000000-0000-4000-8000-000000000001') then raise exception 'missing audit'; end if;
end $$;
rollback;
