begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('e9300000-0000-4000-8000-00000000000'||g)::uuid,'roles-'||g||'@example.invalid',now(),false from generate_series(1,6) g;
insert into cp_private.sites(id,name,kind) values ('e9310000-0000-4000-8000-000000000001','Test équipe','both');
insert into cp_private.actors(user_id,operator_id,role,site_id)
select ('e9300000-0000-4000-8000-00000000000'||g)::uuid,
 case when g=2 then 'TR-9802' when g=4 then 'DP-9804' else 'TG-980'||g::text end,
 case when g=2 then 'carrier' when g=4 then 'depot' else 'agency' end,'e9310000-0000-4000-8000-000000000001'::uuid
 from generate_series(1,5) g;
insert into cp_private.team_admins(user_id,role) values
 ('e9300000-0000-4000-8000-000000000001','dev_admin'),
 ('e9300000-0000-4000-8000-000000000005','tata_admin'),
 ('e9300000-0000-4000-8000-000000000006','tata_admin');
insert into cp_private.team_invites(email,operator_id,role,site_id,token_hash,created_by)
values ('roles-6@example.invalid','TR-9806','carrier','e9310000-0000-4000-8000-000000000001',
 sha256(convert_to(repeat('a',64),'UTF8')),'e9300000-0000-4000-8000-000000000001');
set local role anon;
do $$ begin
 begin perform public.cp_admin_update_existing_operator(null,null,null,null,null,null,null,null); raise exception 'anon'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$
declare
 owner constant uuid:='e9300000-0000-4000-8000-000000000001';
 driver constant uuid:='e9300000-0000-4000-8000-000000000002';
 clerk constant uuid:='e9300000-0000-4000-8000-000000000003';
 depot constant uuid:='e9300000-0000-4000-8000-000000000004';
 tata constant uuid:='e9300000-0000-4000-8000-000000000005';
 office constant uuid:='e9310000-0000-4000-8000-000000000001';
 d constant jsonb:='{"sender":{"name":"A","address":"Exemple","city":"Test"},"recipient":{"name":"B","address":"Exemple","city":"Test"}}';
 saved jsonb; before jsonb; profile uuid; parcel uuid; invitation jsonb; who uuid;
begin
 perform set_config('request.jwt.claim.sub',owner::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 begin
  perform public.cp_admin_update_existing_operator(driver,'TG-9802','agency',office,true,null,null,'{}'); raise exception 'MFA bypass';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 foreach who in array array[driver,depot] loop
  begin
   perform public.cp_admin_invite_owner_account(who); raise exception 'admin invitation on mixed role';
  exception when invalid_parameter_value then null; end;
 end loop;
 -- Nor can the legacy team claim grant the driver role to an admin-only UID.
 perform set_config('request.jwt.claim.sub','e9300000-0000-4000-8000-000000000006',true);
 begin
  perform public.cp_claim_invite(repeat('a',64)); raise exception 'admin-only account accepted a mixed role';
 exception when insufficient_privilege then null; end;
 if public.cp_my_actor() is not null or public.cp_my_admin()->>'role' is distinct from 'tata_admin' then
  raise exception 'existing admin access changed'; end if;
 perform set_config('request.jwt.claim.sub',owner::text,true);
 -- Legacy code invitations cannot grant a driver admin powers either.
 invitation:=public.cp_admin_invite_owner('roles-2@example.invalid');
 perform set_config('request.jwt.claim.sub',driver::text,true);
 begin
  perform public.cp_claim_invite(invitation->>'token'); raise exception 'legacy mixed activation succeeded';
 exception when insufficient_privilege then null; end;
 if public.cp_my_admin() is not null then raise exception 'mixed admin'; end if;
 perform set_config('request.jwt.claim.sub',owner::text,true);
 perform public.cp_admin_revoke_owner(p_invite_id=>(invitation->>'id')::uuid);
 profile:=(public.cp_save_transport_profile('Un','Transport','','',null,office)->>'id')::uuid;
 perform public.cp_link_transport_account(profile,driver);
 before:=jsonb_build_object('operator_id','TR-9802','role','carrier','site_id',office,'active',true,'first_name',null,'last_name',null);
 begin
  perform public.cp_admin_update_operator(driver,'TG-9802','agency',office,true); raise exception 'old setter leaves fleet link';
 exception when sqlstate '55000' then if sqlerrm<>'CP_ACCOUNT_FLEET_LINKED' then raise; end if;
 end;
 parcel:=(public.cp_create_profile_parcel(d,office,profile,null)->>'id')::uuid;
 begin
  perform public.cp_admin_update_existing_operator(driver,'TR-9802','carrier',office,false,null,null,before); raise exception 'disabling driver strands parcel';
 exception when sqlstate '55000' then if sqlerrm<>'CP_ACCOUNT_OPEN_PARCELS' then raise; end if;
 end;
 perform public.cp_admin_assign_carrier(parcel,null);
 perform public.cp_link_transport_account(profile,null);
 saved:=public.cp_admin_update_existing_operator(driver,'TG-9802','agency',office,true,null,null,before);
 if saved->>'user_id' is distinct from driver::text or saved->>'role' is distinct from 'agency'
  or saved->>'operator_id' is distinct from 'TG-9802' then raise exception 'wrong account: %',saved; end if;
 begin
  perform public.cp_admin_update_existing_operator(driver,'DP-9802','depot',office,true,null,null,before); raise exception 'stale overwrite';
 exception when serialization_failure then null; end;
 perform set_config('request.jwt.claim.sub',driver::text,true);
 if public.cp_my_actor()->>'role' is distinct from 'agency' or public.cp_my_admin() is not null
 then raise exception 'mixed or unapplied role'; end if;
 perform set_config('request.jwt.claim.sub',tata::text,true);
 begin
  perform public.cp_admin_invite_owner_account(driver); raise exception 'Tata admin can promote';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',owner::text,true);
 invitation:=public.cp_admin_invite_owner_account(driver);
 begin
  perform public.cp_admin_update_operator(driver,'TR-9802','carrier',office,true); raise exception 'mixed pending invitation';
 exception when sqlstate '55000' then if sqlerrm<>'CP_ACCOUNT_PENDING_ADMIN' then raise; end if;
 end;
 perform public.cp_admin_revoke_owner(p_invite_id=>(invitation->>'id')::uuid);
 perform public.cp_admin_set_parcel_contact_permission(clerk,office,true,false);
 before:=jsonb_build_object('operator_id','TG-9803','role','agency','site_id',office,'active',true,'first_name',null,'last_name',null);
 perform public.cp_admin_update_existing_operator(clerk,'TR-9803','carrier',office,true,null,null,before);
 perform set_config('request.jwt.claim.sub',clerk::text,true);
 if public.cp_my_actor()->>'role' is distinct from 'carrier' or public.cp_my_parcel_permissions()->>'correct_contacts' IS DISTINCT FROM 'false' then
  raise exception 'old clerk grants survived role change'; end if;
end $$;
rollback;
