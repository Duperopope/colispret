-- Run as database owner in a dedicated test database, after applying the migration.
-- All fixture users, accounts, parcels and audit rows are rolled back.
begin;
insert into auth.users(id) select ('00000000-0000-4000-8000-00000000000'||g)::uuid from generate_series(1,7) g;
insert into cp_private.sites(id,name,kind) values
 ('10000000-0000-4000-8000-000000000001','Test agence A','agency'),
 ('10000000-0000-4000-8000-000000000002','Test agence B','agency'),
 ('10000000-0000-4000-8000-000000000003','Test dépôt A','depot'),
 ('10000000-0000-4000-8000-000000000004','Test dépôt B','depot');
insert into cp_private.actors(user_id,operator_id,role,site_id,active) values
 ('00000000-0000-4000-8000-000000000001','TG-9001','agency','10000000-0000-4000-8000-000000000001',true),
 ('00000000-0000-4000-8000-000000000002','TR-9002','carrier','10000000-0000-4000-8000-000000000001',true),
 ('00000000-0000-4000-8000-000000000003','DP-9003','depot','10000000-0000-4000-8000-000000000003',true),
 ('00000000-0000-4000-8000-000000000004','DP-9004','depot','10000000-0000-4000-8000-000000000004',true),
 ('00000000-0000-4000-8000-000000000005','TR-9005','carrier','10000000-0000-4000-8000-000000000002',true),
 ('00000000-0000-4000-8000-000000000007','TG-9007','agency','10000000-0000-4000-8000-000000000001',false);

set local role anon;
do $$
begin
  begin perform public.cp_my_actor(); raise exception 'anonymous RPC allowed'; exception when insufficient_privilege then null; end;
  begin perform public.cp_list_parcels(); raise exception 'anonymous read allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
do $$
declare
  p jsonb; id uuid; w jsonb;
  depot uuid:='10000000-0000-4000-8000-000000000003';
  carrier uuid:='00000000-0000-4000-8000-000000000002';
  d jsonb:='{"sender":{"name":"A","address":"Exemple","city":"Saint-Étienne","photo":"must be stripped"},"recipient":{"name":"B","address":"Exemple","city":"Rabat"},"actorId":"forged"}';
begin
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000006',true);
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000006","user_metadata":{"role":"agency"}}',true);
  if public.cp_my_actor() is not null then raise exception 'external account recognized as operator'; end if;
  begin perform public.cp_list_parcels(); raise exception 'external read allowed'; exception when insufficient_privilege then null; end;
  begin perform public.cp_create_parcel(d,depot,carrier); raise exception 'external create allowed'; exception when insufficient_privilege then null; end;
  begin perform * from cp_private.parcels; raise exception 'direct table read allowed'; exception when insufficient_privilege then null; end;
  begin delete from cp_private.events; raise exception 'direct audit deletion allowed'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000007',true);
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000007"}',true);
  if public.cp_my_actor() is not null then raise exception 'disabled operator recognized'; end if;

  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001"}',true);
  if public.cp_my_actor()->>'operator_id' is distinct from 'TG-9001' then raise exception 'operator not found'; end if;
  if public.cp_dispatch_options()#>>'{carriers,0,operator_id}' is distinct from 'TR-9002' then raise exception 'bad agency assignment list'; end if;
  begin perform public.cp_create_parcel(d,depot,'00000000-0000-4000-8000-000000000005');
      raise exception 'wrong site carrier accepted'; exception when invalid_parameter_value then null; end;
  p:=public.cp_create_parcel(d,depot,carrier); id:=(p->>'id')::uuid;
  if id is null or p->>'status' is distinct from 'draft' or p->'data' ? 'actorId' or p#>'{data,sender}' ? 'photo'
    then raise exception 'invalid draft payload'; end if;
  if not exists (select from jsonb_array_elements(public.cp_list_parcels()) e where e->>'id'=id::text) then raise exception 'agency did not see parcel'; end if;
  begin perform public.cp_advance_parcel(id,'draft'); raise exception 'missing receipt accepted'; exception when invalid_parameter_value then null; end;
  p:=public.cp_advance_parcel(id,'draft',p_receipt_given=>true);
  if p#>>'{events,0,actorId}' is distinct from 'TG-9001' then raise exception 'audit actor not derived from session'; end if;
  begin perform public.cp_advance_parcel(id,'draft'); raise exception 'stale version accepted'; exception when serialization_failure then null; end;
  perform public.cp_advance_parcel(id,'received');
  begin perform public.cp_advance_parcel(id,'labelled','Zone test'); raise exception 'missing scan accepted at storage'; exception when invalid_parameter_value then null; end;
  begin perform public.cp_advance_parcel(id,'labelled','Zone test',p_scanned_id=>depot); raise exception 'wrong scan accepted at storage'; exception when invalid_parameter_value then null; end;
  p:=public.cp_advance_parcel(id,'labelled','Zone test',p_scanned_id=>id);
  if p#>>'{events,2,scannedId}' is distinct from id::text then raise exception 'storage scan not saved'; end if;
  begin perform public.cp_advance_parcel(id,'stored',p_scanned_id=>id); raise exception 'agency acted as carrier'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000005',true);
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000005"}',true);
  if jsonb_array_length(public.cp_list_parcels())<>0 then raise exception 'parcel exposed to other carrier'; end if;
  begin perform public.cp_advance_parcel(id,'stored',p_scanned_id=>id); raise exception 'wrong carrier allowed'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub',carrier::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',carrier)::text,true);
  if public.cp_list_parcels()#>>'{0,id}' is distinct from id::text then raise exception 'assigned carrier cannot see crate'; end if;
  if public.cp_list_parcels()#>'{0,data,recipient}' is distinct from '{"city":"Rabat"}'::jsonb or
    public.cp_list_parcels()#>'{0,data,sender}' is distinct from '{"city":"Saint-Étienne"}'::jsonb then raise exception 'contact data exposed to carrier'; end if;
  begin perform public.cp_dispatch_options(); raise exception 'carrier assignment list allowed'; exception when insufficient_privilege then null; end;
  begin perform public.cp_advance_parcel(id,'stored'); raise exception 'missing scan accepted'; exception when invalid_parameter_value then null; end;
  perform public.cp_advance_parcel(id,'stored',p_scanned_id=>id);
  perform public.cp_advance_parcel(id,'collected');
  begin perform public.cp_advance_parcel(id,'transit','Rabat'); raise exception 'carrier acted as depot'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000004',true);
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000004"}',true);
  if jsonb_array_length(public.cp_list_parcels())<>0 then raise exception 'parcel exposed to other depot'; end if;
  begin perform public.cp_advance_parcel(id,'transit','Rabat'); raise exception 'wrong depot accepted'; exception when insufficient_privilege then null; end;

  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000003"}',true);
  if public.cp_list_parcels()#>>'{0,id}' is distinct from id::text then raise exception 'assigned depot cannot see parcel'; end if;
  if public.cp_list_parcels()#>'{0,data,sender}' is distinct from '{"city":"Saint-Étienne"}'::jsonb or
    public.cp_list_parcels()#>>'{0,data,recipient,name}' is distinct from 'B' then raise exception 'depot contact data not scoped'; end if;
  begin perform public.cp_advance_parcel(id,'transit','Rabat'); raise exception 'missing scan accepted at depot'; exception when invalid_parameter_value then null; end;
  begin perform public.cp_advance_parcel(id,'transit','Rabat',p_scanned_id=>depot); raise exception 'wrong scan accepted at depot'; exception when invalid_parameter_value then null; end;
  p:=public.cp_advance_parcel(id,'transit','Rabat',p_scanned_id=>id);
  if p#>>'{events,5,scannedId}' is distinct from id::text then raise exception 'depot scan not saved'; end if;
  begin perform public.cp_advance_parcel(id,'depot',p_scanned_id=>id,p_proof=>'{"photo":"raw.jpg"}'); raise exception 'raw photo accepted'; exception when invalid_parameter_value then null; end;
  w:=jsonb_build_object('shipmentId',id,'identityChecked',true,'photoSha256',repeat('a',64),'signatureSha256',repeat('b',64),'archiveSha256',repeat('c',64));
  p:=public.cp_advance_parcel(id,'depot',p_scanned_id=>id,p_proof=>w);
  if p->>'status' is distinct from 'delivered' or jsonb_array_length(p->'events') is distinct from 7 or
      p#>>'{events,6,actorId}' is distinct from 'DP-9003' then raise exception 'delivery audit incomplete'; end if;
end $$;

reset role;
rollback;
