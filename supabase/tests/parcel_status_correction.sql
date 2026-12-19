begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('e5100000-0000-4000-8000-00000000000'||g)::uuid,'parcel-status-'||g||'@example.invalid',now(),false from generate_series(1,6) g;
insert into cp_private.sites(id,name,kind) values
 ('e5200000-0000-4000-8000-000000000001','Test départ','both'),
 ('e5200000-0000-4000-8000-000000000002','Bureau distinct','both');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('e5100000-0000-4000-8000-000000000001','TG-880501','agency','e5200000-0000-4000-8000-000000000001'),
 ('e5100000-0000-4000-8000-000000000002','TG-880502','agency','e5200000-0000-4000-8000-000000000001'),
 ('e5100000-0000-4000-8000-000000000003','TG-880503','agency','e5200000-0000-4000-8000-000000000002'),
 ('e5100000-0000-4000-8000-000000000004','TR-880504','carrier','e5200000-0000-4000-8000-000000000001'),
 ('e5100000-0000-4000-8000-000000000005','TG-880505','agency','e5200000-0000-4000-8000-000000000001'),
 ('e5100000-0000-4000-8000-000000000006','DP-880506','depot','e5200000-0000-4000-8000-000000000002');
insert into cp_private.team_admins(user_id,role) values
 ('e5100000-0000-4000-8000-000000000001','dev_admin'),
 ('e5100000-0000-4000-8000-000000000003','tata_admin');
set local role anon;
do $$ begin
 begin perform public.cp_parcel_status_correction(null); raise exception 'anonymous correction read'; exception when insufficient_privilege then null; end;
 begin perform public.cp_correct_parcel_status(null,null,null,null,null); raise exception 'anonymous correction write'; exception when insufficient_privilege then null; end;
 begin perform public.cp_correct_parcel_status(null,null,null,null,null,null); raise exception 'anonymous multi correction write'; exception when insufficient_privilege then null; end;
 begin perform public.cp_advance_parcel(null,null,p_expected_revision=>1); raise exception 'anonymous revised stage'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$
declare
 root constant text:='e5100000-0000-4000-8000-000000000001';
 staff constant text:='e5100000-0000-4000-8000-000000000002';
 other constant text:='e5100000-0000-4000-8000-000000000003';
 driver constant text:='e5100000-0000-4000-8000-000000000004';
 colleague constant text:='e5100000-0000-4000-8000-000000000005';
 depot_user constant text:='e5100000-0000-4000-8000-000000000006';
 office constant uuid:='e5200000-0000-4000-8000-000000000001';
 depot constant uuid:='e5200000-0000-4000-8000-000000000002';
 contacts constant jsonb:='{"sender":{"name":"A","address":"Exemple","city":"Test"},"recipient":{"name":"B","address":"Exemple","city":"Test"}}';
 profile uuid; vehicle_id uuid; r jsonb; opts jsonb; first_id uuid; second_id uuid; tracking text; who text; hold_info jsonb;
 receipt_id text;
begin
 perform set_config('request.jwt.claim.sub',root,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 profile:=(public.cp_save_transport_profile('Test','Transport','','',null,office)->>'id')::uuid;
 perform public.cp_link_transport_account(profile,driver::uuid);
 vehicle_id:=(public.cp_save_transport_vehicle(profile,'VH-510','')->>'id')::uuid;
 perform public.cp_configure_pickup_v1(office,true,0);
 perform set_config('request.jwt.claim.sub',staff,true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 r:=public.cp_create_deposit_receipt(gen_random_uuid(),contacts,'[{"ref":"Un"},{"ref":"Deux"}]',depot,profile,vehicle_id);
 first_id:=(r#>>'{parcels,0,id}')::uuid; second_id:=(r#>>'{parcels,1,id}')::uuid; tracking:=r#>>'{parcels,0,tracking_number}'; receipt_id:=r->>'id';
 perform set_config('colispret.status_test_id',first_id::text,true);
 perform public.cp_advance_parcel(first_id,'draft',p_receipt_given=>true);
 perform public.cp_advance_parcel(first_id,'received');
 perform public.cp_advance_parcel(first_id,'labelled',p_location=>'A-01',p_scanned_id=>first_id);
 perform public.cp_confirm_pickup_release_v1(first_id,first_id);
 opts:=public.cp_parcel_status_correction(first_id);
 if opts->>'eligible'<>'true' or opts->>'target'<>'labelled' then raise exception 'author cannot undo their own fresh action'; end if;
 perform set_config('request.jwt.claim.sub',colleague,true);
 begin
  perform public.cp_correct_parcel_status(first_id,'stored',0,'Test collègue',true);
  raise exception 'plain colleague correction not rejected';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',root,true);
 begin
  perform public.cp_correct_parcel_status(first_id,'stored',0,'Admin sans MFA',true);
  raise exception 'admin correction without MFA not rejected';
 exception when insufficient_privilege then null; end;
 foreach who in array array[other,driver,depot_user] loop
  perform set_config('request.jwt.claim.sub',who,true);
  perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
  begin
   perform public.cp_parcel_status_correction(first_id);
   raise exception 'foreign or external role read';
  exception when insufficient_privilege then null; end;
  begin
   perform public.cp_correct_parcel_status(first_id,'stored',0,'Interdit',true);
   raise exception 'foreign or external role wrote';
  exception when insufficient_privilege then null; end;
 end loop;
 perform set_config('request.jwt.claim.sub',staff,true);
 begin
  perform public.cp_correct_parcel_status(first_id,'stored',0,'Pas confirmé',false);
  raise exception 'missing physical confirmation';
 exception when invalid_parameter_value then null; end;
 r:=public.cp_correct_parcel_status(first_id,'stored',0,'Mauvaise zone',true);
 if r->>'status'<>'labelled' or r->>'status_revision'<>'1' or r->>'deposit_receipt_id'<>receipt_id
  or r->>'tracking_number'<>tracking or jsonb_array_length(r->'events')<>2 then raise exception 'incorrect returned revision'; end if;
 if public.cp_get_parcel(second_id)->>'status'<>'draft' or public.cp_get_parcel(second_id) ? 'status_revision'
  or public.cp_get_deposit_receipt(first_id)->>'id'<>receipt_id
  or jsonb_array_length(public.cp_track_public(tracking)->'history')<>1
  then raise exception 'other parcel, receipt or public history mutated'; end if;
 opts:=public.cp_parcel_status_correction(first_id);
 if opts#>>'{history,0,original_location}'<>'A-01' or opts#>>'{history,0,reason}'<>'Mauvaise zone'
 then raise exception 'original scan unavailable'; end if;
 begin
  perform public.cp_advance_parcel(first_id,'labelled',p_location=>'B-02',p_scanned_id=>first_id);
  raise exception 'old handheld bypassed revision';
 exception when serialization_failure then null; end;
 begin
  perform public.cp_advance_parcel(first_id,'labelled',p_expected_revision=>1,p_location=>'B-02',p_scanned_id=>second_id);
  raise exception 'wrong QR passed after rollback';
 exception when invalid_parameter_value then null; end;
 r:=public.cp_advance_parcel(first_id,'labelled',p_expected_revision=>1,p_location=>'B-02',p_scanned_id=>first_id);
 if r#>>'{events,2,location}'<>'B-02' or jsonb_array_length(r->'events')<>3 then raise exception 'repeat scan missing'; end if;
 begin
  perform public.cp_correct_parcel_status(first_id,'stored',0,'Ancienne correction',true);
  raise exception 'old correction accepted after replay';
 exception when serialization_failure then null; end;
 perform set_config('request.jwt.claim.sub',driver,true);
 begin
  perform public.cp_advance_parcel(first_id,'stored',p_expected_revision=>1,p_scanned_id=>first_id);
  raise exception 'pickup clearance survived correction';
 exception when sqlstate 'CPR01' then null; end;
 begin
  perform public.cp_advance_parcel(first_id,'stored',p_scanned_id=>first_id);
  raise exception 'old pickup request after return to stored';
 exception when serialization_failure then null; end;
 perform set_config('request.jwt.claim.sub',root,true);
 hold_info:=public.cp_admin_parcel_operations(first_id);
 perform public.cp_admin_update_parcel_operations(first_id,(hold_info->>'revision')::int,true,'','Sécuriser');
 begin
  perform public.cp_correct_parcel_status(first_id,'stored',1,'Ne pas bouger',true);
  raise exception 'correction bypassed operational hold';
 exception when insufficient_privilege then null; end;
 hold_info:=public.cp_admin_parcel_operations(first_id);
 perform public.cp_admin_update_parcel_operations(first_id,(hold_info->>'revision')::int,false,'','Remettre en route');
 perform public.cp_confirm_pickup_release_v1(first_id,first_id);
 perform set_config('request.jwt.claim.sub',driver,true);
 perform public.cp_advance_parcel(first_id,'stored',p_expected_revision=>1,p_scanned_id=>first_id);
 perform public.cp_advance_parcel(first_id,'collected',p_expected_revision=>1);
 perform set_config('request.jwt.claim.sub',depot_user,true);
 perform public.cp_advance_parcel(first_id,'transit',p_expected_revision=>1,p_location=>'Bureau de test',p_scanned_id=>first_id);
 perform set_config('request.jwt.claim.sub',root,true);
 begin
  perform public.cp_correct_parcel_status(first_id,'depot',1,'Ne pas simuler',true);
  raise exception 'custody can be rewound';
 exception when object_not_in_prerequisite_state then null; end;
 begin
  perform public.cp_correct_parcel_status(first_id,'depot',1,'Ne pas simuler',true,'received');
  raise exception 'new overload rewound verified custody';
 exception when object_not_in_prerequisite_state then null; end;
 perform set_config('request.jwt.claim.sub',staff,true);
 perform public.cp_advance_parcel(second_id,'draft',p_receipt_given=>true);
 perform public.cp_advance_parcel(second_id,'received');
 perform set_config('colispret.status_test_expiry_id',second_id::text,true);
end $$;
reset role;
-- Simulate elapsed time without waiting in the test. This is a rollback-only fixture.
update cp_private.events set at=clock_timestamp()-interval '6 minutes'
where parcel_id=current_setting('colispret.status_test_expiry_id')::uuid and stage=2;
set local role authenticated;
do $$
declare p constant uuid:=current_setting('colispret.status_test_expiry_id')::uuid;
 now_parcel jsonb; opts jsonb; before_tracking jsonb; track_code text; grouped_before text;
begin
 perform set_config('request.jwt.claim.sub','e5100000-0000-4000-8000-000000000002',true);
 if public.cp_parcel_status_correction(p)->>'blocked'<>'not_own_recent' then raise exception 'old action offered to author'; end if;
 begin
  perform public.cp_correct_parcel_status(p,'labelled',0,'Réponse trop tardive',true);
  raise exception 'expired correction accepted';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','e5100000-0000-4000-8000-000000000001',true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 now_parcel:=public.cp_correct_parcel_status(p,'labelled',0,'Correction admin',true);
 if now_parcel->>'status'<>'received' or jsonb_array_length(now_parcel->'events')<>1
 then raise exception 'superadmin could not reverse label only'; end if;
 now_parcel:=public.cp_advance_parcel(p,'received',p_expected_revision=>1);
 if now_parcel->>'status'<>'labelled' or jsonb_array_length(now_parcel->'events')<>2 then raise exception 'label replay incorrect'; end if;
 track_code:=now_parcel->>'tracking_number'; grouped_before:=now_parcel->>'deposit_receipt_id';
 before_tracking:=public.cp_track_public(track_code);
 perform set_config('request.jwt.claim.sub','e5100000-0000-4000-8000-000000000002',true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 perform public.cp_advance_parcel(p,'labelled',p_expected_revision=>1,p_location=>'C-03',p_scanned_id=>p);
 if public.cp_parcel_status_correction(p)->'targets' is distinct from '["labelled"]'::jsonb then raise exception 'staff preview is too broad'; end if;
 begin
  perform public.cp_correct_parcel_status(p,'stored',1,'Retour trop loin',true,'received');
  raise exception 'staff reversed a colleague’s stage';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','e5100000-0000-4000-8000-000000000001',true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 opts:=public.cp_parcel_status_correction(p);
 if opts->'targets' is distinct from '["labelled","received"]'::jsonb then raise exception 'admin targets wrong'; end if;
 begin
  perform public.cp_correct_parcel_status(p,'stored',1,'Annuler le bon',true,'draft');
  raise exception 'signed deposit may not be erased';
 exception when insufficient_privilege then null; end;
 begin
  perform public.cp_correct_parcel_status(p,'stored',1,'Fausse remise',true,'delivered');
  raise exception 'correction manufactured a delivery';
 exception when insufficient_privilege then null; end;
 now_parcel:=public.cp_correct_parcel_status(p,'stored',1,'Stockage et étiquetage à refaire',true,'received');
 if now_parcel->>'status'<>'received' or now_parcel->>'status_revision'<>'3' or jsonb_array_length(now_parcel->'events')<>1
  or now_parcel->>'deposit_receipt_id' is distinct from grouped_before or public.cp_track_public(track_code) is distinct from before_tracking
 then raise exception 'atomic correction changed receipt, public history or event state'; end if;
 opts:=public.cp_parcel_status_correction(p);
 if opts#>>'{history,0,revision}'<>'3' or opts#>>'{history,0,stage}'<>'2' or opts#>>'{history,1,original_location}'<>'C-03'
 then raise exception 'both corrections must preserve originals'; end if;
 perform public.cp_advance_parcel(p,'received',p_expected_revision=>3);
 now_parcel:=public.cp_advance_parcel(p,'labelled',p_expected_revision=>3,p_location=>'D-04',p_scanned_id=>p);
 if now_parcel#>>'{events,2,location}'<>'D-04' or jsonb_array_length(now_parcel->'events')<>3 then raise exception 'two subsequent stage repeats failed'; end if;
 begin
  perform public.cp_correct_parcel_status(p,'stored',1,'Ancien onglet',true,'received');
  raise exception 'old correction accepted after restored stage';
 exception when serialization_failure then null; end;
end $$;
reset role;
do $$
declare parcel constant uuid:=current_setting('colispret.status_test_id')::uuid;
begin
 if (select location from cp_private.events where parcel_id=parcel and stage=3)<>'A-01'
  or (select location from cp_private.parcel_event_replays where parcel_id=parcel and stage=3 and generation=1)<>'B-02'
  or (select count(*) from cp_private.parcel_status_corrections where parcel_id=parcel)<>1
  or (select count(*) from cp_private.pickup_clearances where parcel_id=parcel and revoked_at is not null)<>1
  or (select count(*) from cp_private.pickup_clearances where parcel_id=parcel and used_at is not null)<>1
 then raise exception 'ledger changed unexpectedly'; end if;
 if exists(select from cp_private.parcel_event_replays r join cp_private.parcel_status_corrections c using(parcel_id)
  where r.parcel_id=parcel and (r.at<c.at or r.generation<>c.revision))
 then raise exception 'replay precedes its correction'; end if;
end $$;
rollback;
