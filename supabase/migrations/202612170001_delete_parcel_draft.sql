-- Only an elevated administrator who also works at the origin office
-- may discard a draft. No changes to existing rows during installation.
begin;
create function public.cp_delete_parcel_draft(p_id uuid,p_tracking_number text)
returns boolean language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor();
begin
  perform cp_private.require_tata_admin();
  if a.user_id is null or a.role is distinct from 'agency' then
    raise exception 'Compte agence requis' using errcode='42501';
  end if;
  -- The DELETE row lock serializes with cp_advance_parcel's FOR UPDATE.
  -- Recheck the stage, bureau and exact reference in the write itself.
  -- An unseen, missing or advanced parcel always gives the same answer.
  delete from cp_private.parcels p
    where p.id=p_id and p.origin_site_id=a.site_id and p.stage=0
      and p.tracking_number=p_tracking_number
      and not exists(select from cp_private.events e where e.parcel_id=p.id);
  if not found then
    raise exception 'Brouillon indisponible' using errcode='40001';
  end if;
  -- No addresses, phone numbers, order references or tracking codes in the log.
  insert into cp_private.admin_audit(actor_id,resource,action,target_id,details)
    values(a.user_id,'parcels','delete_draft',p_id,jsonb_build_object('site_id',a.site_id));
  return true;
end $$;
revoke all on function public.cp_delete_parcel_draft(uuid,text) from public,anon,authenticated;
grant execute on function public.cp_delete_parcel_draft(uuid,text) to authenticated;
commit;
