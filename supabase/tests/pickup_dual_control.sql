begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('e8100000-0000-4000-8000-00000000000'||g)::uuid,'dual-'||g||'@example.invalid',now(),false from generate_series(1,3) g;
insert into cp_private.sites(id,name,kind) values ('e8200000-0000-4000-8000-000000000001','Test remise','both');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('e8100000-0000-4000-8000-000000000001','TG-881001','agency','e8200000-0000-4000-8000-000000000001'),
 ('e8100000-0000-4000-8000-000000000002','TR-881002','carrier','e8200000-0000-4000-8000-000000000001'),
 ('e8100000-0000-4000-8000-000000000003','DP-881003','depot','e8200000-0000-4000-8000-000000000001');
insert into cp_private.team_admins(user_id,role) values ('e8100000-0000-4000-8000-000000000001','dev_admin');

set local role authenticated;
do $$
declare
 agency constant text:='e8100000-0000-4000-8000-000000000001';
 driver constant text:='e8100000-0000-4000-8000-000000000002';
 depot constant text:='e8100000-0000-4000-8000-000000000003';
 bureau constant uuid:='e8200000-0000-4000-8000-000000000001';
 d jsonb:='{"sender":{"name":"A","address":"Exemple","city":"Test"},"recipient":{"name":"B","address":"Exemple","city":"Test"}}';
 profile uuid; v1 uuid; v2 uuid; parcel uuid; deadline timestamptz;
begin
 perform set_config('request.jwt.claim.sub',agency,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 profile:=(public.cp_save_transport_profile('Test','Transport','TATA','',null,bureau)->>'id')::uuid;
 v1:=(public.cp_save_transport_vehicle(profile,'VEH-88101','Camion')->>'id')::uuid;
 v2:=(public.cp_save_transport_vehicle(profile,'VEH-88102','Fourgon')->>'id')::uuid;
 perform public.cp_link_transport_account(profile,driver::uuid);
 parcel:=(public.cp_create_profile_parcel(d,bureau,profile,v1)->>'id')::uuid;
 perform public.cp_advance_parcel(parcel,'draft',p_receipt_given=>true);
 perform public.cp_advance_parcel(parcel,'received');
 perform public.cp_advance_parcel(parcel,'labelled','Rayon A',p_scanned_id=>parcel);
 if public.cp_pickup_policy_v1(bureau) is distinct from '{"revision":"0","required":false}'::jsonb then raise exception 'unexpected default'; end if;
 if public.cp_configure_pickup_v1(bureau,true,0) is distinct from '{"revision":"1","required":true}'::jsonb then raise exception 'toggle failed'; end if;
 begin
  perform public.cp_configure_pickup_v1(bureau,false,0);
  raise exception 'stale policy update';
 exception when serialization_failure then null; end;
 perform set_config('request.jwt.claim.sub',driver,true);
 begin
  perform public.cp_advance_parcel(parcel,'stored',p_scanned_id=>parcel);
  raise exception 'strict lot picked up without office acceptance';
 exception when sqlstate 'CPR01' then null; end;
 if jsonb_array_length(public.cp_get_parcel(parcel)->'events')<>3 then raise exception 'unaccepted pickup migrated status'; end if;
 perform set_config('request.jwt.claim.sub',agency,true);
 deadline:=public.cp_confirm_pickup_release_v1(parcel,parcel);
 if deadline is null or deadline is distinct from public.cp_confirm_pickup_release_v1(parcel,parcel)
  or jsonb_array_length(public.cp_get_parcel(parcel)->'events')<>3
 then raise exception 'grant duplicate or advanced custody'; end if;
 perform public.cp_set_parcel_vehicle(parcel,v2);
 perform public.cp_set_parcel_vehicle(parcel,v1);
 perform set_config('request.jwt.claim.sub',driver,true);
 begin
  perform public.cp_advance_parcel(parcel,'stored',p_scanned_id=>parcel);
  raise exception 'restored assignment reused revoked release';
 exception when sqlstate 'CPR01' then null; end;
 perform set_config('request.jwt.claim.sub',agency,true);
 perform public.cp_confirm_pickup_release_v1(parcel,parcel);
 perform public.cp_admin_update_parcel_operations(parcel,0,true,'','Contrôle sécurité');
 perform public.cp_admin_update_parcel_operations(parcel,1,false,'','Contrôle terminé');
 perform set_config('request.jwt.claim.sub',driver,true);
 begin
  perform public.cp_advance_parcel(parcel,'stored',p_scanned_id=>parcel);
  raise exception 'clearance reused after a hold';
 exception when sqlstate 'CPR01' then null; end;
 perform set_config('request.jwt.claim.sub',agency,true);
 perform public.cp_confirm_pickup_release_v1(parcel,parcel);
 -- Move only the untouched grant clock in this disposable fixture.
 execute 'reset role';
 update cp_private.pickup_clearances set expires_at=clock_timestamp()-interval '1 minute',
  confirmed_at=clock_timestamp()-interval '11 minutes' where parcel_id=parcel and revoked_at is null;
 execute 'set local role authenticated';
 perform set_config('request.jwt.claim.sub',driver,true);
 begin
  perform public.cp_advance_parcel(parcel,'stored',p_scanned_id=>parcel);
  raise exception 'expired clearance allowed pickup';
 exception when sqlstate 'CPR01' then null; end;
 perform set_config('request.jwt.claim.sub',agency,true);
 perform public.cp_confirm_pickup_release_v1(parcel,parcel);
 perform set_config('request.jwt.claim.sub',driver,true);
 if public.cp_advance_parcel(parcel,'stored',p_scanned_id=>parcel)->>'status'<>'collected' then raise exception 'driver pickup failed'; end if;
 if public.cp_advance_parcel(parcel,'collected')->>'status'<>'transit' then raise exception 'driver departure failed'; end if;
 perform set_config('request.jwt.claim.sub',depot,true);
 if public.cp_advance_parcel(parcel,'transit','Point A',p_scanned_id=>parcel)->>'status'<>'depot' then raise exception 'depot receipt failed'; end if;
end $$;
reset role;
do $$
begin
 if (select count(*) from cp_private.pickup_clearances)<>4
 or (select count(*) from cp_private.pickup_clearances where used_at is not null)<>1
 or (select count(*) from cp_private.pickup_clearances where revoked_at is not null)<>2
 or not exists(select from cp_private.admin_audit where action='pickup_control_v1' and details->'required'='true'::jsonb)
 then raise exception 'clearance audit invalid'; end if;
end $$;
rollback;
