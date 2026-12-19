begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('e7400000-0000-4000-8000-00000000000'||g)::uuid,'parcel-correction-'||g||'@example.invalid',now(),false from generate_series(1,5) g;
insert into cp_private.sites(id,name,kind) values
 ('e7410000-0000-4000-8000-000000000001','Agence correction','both'),
 ('e7410000-0000-4000-8000-000000000002','Bureau correction externe','both');
insert into cp_private.actors(user_id,operator_id,role,site_id)
select ('e7400000-0000-4000-8000-00000000000'||g)::uuid,
 case when g=4 then 'TR-9906' else 'TG-98'||(g+20)::text end,
 case when g=4 then 'carrier' else 'agency' end,
 (case when g=5 then 'e7410000-0000-4000-8000-000000000002' else 'e7410000-0000-4000-8000-000000000001' end)::uuid
 from generate_series(1,5) g;
insert into cp_private.team_admins(user_id,role) values ('e7400000-0000-4000-8000-000000000001','dev_admin');

set local role authenticated;
do $$
declare
 owner constant uuid:='e7400000-0000-4000-8000-000000000001';
 staff constant uuid:='e7400000-0000-4000-8000-000000000002';
 driver constant uuid:='e7400000-0000-4000-8000-000000000004';
 outsider constant uuid:='e7400000-0000-4000-8000-000000000005';
 site constant uuid:='e7410000-0000-4000-8000-000000000001';
 depot constant uuid:='e7410000-0000-4000-8000-000000000002';
 sender constant jsonb:='{"name":"Fictif départ","address":"Rue test","city":"Lyon","country":"France","postalCode":"69000"}';
 dest constant jsonb:='{"name":"Fictif arrivée","address":"Rue test","city":"Rabat","country":"Maroc"}';
 dest2 constant jsonb:='{"name":"Autre fictif","address":"Rue test","city":"Rabat","country":"Maroc"}';
 p uuid; group_parcel uuid; f uuid; f2 uuid; v uuid; x jsonb; e jsonb; expected jsonb; who uuid;
begin
 perform set_config('request.jwt.claim.sub',owner::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 f:=(public.cp_save_transport_profile('Un','Fictif','','',null,site)->>'id')::uuid;
 f2:=(public.cp_save_transport_profile('Deux','Fictif','','',null,site)->>'id')::uuid;
 v:=(public.cp_save_transport_vehicle(f2,'VH-NOUVEAU','Véhicule fictif')->>'id')::uuid;
 perform public.cp_link_transport_account(f2,driver);
 x:=public.cp_create_profile_parcel(jsonb_build_object('sender',sender,'recipient',dest),depot,f,null);
 p:=(x->>'id')::uuid;
 perform set_config('request.jwt.claim.sub',staff::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 begin
  perform public.cp_correct_parcel_contact(p,'recipient','draft',dest,dest2,'Corriger');raise exception 'undelegated staff wrote';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',owner::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 perform public.cp_admin_set_parcel_contact_permission(staff,site,true,false);
 perform set_config('request.jwt.claim.sub',staff::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 e:=public.cp_correct_parcel_contact(p,'recipient','draft',dest,dest2,'Erreur de saisie');
 if e#>'{data,recipient}'<>dest2 or e#>'{data,sender}'<>sender or e->>'tracking_number'<>x->>'tracking_number' then raise exception 'incorrect contact update'; end if;
 begin
  perform public.cp_correct_parcel_contact(p,'recipient','draft',dest,dest2,'Obsolète');raise exception 'stale contact update';
 exception when serialization_failure then null; end;
 perform public.cp_advance_parcel(p,'draft',p_receipt_given=>true);
 begin
  perform public.cp_correct_parcel_contact(p,'recipient','received',dest2,dest,'Après réception');raise exception 'staff after receipt';
 exception when sqlstate '55000' then null; end;
 foreach who in array array[outsider,driver] loop
  perform set_config('request.jwt.claim.sub',who::text,true);
  begin
   perform public.cp_correct_parcel_contact(p,'recipient','received',dest2,dest,'Autre bureau');raise exception 'wrong actor applied';
  exception when insufficient_privilege then null; end;
 end loop;
 perform set_config('request.jwt.claim.sub',owner::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 begin
  perform public.cp_correct_parcel_contact(p,'recipient','received',dest2,dest||'{"country":"France","postalCode":"69000"}','Autre pays');raise exception 'country altered routing';
 exception when invalid_parameter_value then null; end;
 e:=public.cp_correct_parcel_contact(p,'recipient','received',dest2,dest,'Vérifié au guichet');
 if e#>'{data,recipient}'<>dest or jsonb_array_length(e->'events')<>1 then raise exception 'custody changed'; end if;
 expected:=jsonb_build_object('profile_id',f,'vehicle_id',null,'carrier_id',null);
 begin
  perform public.cp_correct_parcel_dispatch(p,'received',expected,f,v,null,'Fiche différente');raise exception 'foreign vehicle';
 exception when invalid_parameter_value then null; end;
 e:=public.cp_correct_parcel_dispatch(p,'received',expected,f2,v,driver,'Chauffeur réaffecté');
 if e#>>'{transport,profile_id}'<>f2::text or e#>>'{transport,vehicle_id}'<>v::text or e->>'carrier_user_id'<>driver::text or jsonb_array_length(e->'events')<>1 then raise exception 'bad dispatch result'; end if;
 begin
  perform public.cp_correct_parcel_dispatch(p,'received',expected,f,null,null,'Page périmée');raise exception 'stale dispatch write';
 exception when serialization_failure then null; end;
 e:=public.cp_create_deposit_receipt('e7440000-0000-4000-8000-000000000001',jsonb_build_object('sender',sender,'recipient',dest),
  '[{"ref":"FICTIF A"},{"ref":"FICTIF B"}]',depot,f2,v);
 group_parcel:=(e#>>'{parcels,0,id}')::uuid;
 begin
  perform public.cp_correct_parcel_contact(group_parcel,'recipient','draft',dest,dest2,'Bon groupé');raise exception 'group contact drift';
 exception when sqlstate '55000' then null; end;
end $$;
reset role;
do $$ begin
 if (select count(*) from cp_private.parcel_contact_revisions where actor_id in ('e7400000-0000-4000-8000-000000000001','e7400000-0000-4000-8000-000000000002'))<>2
 or (select count(*) from cp_private.admin_audit where action='correct_dispatch' and actor_id='e7400000-0000-4000-8000-000000000001')<>1 then raise exception 'audit missing'; end if;
end $$;
rollback;
