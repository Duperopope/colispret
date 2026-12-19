begin;
create function public.cp_correct_parcel_dispatch(
 p_parcel_id uuid,p_expected_status text,p_expected jsonb,
 p_profile_id uuid,p_vehicle_id uuid,p_carrier_id uuid,p_reason text
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels;
 f cp_private.transport_profiles; v cp_private.transport_vehicles; previous jsonb;
 reason text:=btrim(p_reason);
begin
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
 if p_profile_id is null or jsonb_typeof(p_expected) is distinct from 'object' or pg_column_size(p_expected)>1000
  or reason is null or length(reason) not between 3 and 120 or reason ~ '[[:cntrl:]]' then
  raise exception 'Correction invalide' using errcode='22023';
 end if;
 select * into p from cp_private.parcels where id=p_parcel_id and origin_site_id=a.site_id for update;
 if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
 perform cp_private.require_tata_admin();
 a:=cp_private.actor();
 if a.role is distinct from 'agency' or a.site_id is distinct from p.origin_site_id then
  raise exception 'Compte agence requis' using errcode='42501';
 end if;
 if p.stage>3 then raise exception 'assignment_unavailable' using errcode='22023'; end if;
 previous:=jsonb_build_object('profile_id',p.transport_profile_id,'vehicle_id',p.transport_vehicle_id,'carrier_id',p.carrier_user_id);
 if previous is distinct from p_expected or cp_private.status(p.stage) is distinct from p_expected_status then
  raise exception 'CP_PARCEL_DISPATCH_STALE' using errcode='40001';
 end if;
 select * into f from cp_private.transport_profiles x where x.id=p_profile_id and x.site_id=p.origin_site_id and x.active for share;
 if not found then raise exception 'profile_unavailable' using errcode='22023'; end if;
 if p_vehicle_id is not null then
  select * into v from cp_private.transport_vehicles x where x.id=p_vehicle_id and x.profile_id=f.id and x.site_id=p.origin_site_id for share;
  if not found then raise exception 'vehicle_unavailable' using errcode='22023'; end if;
 end if;
 if p_carrier_id is not null then
  if p_carrier_id is distinct from f.carrier_user_id then raise exception 'carrier_unavailable' using errcode='22023'; end if;
  perform 1 from cp_private.actors x where x.user_id=p_carrier_id and x.site_id=p.origin_site_id and x.role='carrier' and x.active for share;
  if not found then raise exception 'carrier_unavailable' using errcode='22023'; end if;
 end if;
 if row(p.transport_profile_id,p.transport_vehicle_id,p.carrier_user_id) is not distinct from row(f.id,v.id,p_carrier_id) then
  return cp_private.parcel_view(p,'agency');
 end if;
 update cp_private.parcels set transport_profile_id=f.id,transport_vehicle_id=v.id,carrier_user_id=p_carrier_id,
  transport_snapshot=jsonb_build_object('profile_id',f.id,'first_name',f.first_name,'last_name',f.last_name,'company',f.company,
   'vehicle_id',v.id,'vehicle_identifier',v.identifier,'vehicle_label',v.label) where id=p.id returning * into p;
 insert into cp_private.admin_audit(actor_id,resource,action,target_id,details)
 values(a.user_id,'parcels','correct_dispatch',p.id,previous||jsonb_build_object(
   'new_profile_id',f.id,'new_vehicle_id',v.id,'new_carrier_id',p_carrier_id,'site_id',p.origin_site_id,'reason',reason));
 return cp_private.parcel_view(p,'agency');
end $$;
revoke all on function public.cp_correct_parcel_dispatch(uuid,text,jsonb,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.cp_correct_parcel_dispatch(uuid,text,jsonb,uuid,uuid,uuid,text) to authenticated;
commit;
