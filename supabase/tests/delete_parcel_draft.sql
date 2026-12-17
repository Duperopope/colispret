-- Only fictitious users and offices. Every test row is rolled back.
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('d1000000-0000-4000-8000-00000000000'||g)::uuid,'draft-'||g||'@example.invalid',now(),false from generate_series(1,6) g;
insert into cp_private.sites(id,name,kind) values
 ('d2000000-0000-4000-8000-000000000001','Test départ','both'),
 ('d2000000-0000-4000-8000-000000000002','Test autre bureau','agency');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('d1000000-0000-4000-8000-000000000001','TG-870001','agency','d2000000-0000-4000-8000-000000000001'),
 ('d1000000-0000-4000-8000-000000000002','TR-870002','carrier','d2000000-0000-4000-8000-000000000001'),
 ('d1000000-0000-4000-8000-000000000003','TG-870003','agency','d2000000-0000-4000-8000-000000000002'),
 ('d1000000-0000-4000-8000-000000000004','TG-870004','agency','d2000000-0000-4000-8000-000000000001'),
 ('d1000000-0000-4000-8000-000000000005','TG-870005','agency','d2000000-0000-4000-8000-000000000001');
insert into cp_private.team_admins(user_id,role) values
 ('d1000000-0000-4000-8000-000000000001','dev_admin'),
 ('d1000000-0000-4000-8000-000000000002','tata_admin'),
 ('d1000000-0000-4000-8000-000000000003','tata_admin'),
 ('d1000000-0000-4000-8000-000000000005','tata_admin'),
 ('d1000000-0000-4000-8000-000000000006','tata_admin');
set local role anon;
do $$
begin
 begin perform public.cp_delete_parcel_draft(null,null); raise exception 'anonymous'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$
declare
 root constant text:='d1000000-0000-4000-8000-000000000001';
 staff constant text:='d1000000-0000-4000-8000-000000000004';
 office constant uuid:='d2000000-0000-4000-8000-000000000001';
 d jsonb:='{"ref":"TEST-123","sender":{"name":"A","address":"Exemple","city":"Test"},"recipient":{"name":"B","address":"Exemple","city":"Test"}}';
 profile uuid; vehicle uuid; parcel uuid; result jsonb; tracking text; k integer;
begin
 perform set_config('request.jwt.claim.sub',root,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 profile:=(public.cp_save_transport_profile('Test','Simulation','','',null,office)->>'id')::uuid;
 vehicle:=(public.cp_save_transport_vehicle(profile,'VEH-TEST-01','Fourgon')->>'id')::uuid;
 perform set_config('request.jwt.claim.sub',staff,true);
 result:=public.cp_create_profile_parcel(d,office,profile,vehicle);
 parcel:=(result->>'id')::uuid; tracking:=result->>'tracking_number';
 -- Staff without elevation, admin with wrong operator role, and admin without an operator.
 foreach k in array array[4,2,6] loop
   perform set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-00000000000'||k,true);
   begin perform public.cp_delete_parcel_draft(parcel,tracking); raise exception 'wrong role'; exception when insufficient_privilege then null; end;
 end loop;
 perform set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000003',true);
 begin perform public.cp_delete_parcel_draft(parcel,tracking); raise exception 'cross-site'; exception when serialization_failure then null; end;
 perform set_config('request.jwt.claim.sub',root,true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 begin perform public.cp_delete_parcel_draft(parcel,tracking); raise exception 'AAL1'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 begin perform public.cp_delete_parcel_draft(parcel,'TEST-123'); raise exception 'wrong tracking'; exception when serialization_failure then null; end;
 if public.cp_delete_parcel_draft(parcel,tracking) is not true then raise exception 'not deleted'; end if;
 if public.cp_get_parcel(parcel) is not null then
   raise exception 'draft still visible'; end if;
 begin perform public.cp_delete_parcel_draft(parcel,tracking); raise exception 'double delete'; exception when serialization_failure then null; end;
 if public.cp_track_public(tracking) is not null then raise exception 'tracking visible'; end if;
 -- Existing directories must survive. Tata admin can also delete a new draft.
 perform set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000005',true);
 result:=public.cp_create_profile_parcel(d,office,profile,vehicle);
 perform public.cp_delete_parcel_draft((result->>'id')::uuid,result->>'tracking_number');
 -- A reception in another session must veto an outdated delete confirmation.
 result:=public.cp_create_profile_parcel(d,office,profile,vehicle);
 parcel:=(result->>'id')::uuid; tracking:=result->>'tracking_number';
 perform public.cp_advance_parcel(parcel,'draft',p_receipt_given=>true);
 begin perform public.cp_delete_parcel_draft(parcel,tracking); raise exception 'received parcel'; exception when serialization_failure then null; end;
 if public.cp_track_public(tracking)->>'status' is distinct from 'received'
  or jsonb_array_length(public.cp_get_parcel(parcel)->'events') is distinct from 1 then raise exception 'lost history'; end if;
end $$;
reset role;
do $$
begin
 if (select count(*) from cp_private.admin_audit where resource='parcels' and action='delete_draft'
  and actor_id in ('d1000000-0000-4000-8000-000000000001','d1000000-0000-4000-8000-000000000005')
  and details='{"site_id":"d2000000-0000-4000-8000-000000000001"}'::jsonb)<>2 then raise exception 'missing or excessive audit'; end if;
end $$;
rollback;
