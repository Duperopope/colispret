begin;
-- Arrival is an internal route link. Current printed forms and public tracking
-- use the unchanged recipient address / tracking code, never this link.
create function public.cp_admin_parcel_destination_options(p_parcel_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; zone text; original_zone text;
 current_name text; eligible boolean; why text;
begin
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
 select * into p from cp_private.parcels x where x.id=p_parcel_id and x.origin_site_id=a.site_id;
 if not found then raise exception 'Colis introuvable' using errcode='P0002'; end if;
 select s.name,cp_private.declaration_country_zone(o.country) into current_name,original_zone
  from cp_private.sites s left join cp_private.office_profiles o on o.site_id=s.id where s.id=p.depot_site_id;
 zone:=cp_private.declaration_country_zone(p.data#>>'{recipient,country}');
 why:=case when p.deposit_receipt_id is not null then 'grouped'
      when p.stage not between 0 and 3 then 'already_handed_over'
      when zone is null or original_zone is distinct from zone then 'country_not_verified' end;
 eligible:=why is null;
 return jsonb_build_object('current_destination',jsonb_build_object('id',p.depot_site_id,'name',current_name),
  'status',cp_private.status(p.stage),'eligible',eligible,'reason',why,'custody_confirmation_required',p.stage>0,
  'destinations',case when eligible then coalesce((
   select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name) order by s.name,s.id)
   from cp_private.sites s join cp_private.office_profiles o on o.site_id=s.id
   where s.active and s.kind in ('depot','both') and s.id not in (p.depot_site_id,p.origin_site_id)
    and cp_private.declaration_country_zone(o.country)=zone
  ),'[]'::jsonb) else '[]'::jsonb end);
end $$;

create function public.cp_admin_reassign_parcel_destination(p_parcel_id uuid,p_expected_destination uuid,
 p_new_destination uuid,p_expected_status text,p_reason text,p_custody_confirmed boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; zone text; original_zone text;
 target_zone text; clean_reason text:=btrim(p_reason); target_name text;
begin
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
 if p_expected_destination is null or p_new_destination is null or p_expected_status is null or clean_reason is null
  or length(clean_reason) not between 3 and 120 or clean_reason ~ '[[:cntrl:]]'
 then raise exception 'CP_PARCEL_DESTINATION_INVALID' using errcode='22023'; end if;
 if current_setting('transaction_isolation') <> 'read committed' then
  raise exception 'CP_PARCEL_DESTINATION_STALE' using errcode='40001';
 end if;
 -- Same lock namespace as activation/archive. Acquire before the parcel
 -- lock; parcel transitions take the same row lock below, not this namespace.
 perform pg_advisory_xact_lock(707301);
 select * into p from cp_private.parcels x where x.id=p_parcel_id and x.origin_site_id=a.site_id for update;
 if not found then raise exception 'Colis introuvable' using errcode='P0002'; end if;
 perform cp_private.require_tata_admin();
 a:=cp_private.actor();
 if a.role is distinct from 'agency' or a.site_id is distinct from p.origin_site_id then
  raise exception 'Compte agence requis' using errcode='42501';
 end if;
 if p.depot_site_id is distinct from p_expected_destination or cp_private.status(p.stage) is distinct from p_expected_status then
  raise exception 'CP_PARCEL_DESTINATION_STALE' using errcode='40001';
 end if;
 if p.deposit_receipt_id is not null or p.stage not between 0 and 3
  or (p.stage>0 and p_custody_confirmed is not true)
 then raise exception 'CP_PARCEL_DESTINATION_LOCKED' using errcode='55000'; end if;
 if p_new_destination in (p.origin_site_id,p.depot_site_id) then
  raise exception 'CP_PARCEL_DESTINATION_INCOMPATIBLE' using errcode='22023';
 end if;
 zone:=cp_private.declaration_country_zone(p.data#>>'{recipient,country}');
 select cp_private.declaration_country_zone(o.country) into original_zone
  from cp_private.office_profiles o where o.site_id=p.depot_site_id for share;
 select s.name,cp_private.declaration_country_zone(o.country) into target_name,target_zone
  from cp_private.sites s join cp_private.office_profiles o on o.site_id=s.id
  where s.id=p_new_destination and s.active and s.kind in ('depot','both') for share of s,o;
 if zone is null or original_zone is distinct from zone or target_zone is distinct from zone then
  raise exception 'CP_PARCEL_DESTINATION_INCOMPATIBLE' using errcode='22023';
 end if;
 update cp_private.parcels x set depot_site_id=p_new_destination where x.id=p.id;
 insert into cp_private.admin_audit(actor_id,resource,action,target_id,details)
 values(a.user_id,'parcel','reassign_arrival',p.id,
  jsonb_build_object('old_destination',p.depot_site_id,'new_destination',p_new_destination,
   'stage',p.stage,'reason',clean_reason,'custody_confirmed',p_custody_confirmed is true));
 return jsonb_build_object('current_destination',jsonb_build_object('id',p_new_destination,'name',target_name),'status',cp_private.status(p.stage));
end $$;
revoke all on function public.cp_admin_parcel_destination_options(uuid),public.cp_admin_reassign_parcel_destination(uuid,uuid,uuid,text,text,boolean) from public,anon,authenticated;
grant execute on function public.cp_admin_parcel_destination_options(uuid),public.cp_admin_reassign_parcel_destination(uuid,uuid,uuid,text,text,boolean) to authenticated;
commit;
