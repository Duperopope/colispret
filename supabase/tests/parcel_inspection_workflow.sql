begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('e8100000-0000-4000-8000-00000000000'||g)::uuid,'inspection-'||g||'@example.invalid',now(),false from generate_series(1,4) g;
insert into cp_private.sites(id,name,kind) values
 ('e8200000-0000-4000-8000-000000000001','Test départ','both'),
 ('e8200000-0000-4000-8000-000000000002','Test arrivée','both');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('e8100000-0000-4000-8000-000000000001','TG-880401','agency','e8200000-0000-4000-8000-000000000001'),
 ('e8100000-0000-4000-8000-000000000002','TR-880402','carrier','e8200000-0000-4000-8000-000000000001'),
 ('e8100000-0000-4000-8000-000000000003','DP-880403','depot','e8200000-0000-4000-8000-000000000002'),
 ('e8100000-0000-4000-8000-000000000004','TG-880404','agency','e8200000-0000-4000-8000-000000000002');
insert into cp_private.team_admins(user_id,role) values ('e8100000-0000-4000-8000-000000000001','dev_admin');
insert into cp_private.office_profiles(site_id,country) values('e8200000-0000-4000-8000-000000000001','France');
set local role authenticated;
do $$
declare
 agency constant uuid:='e8100000-0000-4000-8000-000000000001';
 driver constant uuid:='e8100000-0000-4000-8000-000000000002';
 depot constant uuid:='e8100000-0000-4000-8000-000000000003';
 outsider constant uuid:='e8100000-0000-4000-8000-000000000004';
 a constant uuid:='e8200000-0000-4000-8000-000000000001';
 b constant uuid:='e8200000-0000-4000-8000-000000000002';
 f uuid; v uuid; p uuid; result jsonb; proof jsonb;
begin
 perform set_config('request.jwt.claim.sub',agency::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 f:=(public.cp_save_transport_profile('Test','Transport','','',null,a)->>'id')::uuid;
 v:=(public.cp_save_transport_vehicle(f,'VH-031','')->>'id')::uuid;
 perform public.cp_link_transport_account(f,driver);
 p:=(public.cp_create_profile_parcel('{"sender":{"name":"A","address":"Exemple","city":"Lyon"},"recipient":{"name":"B","address":"Exemple","city":"Rabat"}}',b,f,v)->>'id')::uuid;
 result:=public.cp_advance_parcel(p,'draft',p_receipt_given=>true);
 if result->>'status'<>'received' or result#>>'{inspection,required}' is distinct from 'true'
  or jsonb_array_length(result->'events')<>1 then raise exception 'receipt or inspection default wrong'; end if;
 begin perform public.cp_advance_parcel(p,'received');raise exception 'unverified label';
 exception when sqlstate '55000' then null;end;
 perform set_config('request.jwt.claim.sub',outsider::text,true);
 begin perform public.cp_record_parcel_inspection(p,0,0,'accepted','');raise exception 'foreign inspection';
 exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',agency::text,true);
 result:=public.cp_record_parcel_inspection(p,0,0,'held','Objet à examiner');
 if result#>>'{inspection,outcome}'<>'held' or result->>'status'<>'received' then raise exception 'hold drift';end if;
 begin perform public.cp_advance_parcel(p,'received');raise exception 'held label';
 exception when sqlstate '55000' then null;end;
 begin perform public.cp_record_parcel_inspection(p,0,0,'accepted','');raise exception 'stale inspection';
 exception when serialization_failure then null;end;
 result:=public.cp_record_parcel_inspection(p,1,0,'object_removed','Retiré au guichet','Objet fictif',2);
 if result#>>'{inspection,outcome}'<>'object_removed' or result#>>'{inspection,revision}'<>'2' or result->>'status'<>'received'
  or jsonb_array_length(result->'events')<>1 then raise exception 'removal should not write custody';end if;
 perform public.cp_advance_parcel(p,'received');
 result:=public.cp_advance_parcel(p,'labelled','Bac A1',p_scanned_id=>p);
 if result->>'status'<>'stored' or extract(isodow from (result->>'saturday_departure')::date)<>6 then raise exception 'incorrect Saturday';end if;
 perform set_config('request.jwt.claim.sub',driver::text,true);
 result:=public.cp_get_parcel(p);
 if result ? 'inspection' then raise exception 'inspection visible to driver';end if;
 perform public.cp_advance_parcel(p,'stored',p_scanned_id=>p);
 perform public.cp_advance_parcel(p,'collected');
 perform set_config('request.jwt.claim.sub',depot::text,true);
 perform public.cp_advance_parcel(p,'transit','Casier 1',p_scanned_id=>p);
 proof:=jsonb_build_object('shipmentId',p::text,'identityChecked',true,'photoSha256',repeat('a',64),'signatureSha256',repeat('b',64),'archiveSha256',repeat('c',64));
 begin perform public.cp_advance_parcel(p,'depot',p_proof=>proof);raise exception 'arrival scan reused';
 exception when invalid_parameter_value then if sqlerrm<>'CP_WITHDRAWAL_QR_REQUIRED' then raise; end if;end;
 begin perform public.cp_advance_parcel(p,'depot',p_scanned_id=>a,p_proof=>proof);raise exception 'wrong parcel withdrawal';
 exception when invalid_parameter_value then null;end;
 result:=public.cp_advance_parcel(p,'depot',p_scanned_id=>p,p_proof=>proof);
 if result->>'status'<>'delivered' or result#>>'{events,6,scannedId}'<>p::text then raise exception 'withdrawal wrong';end if;
end $$;
reset role;
do $$ begin
 if (select count(*) from cp_private.parcel_inspections where actor_id='e8100000-0000-4000-8000-000000000001')<>2 or
  (select count(*) from cp_private.parcel_declarations where label='Objet fictif' and quantity=2)<>1 then raise exception 'declaration audit incorrect';end if;
end $$;
rollback;
