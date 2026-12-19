-- Refresh only the printed/displayed vehicle metadata on one still-uncollected parcel.
-- The fleet edit by itself never mutates old parcels.
create function public.cp_refresh_parcel_vehicle(
 p_parcel_id uuid,p_vehicle_id uuid,p_expected_status text,p_expected_profile_id uuid,
 p_before jsonb,p_target jsonb
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; v cp_private.transport_vehicles; before jsonb; target jsonb;
begin
 if a.user_id is null or a.role <> 'agency' then
  raise exception 'Compte agence requis' using errcode='42501';
 end if;
 select * into p from cp_private.parcels where id=p_parcel_id and origin_site_id=a.site_id for update;
 if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
 if p.stage>3 or cp_private.status(p.stage) is distinct from p_expected_status
  or p.transport_profile_id is distinct from p_expected_profile_id
  or p.transport_vehicle_id is distinct from p_vehicle_id or p_vehicle_id is null then
  raise exception 'parcel_vehicle_stale' using errcode='40001';
 end if;
 select v0.* into v from cp_private.transport_vehicles v0
 join cp_private.transport_profiles f on f.id=v0.profile_id and f.site_id=a.site_id and f.active
 where v0.id=p_vehicle_id and v0.profile_id=p.transport_profile_id and v0.site_id=a.site_id for share of v0,f;
 if not found then raise exception 'vehicle_unavailable' using errcode='22023'; end if;
 before:=jsonb_build_object('identifier',coalesce(p.transport_snapshot->>'vehicle_identifier',''),
   'label',coalesce(p.transport_snapshot->>'vehicle_label',''));
 target:=jsonb_build_object('identifier',v.identifier,'label',coalesce(v.label,''));
 if before is distinct from p_before or target is distinct from p_target then
  raise exception 'parcel_vehicle_stale' using errcode='40001';
 end if;
 if before is distinct from target then
  update cp_private.parcels set transport_snapshot=transport_snapshot||jsonb_build_object(
   'vehicle_identifier',v.identifier,'vehicle_label',v.label) where id=p.id returning * into p;
  insert into cp_private.admin_audit(actor_id,resource,action,target_id,details)
  values(auth.uid(),'parcels','refresh_vehicle',p.id,jsonb_build_object('vehicle',v.id,'site_id',p.origin_site_id));
 end if;
 return cp_private.parcel_view(p,a.role);
end $$;
revoke all on function public.cp_refresh_parcel_vehicle(uuid,uuid,text,uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.cp_refresh_parcel_vehicle(uuid,uuid,text,uuid,jsonb,jsonb) to authenticated;
