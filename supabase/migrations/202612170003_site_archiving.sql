-- Retire a site without deleting foreign keys, scans or past receipts.
begin;

create function cp_private.assert_site_attachable(p_id uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  -- Incompatible with the archive's FOR UPDATE. Check again after waiting.
  perform 1 from cp_private.sites where id=p_id and active for share;
  if not found then raise exception 'CP_SITE_UNAVAILABLE' using errcode='55000'; end if;
end $$;

create function cp_private.guard_active_site_dependency() returns trigger
language plpgsql set search_path='' as $$
begin
  if tg_table_name='parcels' then
    if new.stage<7 then
      perform cp_private.assert_site_attachable(least(new.origin_site_id,new.depot_site_id));
      if new.origin_site_id<>new.depot_site_id then
        perform cp_private.assert_site_attachable(greatest(new.origin_site_id,new.depot_site_id));
      end if;
    end if;
  elsif tg_table_name='actors' then
    if new.active then perform cp_private.assert_site_attachable(new.site_id); end if;
  elsif tg_table_name='team_invites' then
    if new.claimed_at is null and new.revoked_at is null and new.expires_at>clock_timestamp() then
      perform cp_private.assert_site_attachable(new.site_id);
    end if;
  elsif tg_table_name='agency_invitations' then
    if new.claimed_at is null then perform cp_private.assert_site_attachable(new.site_id); end if;
  elsif tg_table_name='transport_profiles' then
    if new.carrier_user_id is not null then perform cp_private.assert_site_attachable(new.site_id); end if;
  end if;
  return new;
end $$;

create trigger cp_site_guard_parcel before insert or update of origin_site_id,depot_site_id,stage on cp_private.parcels
for each row execute function cp_private.guard_active_site_dependency();
create trigger cp_site_guard_actor before insert or update of site_id,active on cp_private.actors
for each row execute function cp_private.guard_active_site_dependency();
create trigger cp_site_guard_invite before insert or update of site_id,claimed_at,revoked_at,expires_at on cp_private.team_invites
for each row execute function cp_private.guard_active_site_dependency();
create trigger cp_site_guard_legacy_invite before insert or update of site_id,claimed_at on cp_private.agency_invitations
for each row execute function cp_private.guard_active_site_dependency();
create trigger cp_site_guard_transport before insert or update of site_id,carrier_user_id on cp_private.transport_profiles
for each row execute function cp_private.guard_active_site_dependency();

create function public.cp_admin_set_site_active(p_site_id uuid,p_active boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare s cp_private.sites;
begin
  perform cp_private.require_tata_admin();
  if p_site_id is null or p_active is null then
    raise exception 'CP_SITE_NOT_FOUND' using errcode='22023';
  end if;
  -- Fresh snapshots after the row lock are needed for dependency checks.
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'CP_SITE_RETRY' using errcode='40001';
  end if;
  -- Same ordering and namespace as cp_admin_add_site and cp_admin_enable_dual_site.
  perform pg_advisory_xact_lock(707301);
  select * into s from cp_private.sites where id=p_site_id for update;
  if not found then raise exception 'CP_SITE_NOT_FOUND' using errcode='22023'; end if;
  if s.active=p_active then return true; end if;
  if p_active then
    if exists(select from cp_private.sites o where o.id<>s.id and o.active
      and lower(btrim(o.name))=lower(btrim(s.name)) and (o.kind=s.kind or o.kind='both' or s.kind='both')) then
      raise exception 'CP_SITE_NAME_CONFLICT' using errcode='23505';
    end if;
  else
    if exists(select from cp_private.parcels p where p.stage<7 and (p.origin_site_id=s.id or p.depot_site_id=s.id)) then
      raise exception 'CP_SITE_HAS_OPEN_PARCELS' using errcode='55000';
    end if;
    if exists(select from cp_private.actors a where a.site_id=s.id and a.active) then
      raise exception 'CP_SITE_HAS_ACTIVE_ACCOUNTS' using errcode='55000';
    end if;
    if exists(select from cp_private.team_invites i where i.site_id=s.id and i.claimed_at is null and i.revoked_at is null and i.expires_at>clock_timestamp())
      or exists(select from cp_private.agency_invitations i where i.site_id=s.id and i.claimed_at is null) then
      raise exception 'CP_SITE_HAS_PENDING_INVITES' using errcode='55000';
    end if;
    if exists(select from cp_private.transport_profiles p where p.site_id=s.id and p.carrier_user_id is not null) then
      raise exception 'CP_SITE_HAS_LINKED_TRANSPORT' using errcode='55000';
    end if;
  end if;
  update cp_private.sites set active=p_active where id=s.id; -- existing audit trigger
  return true;
end $$;

revoke all on function cp_private.assert_site_attachable(uuid),cp_private.guard_active_site_dependency() from public,anon,authenticated;
revoke all on function public.cp_admin_set_site_active(uuid,boolean) from public,anon,authenticated;
grant execute on function public.cp_admin_set_site_active(uuid,boolean) to authenticated;
commit;
