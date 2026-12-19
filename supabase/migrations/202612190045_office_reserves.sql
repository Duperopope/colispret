begin;
create table cp_private.office_reserves(
 id uuid primary key default gen_random_uuid(),
 site_id uuid not null references cp_private.sites(id) on delete cascade,
 name text not null check(length(name) between 1 and 80 and name=btrim(name) and name !~ '[[:cntrl:]]'),
 active boolean not null default true,
 unique(id,site_id)
);
create unique index cp_office_reserve_name on cp_private.office_reserves(site_id,lower(name));
alter table cp_private.office_reserves enable row level security;
revoke all on cp_private.office_reserves from public,anon,authenticated;

-- The catalogue contains identifiers for future movements only. Old events and
-- moves keep their recorded location text; retiring a reserve never edits them.
create function cp_private.office_reserve_config(p_site_id uuid) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('configured',count(*)>0,'reserves',
  coalesce(jsonb_agg(jsonb_build_object('id',r.id,'name',r.name) order by lower(r.name),r.id)
   filter(where r.active),'[]'::jsonb))
 from cp_private.office_reserves r where r.site_id=p_site_id
$$;

create function cp_private.lock_office_reserves(p_site_id uuid) returns void
language sql volatile set search_path='' as $$
 select pg_advisory_xact_lock(hashtextextended('colispret:reserves:'||p_site_id::text,0))
$$;

-- Caller must independently authorize the requested office. Any inactive or
-- foreign reserve is refused even when the location label happens to match.
create function cp_private.resolve_office_reserve(p_site_id uuid,p_reserve_id uuid,p_legacy_location text) returns text
language plpgsql volatile set search_path='' as $$
declare reserve_name text; location text:=btrim(p_legacy_location);
begin
 if p_site_id is null or not exists(select from cp_private.sites where id=p_site_id and active) then
  raise exception 'CP_RESERVE_UNAVAILABLE' using errcode='22023';
 end if;
 perform cp_private.lock_office_reserves(p_site_id);
 if p_reserve_id is not null then
  select name into reserve_name from cp_private.office_reserves
   where id=p_reserve_id and site_id=p_site_id and active for share;
  if reserve_name is null then raise exception 'CP_RESERVE_UNAVAILABLE' using errcode='22023'; end if;
  return reserve_name;
 end if;
 if exists(select from cp_private.office_reserves where site_id=p_site_id) then
  raise exception 'CP_RESERVE_REQUIRED' using errcode='22023';
 end if;
 if location is null or length(location) not between 1 and 80 or location ~ '[[:cntrl:]]' then
  raise exception 'CP_RESERVE_UNAVAILABLE' using errcode='22023';
 end if;
 return location;
end $$;

-- Legacy scan clients send the label rather than its id. Match it exactly
-- against this office's active catalogue, or allow the old free-text entry
-- only if this office never configured a catalogue.
create function cp_private.resolve_office_storage_label(p_site_id uuid,p_location text) returns text
language plpgsql volatile set search_path='' as $$
declare reserve_id uuid;
begin
 perform cp_private.lock_office_reserves(p_site_id);
 select id into reserve_id from cp_private.office_reserves
  where site_id=p_site_id and active and name=btrim(p_location);
 return cp_private.resolve_office_reserve(p_site_id,reserve_id,p_location);
end $$;

create function cp_private.guard_named_storage_event() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.stage=3 then
  new.location:=cp_private.resolve_office_storage_label(new.site_id,new.location);
 end if;
 return new;
end $$;
create trigger cp_office_reserve_on_storage_event before insert on cp_private.events
 for each row when (new.stage=3) execute function cp_private.guard_named_storage_event();
create trigger cp_office_reserve_on_storage_replay before insert on cp_private.parcel_event_replays
 for each row when (new.stage=3) execute function cp_private.guard_named_storage_event();

create function public.cp_my_office_reserves() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor();
begin
 if a.user_id is null or a.role<>'agency' then raise exception 'Compte agence requis' using errcode='42501';end if;
 return cp_private.office_reserve_config(a.site_id);
end $$;

-- The picker is not a scanner. The ordinary stage transition still validates
-- the matching parcel identifier supplied by the scanner and all prior workflow/role checks.
create function public.cp_advance_parcel_to_reserve(p_id uuid,p_expected_revision integer,p_reserve_id uuid,p_scanned_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; loc text;
begin
 if a.user_id is null or a.role<>'agency' then raise exception 'Compte agence requis' using errcode='42501';end if;
 select * into p from cp_private.parcels where id=p_id and origin_site_id=a.site_id for update;
 if not found then raise exception 'Colis inaccessible' using errcode='42501';end if;
 if p.stage<>2 or p.status_revision is distinct from p_expected_revision then
  raise exception 'Scan périmé' using errcode='40001';
 end if;
 loc:=cp_private.resolve_office_reserve(p.origin_site_id,p_reserve_id,null);
 return public.cp_advance_parcel(p_id,'labelled',p_expected_revision,p_location=>loc,p_scanned_id=>p_scanned_id);
end $$;

create function cp_private.require_reserve_admin(p_site_id uuid) returns void
language plpgsql stable set search_path='' as $$
declare a cp_private.actors:=cp_private.actor();
begin
 perform cp_private.require_tata_admin();
 if (cp_private.admin_role() is distinct from 'dev_admin' and a.site_id is distinct from p_site_id)
  or not exists(select from cp_private.sites where id=p_site_id and active) then
  raise exception 'Bureau inaccessible' using errcode='42501';
 end if;
end $$;

create function public.cp_admin_office_reserves(p_site_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform cp_private.require_reserve_admin(p_site_id);
 return coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'name',r.name,'active',r.active)
  order by r.active desc,lower(r.name),r.id) from cp_private.office_reserves r where site_id=p_site_id),'[]'::jsonb);
end $$;

-- Existing names are never recycled or changed: enable/disable, or add a new
-- name. Duplicate names are refused by the unique index even across spellings.
create function public.cp_admin_add_reserve(p_site_id uuid,p_name text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare n text:=btrim(p_name); r cp_private.office_reserves;
begin
 perform cp_private.require_reserve_admin(p_site_id);
 perform cp_private.lock_office_reserves(p_site_id);
 perform cp_private.require_reserve_admin(p_site_id);
 if n is null or length(n) not between 1 and 80 or n ~ '[[:cntrl:]]' then
  raise exception 'CP_RESERVE_UNAVAILABLE' using errcode='22023';
 end if;
 insert into cp_private.office_reserves(site_id,name) values(p_site_id,n) returning * into r;
 insert into cp_private.admin_audit(actor_id,resource,action,target_id,details)
 values(auth.uid(),'office_reserves','insert',r.id,jsonb_build_object('site_id',r.site_id,'name',r.name));
 return jsonb_build_object('id',r.id,'name',r.name,'active',r.active);
end $$;

create function public.cp_admin_set_reserve_active(p_site_id uuid,p_reserve_id uuid,p_expected_active boolean,p_active boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r cp_private.office_reserves;
begin
 perform cp_private.require_reserve_admin(p_site_id);
 perform cp_private.lock_office_reserves(p_site_id);
 perform cp_private.require_reserve_admin(p_site_id);
 select * into r from cp_private.office_reserves where id=p_reserve_id and site_id=p_site_id for update;
 if not found or p_active is null then raise exception 'CP_RESERVE_UNAVAILABLE' using errcode='22023'; end if;
 if r.active is distinct from p_expected_active then raise exception 'Réserve modifiée entre-temps' using errcode='40001'; end if;
 if r.active is distinct from p_active then
  update cp_private.office_reserves set active=p_active where id=r.id returning * into r;
  insert into cp_private.admin_audit(actor_id,resource,action,target_id,details)
  values(auth.uid(),'office_reserves',case when p_active then 'reactivate' else 'archive' end,r.id,
   jsonb_build_object('site_id',r.site_id,'name',r.name));
 end if;
 return jsonb_build_object('id',r.id,'name',r.name,'active',r.active);
end $$;

create or replace function public.cp_admin_parcel_storage_options(p_parcel_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels;
begin
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
 select * into p from cp_private.parcels x where x.id=p_parcel_id and x.origin_site_id=a.site_id;
 if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
 return cp_private.parcel_storage_options(p)||jsonb_build_object('reserve_catalogue',cp_private.office_reserve_config(p.origin_site_id));
end $$;

create function cp_private.move_parcel_to_reserve(
 p_parcel_id uuid,p_expected_status_revision integer,p_expected_revision integer,
 p_location text,p_reason text,p_confirmed_in_office boolean,p_reserve_id uuid,p_old_client boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; info jsonb;
 loc text; why text:=btrim(p_reason);
begin
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
 if why is null or char_length(why) not between 3 and 120 or why ~ '[[:cntrl:]]'
  or p_confirmed_in_office is distinct from true then
  raise exception 'Emplacement, motif et confirmation de présence requis' using errcode='22023';
 end if;
 select * into p from cp_private.parcels x where x.id=p_parcel_id and x.origin_site_id=a.site_id for update;
 if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
 perform cp_private.require_tata_admin();
 a:=cp_private.actor();
 if a.role is distinct from 'agency' or a.site_id is distinct from p.origin_site_id
 then raise exception 'Compte agence requis' using errcode='42501'; end if;
 info:=cp_private.parcel_storage_options(p);
 if (info->>'eligible')::boolean is distinct from true
 then raise exception 'Stockage non modifiable' using errcode='55000'; end if;
 if p.status_revision is distinct from p_expected_status_revision or (info->>'revision')::int is distinct from p_expected_revision
 then raise exception 'Emplacement modifié entre-temps' using errcode='40001'; end if;
 loc:=case when p_old_client then cp_private.resolve_office_storage_label(p.origin_site_id,p_location)
  else cp_private.resolve_office_reserve(p.origin_site_id,p_reserve_id,null) end;
 if info->>'location' is not distinct from loc then return cp_private.parcel_view(p,a.role); end if;
 insert into cp_private.parcel_storage_moves(parcel_id,status_revision,revision,previous_location,location,reason,actor_id,operator_id)
 values(p.id,p.status_revision,p_expected_revision+1,info->>'location',loc,why,a.user_id,a.operator_id);
 -- The same parcel row as the handoff is rewritten for correct lock-time
 -- visibility even at repeatable-read isolation.
 update cp_private.parcels x set storage_revision=p.storage_revision+1 where x.id=p.id returning * into p;
 update cp_private.pickup_clearances c set revoked_at=clock_timestamp()
 where c.parcel_id=p.id and c.used_at is null and c.revoked_at is null;
 return cp_private.parcel_view(p,a.role);
end $$;


create or replace function public.cp_admin_move_parcel_storage(
 p_parcel_id uuid,p_expected_status_revision integer,p_expected_revision integer,
 p_location text,p_reason text,p_confirmed_in_office boolean
) returns jsonb language sql security definer set search_path='' as $$
 select cp_private.move_parcel_to_reserve(p_parcel_id,p_expected_status_revision,p_expected_revision,p_location,p_reason,p_confirmed_in_office,null,true)
$$;
create function public.cp_admin_move_parcel_to_reserve(
 p_parcel_id uuid,p_expected_status_revision integer,p_expected_revision integer,
 p_reserve_id uuid,p_reason text,p_confirmed_in_office boolean
) returns jsonb language sql security definer set search_path='' as $$
 select cp_private.move_parcel_to_reserve(p_parcel_id,p_expected_status_revision,p_expected_revision,null,p_reason,p_confirmed_in_office,p_reserve_id,false)
$$;
revoke all on function cp_private.office_reserve_config(uuid),cp_private.lock_office_reserves(uuid),
 cp_private.resolve_office_reserve(uuid,uuid,text),cp_private.resolve_office_storage_label(uuid,text),cp_private.guard_named_storage_event(),cp_private.require_reserve_admin(uuid),
 cp_private.move_parcel_to_reserve(uuid,integer,integer,text,text,boolean,uuid,boolean),
 public.cp_admin_office_reserves(uuid),public.cp_admin_add_reserve(uuid,text),
 public.cp_admin_set_reserve_active(uuid,uuid,boolean,boolean),public.cp_admin_move_parcel_to_reserve(uuid,integer,integer,uuid,text,boolean),
 public.cp_my_office_reserves(),public.cp_advance_parcel_to_reserve(uuid,integer,uuid,uuid)
 from public,anon,authenticated;
grant execute on function public.cp_admin_office_reserves(uuid),public.cp_admin_add_reserve(uuid,text),
 public.cp_admin_set_reserve_active(uuid,uuid,boolean,boolean),public.cp_admin_move_parcel_to_reserve(uuid,integer,integer,uuid,text,boolean),
 public.cp_my_office_reserves(),public.cp_advance_parcel_to_reserve(uuid,integer,uuid,uuid)
 to authenticated;
commit;
