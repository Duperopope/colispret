-- A parcel-local association; the transport fiche and its other parcels are unchanged.
create function public.cp_admin_assign_carrier_checked(
 p_parcel_id uuid,p_carrier_user_id uuid,p_expected_carrier_id uuid,p_expected_profile_id uuid,p_expected_status text
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels;
begin
 if coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'CP_CARRIER_MFA_REQUIRED' using errcode='42501'; end if;
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' or p_carrier_user_id is null then
  raise exception 'Compte agence requis' using errcode='42501'; end if;
 select * into p from cp_private.parcels where id=p_parcel_id and origin_site_id=a.site_id for update;
 if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
 if p.stage>3 or p.transport_profile_id is null then raise exception 'assignment_unavailable' using errcode='22023'; end if;
 if row(p.transport_profile_id,p.carrier_user_id,cp_private.status(p.stage)) is distinct from
    row(p_expected_profile_id,p_expected_carrier_id,p_expected_status) then
  raise exception 'parcel_carrier_stale' using errcode='40001'; end if;
 perform cp_private.require_tata_admin();
 perform 1 from cp_private.actors where user_id=a.user_id and role='agency' and active
  and site_id=p.origin_site_id for share;
 if not found then raise exception 'Compte agence requis' using errcode='42501'; end if;
 perform 1 from cp_private.transport_profiles where id=p.transport_profile_id and active
  and site_id=p.origin_site_id and carrier_user_id=p_carrier_user_id for share;
 if not found then raise exception 'carrier_unavailable' using errcode='22023'; end if;
 -- Existing setter checks and locks the active driver; writes one audit and
 -- preserves the status, existing events and all other parcels.
 return public.cp_admin_assign_carrier(p_parcel_id,p_carrier_user_id);
end $$;
revoke all on function public.cp_admin_assign_carrier_checked(uuid,uuid,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.cp_admin_assign_carrier_checked(uuid,uuid,uuid,uuid,text) to authenticated;
