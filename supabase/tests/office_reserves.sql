begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('eb100000-0000-4000-8000-00000000000'||g)::uuid,'reserve-'||g||'@example.invalid',now(),false from generate_series(1,3) g;
insert into cp_private.sites(id,name,kind) values
 ('eb200000-0000-4000-8000-000000000001','Test départ','both'),
 ('eb200000-0000-4000-8000-000000000002','Test autre bureau','both');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('eb100000-0000-4000-8000-000000000001','TG-880421','agency','eb200000-0000-4000-8000-000000000001'),
 ('eb100000-0000-4000-8000-000000000002','TR-880422','carrier','eb200000-0000-4000-8000-000000000001'),
 ('eb100000-0000-4000-8000-000000000003','TG-880423','agency','eb200000-0000-4000-8000-000000000002');
insert into cp_private.team_admins(user_id,role) values
 ('eb100000-0000-4000-8000-000000000001','dev_admin'),('eb100000-0000-4000-8000-000000000003','tata_admin');
set local role anon;
do $$ begin
 begin perform public.cp_admin_office_reserves(null);raise exception 'anonymous';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role authenticated;
do $$
declare
 agency constant uuid:='eb100000-0000-4000-8000-000000000001';
 driver constant uuid:='eb100000-0000-4000-8000-000000000002';
 outside constant uuid:='eb100000-0000-4000-8000-000000000003';
 a constant uuid:='eb200000-0000-4000-8000-000000000001';
 b constant uuid:='eb200000-0000-4000-8000-000000000002';
 f uuid; v uuid; p uuid; p2 uuid; local_id uuid; other_id uuid; result jsonb; opts jsonb;
begin
 perform set_config('request.jwt.claim.sub',agency::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 f:=(public.cp_save_transport_profile('Test','Transport','','',null,a)->>'id')::uuid;
 v:=(public.cp_save_transport_vehicle(f,'VH-045','')->>'id')::uuid;
 perform public.cp_link_transport_account(f,driver);
 p:=(public.cp_create_profile_parcel('{"sender":{"name":"A","address":"Exemple","city":"Lyon"},"recipient":{"name":"B","address":"Exemple","city":"Rabat"}}',b,f,v)->>'id')::uuid;
 perform public.cp_advance_parcel(p,'draft',p_receipt_given=>true);
 perform public.cp_record_parcel_inspection(p,0,0,'accepted','');
 perform public.cp_advance_parcel(p,'received');
 perform public.cp_advance_parcel(p,'labelled','Bac A1',p_scanned_id=>p);
 if (public.cp_admin_parcel_storage_options(p)#>>'{reserve_catalogue,configured}')::boolean
 then raise exception 'existing sites initialized unexpectedly';end if;
 perform public.cp_admin_move_parcel_storage(p,0,0,'Bac B2','Déplacement avant catalogue',true);
 local_id:=(public.cp_admin_add_reserve(a,'Réserve nord')->>'id')::uuid;
 other_id:=(public.cp_admin_add_reserve(b,'Réserve nord')->>'id')::uuid;
 begin perform public.cp_admin_add_reserve(a,'réserve nord');raise exception 'duplicate';exception when unique_violation then null;end;
 p2:=(public.cp_create_profile_parcel('{"sender":{"name":"A","address":"Exemple","city":"Lyon"},"recipient":{"name":"B","address":"Exemple","city":"Rabat"}}',b,f,v)->>'id')::uuid;
 perform public.cp_advance_parcel(p2,'draft',p_receipt_given=>true);
 perform public.cp_record_parcel_inspection(p2,0,0,'accepted','');
 perform public.cp_advance_parcel(p2,'received');
 begin perform public.cp_advance_parcel(p2,'labelled','Texte arbitraire',p_scanned_id=>p2);raise exception 'legacy scan bypass';exception when invalid_parameter_value then null;end;
 begin perform public.cp_advance_parcel_to_reserve(p2,0,other_id,p2);raise exception 'cross-office scan';exception when invalid_parameter_value then null;end;
 begin perform public.cp_advance_parcel_to_reserve(p2,0,local_id,p);raise exception 'missing matching scan';exception when invalid_parameter_value then null;end;
 result:=public.cp_advance_parcel_to_reserve(p2,0,local_id,p2);
 if result->>'status'<>'stored' or result#>>'{events,2,location}'<>'Réserve nord' then raise exception 'first named storage failed';end if;
 opts:=public.cp_admin_parcel_storage_options(p);
 if opts#>>'{reserve_catalogue,reserves,0,id}' is distinct from local_id::text or opts->>'location'<>'Bac B2'
 then raise exception 'configuration rewrote history or exposed foreign reserves';end if;
 begin perform public.cp_admin_move_parcel_to_reserve(p,0,1,other_id,'Mauvais bureau',true);raise exception 'foreign reserve';exception when invalid_parameter_value then null;end;
 begin perform public.cp_admin_move_parcel_storage(p,0,1,'Inventée','Texte arbitraire',true);raise exception 'free text circumvented';exception when invalid_parameter_value then null;end;
 begin perform public.cp_admin_move_parcel_to_reserve(p,0,1,local_id,'Pas de présence',false);raise exception 'missing attestation';exception when invalid_parameter_value then null;end;
 result:=public.cp_admin_move_parcel_to_reserve(p,0,1,local_id,'Rangement confirmé',true);
 if result->>'storage_location'<>'Réserve nord' or result->>'storage_revision'<>'2' or result#>>'{events,2,location}'<>'Bac A1'
  or result->>'status'<>'stored' or result->>'depot_site_id'<>b::text then raise exception 'move touched prior event, routing or status';end if;
 perform public.cp_admin_set_reserve_active(a,local_id,true,false);
 opts:=public.cp_admin_parcel_storage_options(p);
 if opts#>>'{reserve_catalogue,configured}'<>'true' or opts#>'{reserve_catalogue,reserves}'<>'[]'::jsonb or opts->>'location'<>'Réserve nord'
 then raise exception 'disabled reserve lost stored location or allowed bypass';end if;
 begin perform public.cp_admin_move_parcel_to_reserve(p,0,2,local_id,'Réserve retirée',true);raise exception 'inactive selected';exception when invalid_parameter_value then null;end;
 begin perform public.cp_admin_set_reserve_active(a,local_id,true,true);raise exception 'stale reserve state';exception when serialization_failure then null;end;
 perform public.cp_admin_set_reserve_active(a,local_id,false,true);
 if (public.cp_admin_office_reserves(a)#>>'{0,active}')::boolean is distinct from true then raise exception 'reactivation failed';end if;
 perform set_config('request.jwt.claim.sub',outside::text,true);
 begin perform public.cp_admin_office_reserves(a);raise exception 'foreign office access';exception when insufficient_privilege then null;end;
 begin perform public.cp_admin_move_parcel_to_reserve(p,0,2,local_id,'Colis étranger',true);raise exception 'foreign parcel move';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',driver::text,true);
 begin perform public.cp_admin_office_reserves(a);raise exception 'driver can read private catalogue';exception when insufficient_privilege then null;end;
end $$;
reset role;
do $$ begin
 if (select count(*) from cp_private.parcel_storage_moves where actor_id='eb100000-0000-4000-8000-000000000001')<>2
 then raise exception 'moves lost or unauthorized move accepted';end if;
end $$;
rollback;
