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
do $$begin
 begin perform public.cp_get_deposit_receipt(null); raise exception 'anonymous'; exception when insufficient_privilege then null; end;
 if has_function_privilege('anon','public.cp_advance_parcel(uuid,text,integer,boolean,text)','EXECUTE') then raise exception 'anonymous receipt edition'; end if;
end$$;
reset role;
set local role authenticated;
do $$
declare
 root constant text:='d1000000-0000-4000-8000-000000000001';
 staff constant text:='d1000000-0000-4000-8000-000000000004';
 other constant text:='d1000000-0000-4000-8000-000000000003';
 office constant uuid:='d2000000-0000-4000-8000-000000000001';
 contacts jsonb:='{"sender":{"name":"A","address":"Exemple","city":"Test"},"recipient":{"name":"B","address":"Exemple","city":"Test"}}';
 items jsonb:='[{"ref":"Un","weight":2},{"ref":"Deux","weight":4,"handling":["fragile"]}]';
 request uuid:=gen_random_uuid(); profile uuid; group_result jsonb; first_id uuid; second_id uuid; first_tracking text; second_tracking text;
begin
 perform set_config('request.jwt.claim.sub',root,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 profile:=(public.cp_save_transport_profile('Test','Simulation','','',null,office)->>'id')::uuid;
 perform set_config('request.jwt.claim.sub',staff,true);
 begin
  perform public.cp_create_deposit_receipt(gen_random_uuid(),contacts,'[{"ref":"Valid"},{"weight":999999}]',office,profile);
  raise exception 'expected invalid parcel';
 exception when invalid_parameter_value then null;
 end;
 if jsonb_array_length(public.cp_page_parcels()->'parcels')<>0 then raise exception 'partial create'; end if;
 group_result:=public.cp_create_deposit_receipt(request,contacts,items,office,profile);
 if group_result is null or jsonb_array_length(group_result->'parcels')<>2 then raise exception 'missing group'; end if;
 first_id:=(group_result#>>'{parcels,0,id}')::uuid;
 second_id:=(group_result#>>'{parcels,1,id}')::uuid;
 first_tracking:=group_result#>>'{parcels,0,tracking_number}';
 second_tracking:=group_result#>>'{parcels,1,tracking_number}';
 if first_id=second_id or first_tracking=second_tracking or first_tracking is null or second_tracking is null or
    group_result#>>'{parcels,0,data,ref}'<>'Un' or group_result#>>'{parcels,1,data,ref}'<>'Deux' then raise exception 'separate identities/data'; end if;
 if public.cp_create_deposit_receipt(request,contacts,items,office,profile) is distinct from group_result or
    jsonb_array_length(public.cp_page_parcels()->'parcels')<>2 then raise exception 'idempotency'; end if;
 if public.cp_get_deposit_receipt(second_id) is distinct from group_result then raise exception 'lookup from other member'; end if;
 if public.cp_get_parcel(first_id)->>'deposit_receipt_id' is distinct from group_result->>'id' then raise exception 'missing grouping'; end if;
 perform public.cp_advance_parcel(first_id,'draft',null,true,null,null);
 if public.cp_get_parcel(second_id)->>'status'<>'draft' or jsonb_array_length(public.cp_get_parcel(second_id)->'events')<>0 then raise exception 'unintended bulk advance'; end if;
 if public.cp_track_public(first_tracking) is null or public.cp_track_public(second_tracking) is not null then raise exception 'public tracking scope'; end if;
 perform set_config('request.jwt.claim.sub',other,true);
 if public.cp_get_deposit_receipt(first_id) is not null then raise exception 'cross-office leak'; end if;
 begin
  perform public.cp_advance_parcel(second_id,'draft',0,true,'TG-DEPOT-02-CONSIGNES');
  raise exception 'cross-office receipt';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','d1000000-0000-4000-8000-000000000005',true);
 if public.cp_admin_parcel_removal_options(second_id)->>'blocked' is distinct from 'grouped'
 then raise exception 'grouped draft could be removed separately'; end if;
 if public.cp_get_parcel(first_id)#>>'{events,0,termsVersion}' is distinct from 'TG-DEPOT-01-PROJET'
 then raise exception 'old client lost its receipt edition'; end if;
 begin
  perform public.cp_advance_parcel(second_id,'draft',0,true,'INVALID');
  raise exception 'bad edition accepted';
 exception when invalid_parameter_value then null; end;
 if public.cp_get_parcel(second_id)->>'status'<>'draft' then raise exception 'partial edition write'; end if;
 perform public.cp_advance_parcel(second_id,'draft',0,true,'TG-DEPOT-02-CONSIGNES');
 if public.cp_get_deposit_receipt(second_id)#>>'{parcels,1,events,0,termsVersion}' is distinct from 'TG-DEPOT-02-CONSIGNES'
 then raise exception 'new edition missing from grouped reprint'; end if;

end$$;
rollback;
