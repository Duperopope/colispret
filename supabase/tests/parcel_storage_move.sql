begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('ea100000-0000-4000-8000-00000000000'||g)::uuid,'storage-'||g||'@example.invalid',now(),false from generate_series(1,4) g;
insert into cp_private.sites(id,name,kind) values
 ('ea200000-0000-4000-8000-000000000001','Test départ','both'),
 ('ea200000-0000-4000-8000-000000000002','Test arrivée','both');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('ea100000-0000-4000-8000-000000000001','TG-880411','agency','ea200000-0000-4000-8000-000000000001'),
 ('ea100000-0000-4000-8000-000000000002','TR-880412','carrier','ea200000-0000-4000-8000-000000000001'),
 ('ea100000-0000-4000-8000-000000000003','DP-880413','depot','ea200000-0000-4000-8000-000000000002'),
 ('ea100000-0000-4000-8000-000000000004','TG-880414','agency','ea200000-0000-4000-8000-000000000002');
insert into cp_private.team_admins(user_id,role) values ('ea100000-0000-4000-8000-000000000001','dev_admin'),('ea100000-0000-4000-8000-000000000004','tata_admin');
insert into cp_private.office_profiles(site_id,country) values('ea200000-0000-4000-8000-000000000001','France');
set local role anon;
do $$ begin
 begin perform public.cp_admin_parcel_storage_options(null);raise exception 'anonymous';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role authenticated;
do $$
declare
 agency constant uuid:='ea100000-0000-4000-8000-000000000001';
 driver constant uuid:='ea100000-0000-4000-8000-000000000002';
 depot constant uuid:='ea100000-0000-4000-8000-000000000003';
 outsider constant uuid:='ea100000-0000-4000-8000-000000000004';
 a constant uuid:='ea200000-0000-4000-8000-000000000001';
 b constant uuid:='ea200000-0000-4000-8000-000000000002';
 f uuid; v uuid; p uuid; result jsonb; state jsonb; tracked jsonb; tracking text;
begin
 perform set_config('request.jwt.claim.sub',agency::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 f:=(public.cp_save_transport_profile('Test','Transport','','',null,a)->>'id')::uuid;
 v:=(public.cp_save_transport_vehicle(f,'VH-041','')->>'id')::uuid;
 perform public.cp_link_transport_account(f,driver);
 p:=(public.cp_create_profile_parcel('{"sender":{"name":"A","address":"Exemple","city":"Lyon"},"recipient":{"name":"B","address":"Exemple","city":"Rabat"}}',b,f,v)->>'id')::uuid;
 perform public.cp_configure_pickup_v1(a,true,0);
 result:=public.cp_advance_parcel(p,'draft',p_receipt_given=>true);
 tracking:=result->>'tracking_number';
 perform public.cp_record_parcel_inspection(p,0,0,'accepted','');
 perform public.cp_advance_parcel(p,'received');
 perform public.cp_advance_parcel(p,'labelled','Bac A1',p_scanned_id=>p);
 tracked:=public.cp_track_public(tracking);
 perform public.cp_confirm_pickup_release_v1(p,p);
 state:=public.cp_admin_parcel_storage_options(p);
 if state->>'location'<>'Bac A1' or state->>'revision'<>'0' or state->>'eligible'<>'true'
 then raise exception 'old stored parcel does not show original shelf';end if;
 perform set_config('request.jwt.claim.sub',outsider::text,true);
 begin perform public.cp_admin_move_parcel_storage(p,0,0,'Bac B2','Déplacement',true);raise exception 'foreign office';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',agency::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 begin perform public.cp_admin_move_parcel_storage(p,0,0,'Bac B2','Pas de MFA',true);raise exception 'missing MFA';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 begin perform public.cp_admin_move_parcel_storage(p,0,0,'Bac B2','Pas de présence',false);raise exception 'missing attestation';exception when invalid_parameter_value then null;end;
 result:=public.cp_admin_move_parcel_storage(p,0,0,'Bac B2','Déplacement confirmé',true);
 if result->>'storage_location'<>'Bac B2' or result->>'storage_revision'<>'1' or result->>'status'<>'stored'
  or result#>>'{events,2,location}'<>'Bac A1' or result->>'depot_site_id'<>b::text or public.cp_track_public(tracking) is distinct from tracked
 then raise exception 'move touched original scan, status, public tracking or routing';end if;
 begin perform public.cp_admin_move_parcel_storage(p,0,0,'Bac C2','Onglet périmé',true);raise exception 'stale revision accepted';exception when serialization_failure then null;end;
 perform set_config('request.jwt.claim.sub',driver::text,true);
 if public.cp_get_parcel(p)->>'storage_location'<>'Bac B2' then raise exception 'driver does not see current shelf';end if;
 begin perform public.cp_admin_parcel_storage_options(p);raise exception 'driver accessed private history';exception when insufficient_privilege then null;end;
 begin perform public.cp_advance_parcel(p,'stored',p_scanned_id=>p);raise exception 'prior handoff authorization still valid';exception when sqlstate 'CPR01' then null;end;
 perform set_config('request.jwt.claim.sub',agency::text,true);
 perform public.cp_correct_parcel_status(p,'stored',0,'Correction du stockage',true,'labelled');
 result:=public.cp_advance_parcel(p,'labelled',p_expected_revision=>1,p_location=>'Bac C3',p_scanned_id=>p);
 if result ? 'storage_location' or result->>'storage_revision'<>'1' or result#>>'{events,2,location}'<>'Bac C3'
 then raise exception 'old move leaked into newly scanned shelf';end if;
 begin perform public.cp_admin_move_parcel_storage(p,0,1,'Bac D4','Ancien scan',true);raise exception 'stale physical stage revision';exception when serialization_failure then null;end;
 result:=public.cp_admin_move_parcel_storage(p,1,1,'Bac D4','Déplacement recontrôlé',true);
 state:=public.cp_admin_parcel_storage_options(p);
 if result->>'storage_location'<>'Bac D4' or result->>'storage_revision'<>'2' or state#>>'{history,0,previous_location}'<>'Bac C3'
  or state#>>'{history,1,previous_location}'<>'Bac A1' then raise exception 'append-only history wrong';end if;
 perform public.cp_confirm_pickup_release_v1(p,p);
 perform set_config('request.jwt.claim.sub',driver::text,true);
 perform public.cp_advance_parcel(p,'stored',p_expected_revision=>1,p_scanned_id=>p);
 perform set_config('request.jwt.claim.sub',agency::text,true);
 if public.cp_admin_parcel_storage_options(p)->>'eligible'<>'false' then raise exception 'post-pickup still editable';end if;
 begin perform public.cp_admin_move_parcel_storage(p,1,2,'Bac E5','Trop tard',true);raise exception 'post-pickup edit';exception when object_not_in_prerequisite_state then null;end;
end $$;
reset role;
do $$ begin
 if (select count(*) from cp_private.parcel_storage_moves where actor_id='ea100000-0000-4000-8000-000000000001')<>2
 then raise exception 'unexpected audit count';end if;
end $$;
rollback;
