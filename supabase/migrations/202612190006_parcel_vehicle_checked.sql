-- Keep cp_set_parcel_vehicle available for already-installed clients.
-- Perform the compare and the write under the same parcel row lock.
create function public.cp_set_parcel_vehicle_checked(
  p_parcel_id uuid,p_vehicle_id uuid,p_expected_vehicle_id uuid,p_expected_status text,p_expected_profile_id uuid
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels;
begin
  if a.user_id is null or a.role <> 'agency' then
    raise exception 'Compte agence requis' using errcode='42501';
  end if;
  select * into p from cp_private.parcels where id=p_parcel_id and origin_site_id=a.site_id for update;
  if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
  if cp_private.status(p.stage) is distinct from p_expected_status
    or p.transport_profile_id is distinct from p_expected_profile_id
    or p.transport_vehicle_id is distinct from p_expected_vehicle_id then
    raise exception 'parcel_vehicle_stale' using errcode='40001';
  end if;
  -- The existing setter enforces the stage boundary and same-profile vehicle;
  -- it updates the parcel projection and audit without changing custody.
  return public.cp_set_parcel_vehicle(p_parcel_id,p_vehicle_id);
end $$;

revoke all on function public.cp_set_parcel_vehicle_checked(uuid,uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.cp_set_parcel_vehicle_checked(uuid,uuid,uuid,text,uuid) to authenticated;
