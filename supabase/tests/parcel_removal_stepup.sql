begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('f0100000-0000-4000-8000-00000000000'||g)::uuid,'removal-'||g||'@example.invalid',now(),false from generate_series(1,5) g;
insert into auth.sessions(id,user_id)
select ('f0300000-0000-4000-8000-00000000000'||g)::uuid,'f0100000-0000-4000-8000-000000000001'::uuid from generate_series(1,6) g;
insert into cp_private.sites(id,name,kind) values
 ('f0200000-0000-4000-8000-000000000001','Test départ','both'),
 ('f0200000-0000-4000-8000-000000000002','Bureau distinct','both');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('f0100000-0000-4000-8000-000000000001','TG-908001','agency','f0200000-0000-4000-8000-000000000001'),
 ('f0100000-0000-4000-8000-000000000002','TG-908002','agency','f0200000-0000-4000-8000-000000000001'),
 ('f0100000-0000-4000-8000-000000000003','TG-908003','agency','f0200000-0000-4000-8000-000000000002'),
 ('f0100000-0000-4000-8000-000000000004','TR-908004','carrier','f0200000-0000-4000-8000-000000000001'),
 ('f0100000-0000-4000-8000-000000000005','DP-908005','depot','f0200000-0000-4000-8000-000000000002');
insert into cp_private.team_admins(user_id,role) values
 ('f0100000-0000-4000-8000-000000000001','dev_admin'),
 ('f0100000-0000-4000-8000-000000000003','dev_admin');
set local role anon;
do $$begin
 begin perform public.cp_admin_apply_parcel_removal(null,'delete',0,'draft',0,'Fictif'); raise exception 'anonymous'; exception when insufficient_privilege then null; end;
end$$;
reset role;
set local role authenticated;
do $$
declare
 root constant text:='f0100000-0000-4000-8000-000000000001'; staff constant text:='f0100000-0000-4000-8000-000000000002';
 other constant text:='f0100000-0000-4000-8000-000000000003'; driver constant text:='f0100000-0000-4000-8000-000000000004';
 depot_user constant text:='f0100000-0000-4000-8000-000000000005';
 office constant uuid:='f0200000-0000-4000-8000-000000000001'; depot constant uuid:='f0200000-0000-4000-8000-000000000002';
 contacts constant jsonb:='{"sender":{"name":"A","address":"Exemple","city":"Test"},"recipient":{"name":"B","address":"Exemple","city":"Test"}}';
 profile uuid; v uuid; p uuid; second_p uuid; live_p uuid; managed_p uuid; result jsonb; tracking text; snapshot jsonb;
 t int:=floor(extract(epoch from clock_timestamp())); opts jsonb; proof jsonb; good jsonb; actor text;
begin
 perform set_config('request.jwt.claim.sub',root,true);
 good:=jsonb_build_object('aal','aal2','session_id','f0300000-0000-4000-8000-000000000001','amr',jsonb_build_array(
  jsonb_build_object('method','totp','timestamp',t),jsonb_build_object('method','password','timestamp',t-3)));
 perform set_config('request.jwt.claims',good::text,true);
 profile:=(public.cp_save_transport_profile('Test','Transport','','',null,office)->>'id')::uuid;
 perform public.cp_link_transport_account(profile,driver::uuid);
 v:=(public.cp_save_transport_vehicle(profile,'VH-038','')->>'id')::uuid;
 result:=public.cp_create_profile_parcel(contacts,depot,profile,v);
 p:=(result->>'id')::uuid; tracking:=result->>'tracking_number';
 second_p:=(public.cp_create_profile_parcel(contacts,depot,profile,v)->>'id')::uuid;
 opts:=public.cp_admin_parcel_removal_options(p);
 if opts->>'action'<>'delete' then raise exception 'empty draft not deletable'; end if;
 begin perform public.cp_delete_parcel_draft(p,tracking);raise exception 'legacy bypass';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 begin perform public.cp_admin_apply_parcel_removal(p,'delete',0,'draft',0,'Pas de AMR');raise exception 'missing AMR accepted';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims',jsonb_set(good,'{amr,1,timestamp}',to_jsonb(t-140))::text,true);
 begin perform public.cp_admin_apply_parcel_removal(p,'delete',0,'draft',0,'Ancien password');raise exception 'stale password accepted';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims',jsonb_set(good,'{amr,1,method}','"otp"')::text,true);
 begin perform public.cp_admin_apply_parcel_removal(p,'delete',0,'draft',0,'Sans password');raise exception 'OTP instead of password accepted';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims',jsonb_set(good,'{session_id}','"f0300000-0000-4000-8000-000000000099"')::text,true);
 begin perform public.cp_admin_apply_parcel_removal(p,'delete',0,'draft',0,'Session absente');raise exception 'unlive session accepted';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims',good::text,true);
 foreach actor in array array[staff,other,driver,depot_user] loop
  perform set_config('request.jwt.claim.sub',actor,true);
  begin perform public.cp_admin_apply_parcel_removal(p,'delete',0,'draft',0,'Rôle interdit');raise exception 'wrong role or site accepted';
  exception when insufficient_privilege then null;end;
 end loop;
 perform set_config('request.jwt.claim.sub',root,true);
 begin perform public.cp_admin_apply_parcel_removal(p,'delete',4,'draft',0,'Onglet périmé');raise exception 'stale revision accepted';
 exception when serialization_failure then null;end;
 result:=public.cp_admin_apply_parcel_removal(p,'delete',0,'draft',0,'Erreur de saisie');
 if result->>'action'<>'delete' or public.cp_get_parcel(p) is not null then raise exception 'draft not deleted'; end if;
 begin perform public.cp_admin_apply_parcel_removal(second_p,'delete',0,'draft',0,'Même session');raise exception 'replayed Auth proof';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims',jsonb_set(good,'{session_id}','"f0300000-0000-4000-8000-000000000002"')::text,true);
 live_p:=second_p;
 result:=public.cp_advance_parcel(live_p,'draft',p_receipt_given=>true);
 tracking:=result->>'tracking_number';
 if public.cp_admin_parcel_removal_options(live_p)->>'blocked'<>'active' then raise exception 'physical parcel could be hidden'; end if;
 begin perform public.cp_admin_apply_parcel_removal(live_p,'archive',0,'received',0,'Physiquement présent');raise exception 'active parcel archived';
 exception when object_not_in_prerequisite_state then null;end;
 perform public.cp_record_parcel_inspection(live_p,0,0,'accepted','');
 perform public.cp_advance_parcel(live_p,'received');
 perform public.cp_advance_parcel(live_p,'labelled',p_location=>'A-01',p_scanned_id=>live_p);
 perform set_config('request.jwt.claim.sub',driver,true);
 perform public.cp_advance_parcel(live_p,'stored',p_scanned_id=>live_p);
 perform public.cp_advance_parcel(live_p,'collected');
 perform set_config('request.jwt.claim.sub',depot_user,true);
 perform public.cp_advance_parcel(live_p,'transit',p_location=>'B-01',p_scanned_id=>live_p);
 proof:=jsonb_build_object('shipmentId',live_p::text,'identityChecked',true,'photoSha256',repeat('a',64),'signatureSha256',repeat('b',64),'archiveSha256',repeat('c',64));
 perform public.cp_advance_parcel(live_p,'depot',p_scanned_id=>live_p,p_proof=>proof);
 perform set_config('request.jwt.claim.sub',root,true);
 snapshot:=public.cp_track_public(tracking);
 result:=public.cp_admin_apply_parcel_removal(live_p,'archive',0,'delivered',0,'Dossier terminé');
 if result->>'action'<>'archive' or public.cp_get_parcel(live_p)->>'archived'<>'true'
  or public.cp_track_public(tracking) is distinct from snapshot
  or exists(select from jsonb_array_elements(public.cp_page_parcels()->'parcels') e where e->>'id'=live_p::text)
  or exists(select from jsonb_array_elements(public.cp_list_parcels()) e where e->>'id'=live_p::text)
  or not exists(select from jsonb_array_elements(public.cp_admin_archived_parcels()->'parcels') e where e->>'id'=live_p::text)
 then raise exception 'archive leaked in main list or changed client tracking'; end if;
 begin perform public.cp_admin_apply_parcel_removal(live_p,'restore',1,'delivered',0,'Rejouer Auth');raise exception 'fresh step-up required for restore';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claims',jsonb_set(good,'{session_id}','"f0300000-0000-4000-8000-000000000003"')::text,true);
 result:=public.cp_admin_apply_parcel_removal(live_p,'restore',1,'delivered',0,'Rouvrir au bureau');
 if result->>'action'<>'restore' or public.cp_get_parcel(live_p)->>'archived'<>'false'
  or public.cp_track_public(tracking) is distinct from snapshot
  or not exists(select from jsonb_array_elements(public.cp_page_parcels()->'parcels') e where e->>'id'=live_p::text)
 then raise exception 'restore failed'; end if;
 managed_p:=(public.cp_create_profile_parcel(contacts,depot,profile,v)->>'id')::uuid;
 perform public.cp_set_parcel_management_status(managed_p,0,'draft',0,'inspection','Fiche exemple');
 if public.cp_admin_parcel_removal_options(managed_p)->>'action'<>'archive' then raise exception 'non-empty draft classified for hard delete'; end if;
 perform set_config('request.jwt.claims',jsonb_set(good,'{session_id}','"f0300000-0000-4000-8000-000000000004"')::text,true);
 perform public.cp_admin_apply_parcel_removal(managed_p,'archive',0,'draft',0,'Fiche exemple');
 begin perform public.cp_advance_parcel(managed_p,'draft',p_receipt_given=>true);raise exception 'archived draft reactivated by scan';
 exception when object_not_in_prerequisite_state then null;end;
end $$;
reset role;
do $$begin
 if (select count(*) from cp_private.parcel_removal_auth_usage)<>4
  or (select count(*) from cp_private.admin_audit where action in ('archive','restore','delete_draft')
       and actor_id='f0100000-0000-4000-8000-000000000001')<>4
 then raise exception 'one-use audit missing'; end if;
end$$;
rollback;
