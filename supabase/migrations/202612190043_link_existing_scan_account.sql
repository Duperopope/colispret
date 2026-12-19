-- Step 1, scoped to a parcel's currently unlinked transport profile. Step 2
-- remains cp_admin_assign_carrier_checked: linking cannot give parcel access.
create function public.cp_link_existing_scan_account(
 p_parcel_id uuid,p_profile_id uuid,p_carrier_user_id uuid,p_expected_status text,
 p_expected_status_revision integer
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; f cp_private.transport_profiles;
begin
 if coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'CP_CARRIER_MFA_REQUIRED' using errcode='42501'; end if;
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' or p_carrier_user_id is null or p_profile_id is null then
  raise exception 'Compte agence requis' using errcode='42501'; end if;
 select * into p from cp_private.parcels where id=p_parcel_id and origin_site_id=a.site_id for update;
 if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
 if p.archived or p.stage>3 or p.transport_profile_id is null then
  raise exception 'assignment_unavailable' using errcode='22023'; end if;
 if row(p.transport_profile_id,cp_private.status(p.stage),p.status_revision) is distinct from
    row(p_profile_id,p_expected_status,p_expected_status_revision) then
  raise exception 'parcel_carrier_stale' using errcode='40001'; end if;
 perform cp_private.require_tata_admin();
 perform 1 from cp_private.actors where user_id=a.user_id and role='agency' and active
  and site_id=p.origin_site_id for share;
 if not found then raise exception 'Compte agence requis' using errcode='42501'; end if;
 select * into f from cp_private.transport_profiles where id=p_profile_id and active and site_id=p.origin_site_id for update;
 if not found then raise exception 'profile_unavailable' using errcode='22023'; end if;
 -- This shortcut cannot replace an existing link, even when two admins
 -- choose simultaneously. A profile change must be deliberate in Fleet.
 if f.carrier_user_id is not null then raise exception 'parcel_carrier_stale' using errcode='40001'; end if;
 perform public.cp_link_transport_account(f.id,p_carrier_user_id);
 return jsonb_build_object('profile_id',f.id,'carrier_user_id',p_carrier_user_id);
end $$;
revoke all on function public.cp_link_existing_scan_account(uuid,uuid,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.cp_link_existing_scan_account(uuid,uuid,uuid,text,integer) to authenticated;

-- Only the minimum needed in this picker: name and matricule for existing
-- same-office active drivers that are not tied to any other profile.
create function public.cp_available_scan_accounts(p_parcel_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels;
begin
 if coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception 'CP_CARRIER_MFA_REQUIRED' using errcode='42501'; end if;
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
 select * into p from cp_private.parcels where id=p_parcel_id and origin_site_id=a.site_id;
 if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
 if p.archived or p.stage>3 or not exists(select 1 from cp_private.transport_profiles f where f.id=p.transport_profile_id
  and f.site_id=p.origin_site_id and f.active and f.carrier_user_id is null) then
  raise exception 'assignment_unavailable' using errcode='22023'; end if;
 return coalesce((
  select jsonb_agg(jsonb_build_object('user_id',r.user_id,'operator_id',r.operator_id,'site_id',r.site_id,
   'name',nullif(btrim(concat_ws(' ',r.first_name,r.last_name)),'')) order by r.operator_id)
  from cp_private.actors r where r.role='carrier' and r.active and r.site_id=p.origin_site_id
   and not exists(select 1 from cp_private.transport_profiles f where f.carrier_user_id=r.user_id)
 ),'[]'::jsonb);
end $$;
revoke all on function public.cp_available_scan_accounts(uuid) from public,anon,authenticated;
grant execute on function public.cp_available_scan_accounts(uuid) to authenticated;

-- Keep the existing RPC contract, but refuse concurrent archival.
create or replace function public.cp_admin_assign_carrier_checked(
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
 if p.archived or p.stage>3 or p.transport_profile_id is null then raise exception 'assignment_unavailable' using errcode='22023'; end if;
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
