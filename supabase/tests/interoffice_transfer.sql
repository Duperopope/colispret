begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('eb100000-0000-4000-8000-00000000000'||g)::uuid,'transfer-'||g||'@example.invalid',now(),false from generate_series(1,7) g;
insert into cp_private.sites(id,name,kind) values
 ('eb200000-0000-4000-8000-000000000001','Test départ','both'),
 ('eb200000-0000-4000-8000-000000000002','Bureau suivant','both'),
 ('eb200000-0000-4000-8000-000000000003','Bureau Maroc','both');
insert into cp_private.office_profiles(site_id,country) values
 ('eb200000-0000-4000-8000-000000000001','France'),
 ('eb200000-0000-4000-8000-000000000002','FR'),
 ('eb200000-0000-4000-8000-000000000003','Maroc');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('eb100000-0000-4000-8000-000000000001','TG-880421','agency','eb200000-0000-4000-8000-000000000001'),
 ('eb100000-0000-4000-8000-000000000002','TR-880422','carrier','eb200000-0000-4000-8000-000000000001'),
 ('eb100000-0000-4000-8000-000000000003','TG-880423','agency','eb200000-0000-4000-8000-000000000002'),
 ('eb100000-0000-4000-8000-000000000004','TR-880424','carrier','eb200000-0000-4000-8000-000000000002'),
 ('eb100000-0000-4000-8000-000000000005','TG-880425','agency','eb200000-0000-4000-8000-000000000003'),
 ('eb100000-0000-4000-8000-000000000006','DP-880426','depot','eb200000-0000-4000-8000-000000000003'),
 ('eb100000-0000-4000-8000-000000000007','TG-880427','agency','eb200000-0000-4000-8000-000000000001');
insert into cp_private.team_admins(user_id,role) values
 ('eb100000-0000-4000-8000-000000000001','dev_admin'),
 ('eb100000-0000-4000-8000-000000000003','tata_admin'),
 ('eb100000-0000-4000-8000-000000000005','tata_admin');
set local role anon;
do $$ begin
 begin perform public.cp_office_transfer_queue();raise exception 'anonymous';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role authenticated;
do $$
declare
 root constant text:='eb100000-0000-4000-8000-000000000001'; driver_old constant text:='eb100000-0000-4000-8000-000000000002';
 receiver constant text:='eb100000-0000-4000-8000-000000000003'; driver_new constant text:='eb100000-0000-4000-8000-000000000004';
 outsider constant text:='eb100000-0000-4000-8000-000000000005'; colleague constant text:='eb100000-0000-4000-8000-000000000007';
 src constant uuid:='eb200000-0000-4000-8000-000000000001'; dst constant uuid:='eb200000-0000-4000-8000-000000000002';
 depot constant uuid:='eb200000-0000-4000-8000-000000000003';
 contacts constant jsonb:='{"sender":{"name":"A","address":"Exemple","city":"Test"},"recipient":{"name":"B","address":"Exemple","city":"Test"}}';
 f uuid; v uuid; target_f uuid; target_v uuid; reserve uuid; p uuid; group_p uuid;
 tracking text; t uuid; result jsonb; info jsonb; public_before jsonb; scan uuid; stale_scan uuid;
begin
 perform set_config('request.jwt.claim.sub',root,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 f:=(public.cp_save_transport_profile('Test','Source','','',null,src)->>'id')::uuid;
 v:=(public.cp_save_transport_vehicle(f,'VH-046S','')->>'id')::uuid;
 perform public.cp_link_transport_account(f,driver_old::uuid);
 perform public.cp_configure_pickup_v1(src,true,0);
 perform set_config('request.jwt.claim.sub',receiver,true);
 target_f:=(public.cp_save_transport_profile('Test','Cible','','',null,dst)->>'id')::uuid;
 target_v:=(public.cp_save_transport_vehicle(target_f,'VH-046T','')->>'id')::uuid;
 perform public.cp_link_transport_account(target_f,driver_new::uuid);
 reserve:=(public.cp_admin_add_reserve(dst,'Bac cible')->>'id')::uuid;
 perform set_config('request.jwt.claim.sub',root,true);
 result:=public.cp_create_profile_parcel(contacts,depot,f,v);
 p:=(result->>'id')::uuid; tracking:=result->>'tracking_number';
 result:=public.cp_create_deposit_receipt(gen_random_uuid(),contacts,'[{"ref":"Un"},{"ref":"Deux"}]',depot,f,v);
 group_p:=(result#>>'{parcels,0,id}')::uuid;
 perform public.cp_advance_parcel(group_p,'draft',p_receipt_given=>true);
 perform public.cp_record_parcel_inspection(group_p,0,0,'accepted','');
 perform public.cp_advance_parcel(group_p,'received');perform public.cp_advance_parcel(group_p,'labelled','Bac A1',p_scanned_id=>group_p);
 if public.cp_office_transfer_options(group_p)->>'blocked'<>'grouped' then raise exception 'group was accepted';end if;
 perform public.cp_advance_parcel(p,'draft',p_receipt_given=>true);
 perform public.cp_record_parcel_inspection(p,0,0,'accepted','');
 perform public.cp_advance_parcel(p,'received');perform public.cp_advance_parcel(p,'labelled','Bac A1',p_scanned_id=>p);
 public_before:=public.cp_track_public(tracking);
 info:=public.cp_office_transfer_options(p);
 if info->>'eligible'<>'true' or jsonb_array_length(info->'targets')<>1 or info#>>'{targets,0,id}'<>dst::text
 then raise exception 'incorrect same-country choices: %',info;end if;
 begin perform public.cp_request_office_transfer(p,depot,0,'Mauvaise frontière',0);raise exception 'cross-country transfer';
 exception when invalid_parameter_value then null;end;
 perform public.cp_confirm_pickup_release_v1(p,p);
 result:=public.cp_request_office_transfer(p,dst,0,'Déplacement vérifié',0);
 t:=(result->>'id')::uuid;
 if result->>'state'<>'requested' or result->>'revision'<>'1' or public.cp_get_parcel(p)#>>'{open_office_transfer,id}'<>t::text
  or jsonb_array_length(public.cp_office_transfer_queue()->'transfers')<>1
 then raise exception 'missing open transfer or queue';end if;
 begin perform public.cp_confirm_pickup_release_v1(p,p);raise exception 'new pickup grant while pending';
 exception when object_not_in_prerequisite_state then null;end;
 perform set_config('request.jwt.claim.sub',driver_old,true);
 if public.cp_get_parcel(p) is not null then raise exception 'old driver can see pending parcel';end if;
 begin perform public.cp_advance_parcel(p,'stored',p_scanned_id=>p);raise exception 'old driver pickup during transfer';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',root,true);
 perform public.cp_act_office_transfer(t,1,'cancel',p_reason=>'Préparation annulée');
 begin perform public.cp_request_office_transfer(p,dst,0,'Onglet périmé',0);raise exception 'stale cancelled request accepted again';
 exception when serialization_failure then null;end;
 result:=public.cp_request_office_transfer(p,dst,0,'Nouvelle préparation',1);
 t:=(result->>'id')::uuid;
 begin perform public.cp_scan_office_transfer(t,'dispatch',group_p);raise exception 'wrong parcel QR';exception when invalid_parameter_value then null;end;
 scan:=(public.cp_scan_office_transfer(t,'dispatch',p)->>'scan_ticket')::uuid;
 stale_scan:=scan;
 scan:=(public.cp_scan_office_transfer(t,'dispatch',p)->>'scan_ticket')::uuid;
 begin perform public.cp_act_office_transfer(t,1,'dispatch',stale_scan);raise exception 'old ticket accepted';
 exception when object_not_in_prerequisite_state then null;end;
 perform set_config('request.jwt.claim.sub',colleague,true);
 begin perform public.cp_act_office_transfer(t,1,'dispatch',scan);raise exception 'ticket usable by someone else';
 exception when object_not_in_prerequisite_state then null;end;
 perform set_config('request.jwt.claim.sub',root,true);
 perform public.cp_admin_set_reserve_active(dst,reserve,true,false);
 begin
  perform public.cp_act_office_transfer(t,1,'dispatch',scan);
  raise exception 'dispatched to an office without a usable reserve';
 exception when object_not_in_prerequisite_state then
  if sqlerrm<>'CP_TRANSFER_TARGET_UNREADY' then raise;end if;
 end;
 perform public.cp_admin_set_reserve_active(dst,reserve,false,true);
 result:=public.cp_act_office_transfer(t,1,'dispatch',scan);
 if result->>'state'<>'dispatched' then raise exception 'dispatch missing';end if;
 begin
  perform public.cp_admin_set_reserve_active(dst,reserve,true,false);
  raise exception 'archived the last reserve during a live transfer';
 exception when object_not_in_prerequisite_state then
  if sqlerrm<>'CP_TRANSFER_TARGET_UNREADY' then raise;end if;
 end;
 begin perform public.cp_act_office_transfer(t,1,'dispatch',scan);raise exception 'duplicate dispatch';exception when serialization_failure then null;end;
 begin perform public.cp_act_office_transfer(t,2,'cancel',p_reason=>'Trop tard');raise exception 'cancel during transit';exception when insufficient_privilege then null;end;
 begin perform public.cp_scan_office_transfer(t,'receive',p);raise exception 'self-receipt in source office';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',outsider,true);
 if jsonb_array_length(public.cp_office_transfer_queue()->'transfers')<>0 then raise exception 'leaked queue';end if;
 begin perform public.cp_scan_office_transfer(t,'receive',p);raise exception 'foreign desk receipt';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',receiver,true);
 if public.cp_get_parcel(p) is not null then raise exception 'destination accessed parcel before physical receipt';end if;
 info:=public.cp_office_transfer_receiving_options(t);
 if info#>>'{reserves,0,id}'<>reserve::text or info#>>'{profiles,0,id}'<>target_f::text then raise exception 'receiving choices wrong %',info;end if;
 scan:=(public.cp_scan_office_transfer(t,'receive',p)->>'scan_ticket')::uuid;
 begin perform public.cp_act_office_transfer(t,2,'receive',scan,p_profile_id=>f,p_reserve_id=>reserve);raise exception 'foreign transport accepted';
 exception when invalid_parameter_value then null;end;
 begin perform public.cp_act_office_transfer(t,2,'receive',scan,p_storage_location=>'Free text',p_profile_id=>target_f);raise exception 'named reserve bypassed';
 exception when invalid_parameter_value then null;end;
 result:=public.cp_act_office_transfer(t,2,'receive',scan,p_profile_id=>target_f,p_vehicle_id=>target_v,p_reserve_id=>reserve);
 if result->>'state'<>'received' or result->>'revision'<>'3' then raise exception 'receipt missing';end if;
 begin perform public.cp_act_office_transfer(t,2,'receive',scan,p_profile_id=>target_f,p_reserve_id=>reserve);raise exception 'duplicate arrival';
 exception when serialization_failure then null;end;
 result:=public.cp_get_parcel(p);
 if result->>'source_site_id'<>dst::text or result->>'receipt_origin_site_id'<>src::text or result->>'depot_site_id'<>depot::text
  or result->>'storage_location'<>'Bac cible' or result->>'status'<>'stored' or result->>'status_revision'<>'1'
  or result->>'carrier_user_id' is not null or result#>>'{transport,profile_id}'<>target_f::text
  or result#>>'{events,2,location}'<>'Bac A1' or public.cp_track_public(tracking) is distinct from public_before
 then raise exception 'receipt failed to preserve history, proof, tracking or routing: %',result;end if;
 info:=public.cp_admin_parcel_storage_options(p);
 if info->>'eligible'<>'true' or info->>'location'<>'Bac cible' then raise exception 'cannot continue adjusting reserve after transfer';end if;
 if public.cp_parcel_status_correction(p)->>'eligible'<>'false' then raise exception 'offered old rewind';end if;
 begin perform public.cp_correct_parcel_status(p,'stored',1,'Tentative de rewind',true,'labelled');raise exception 'old custody rewritten';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',root,true);
 if public.cp_get_parcel(p) is not null or jsonb_array_length(public.cp_office_transfer_queue(true)->'transfers')<>2 then raise exception 'origin scope or history wrong';end if;
 perform set_config('request.jwt.claim.sub',driver_new,true);
 if public.cp_get_parcel(p) is not null then raise exception 'new driver auto-assigned without explicit approval';end if;
 perform set_config('request.jwt.claim.sub',receiver,true);
 perform public.cp_admin_assign_carrier_checked(p,driver_new::uuid,null,target_f,'stored');
 perform set_config('request.jwt.claim.sub',driver_old,true);
 if public.cp_get_parcel(p) is not null then raise exception 'old driver retained access';end if;
 perform set_config('request.jwt.claim.sub',driver_new,true);
 if public.cp_get_parcel(p)->>'storage_location'<>'Bac cible' then raise exception 'new driver cannot find reserve';end if;
 result:=public.cp_advance_parcel(p,'stored',p_expected_revision=>1,p_scanned_id=>p);
 if result->>'status'<>'collected' then raise exception 'shipment stuck after transfer';end if;
end $$;
reset role;
do $$begin
 if (select count(*) from cp_private.office_transfer_events)<>5 then raise exception 'missing immutable audit';end if;
end$$;
rollback;
