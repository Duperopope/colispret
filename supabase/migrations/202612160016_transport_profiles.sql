-- Profiles and vehicles are business records, not credentials.
-- No data is inferred from old parcels or account names.
begin;
create table cp_private.transport_profiles (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references cp_private.sites(id),
  first_name text not null check (length(first_name) between 1 and 80),
  last_name text not null check (length(last_name) between 1 and 80),
  company text not null check (length(company)<=120),
  phone text not null check (length(phone)<=32),
  carrier_user_id uuid unique references cp_private.actors(user_id),
  unique (site_id,id)
);
create table cp_private.transport_vehicles (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null,
  profile_id uuid not null,
  identifier text not null check (length(identifier) between 1 and 40),
  label text not null check (length(label)<=80),
  foreign key (site_id,profile_id) references cp_private.transport_profiles(site_id,id),
  unique (profile_id,id)
);
create unique index cp_vehicle_code on cp_private.transport_vehicles(site_id,upper(identifier));
alter table cp_private.transport_profiles enable row level security;
alter table cp_private.transport_vehicles enable row level security;
revoke all on cp_private.transport_profiles,cp_private.transport_vehicles from public,anon,authenticated;

alter table cp_private.parcels
  alter column carrier_user_id drop not null,
  add column transport_profile_id uuid,
  add column transport_vehicle_id uuid,
  add column transport_snapshot jsonb,
  add foreign key (origin_site_id,transport_profile_id) references cp_private.transport_profiles(site_id,id),
  add foreign key (transport_profile_id,transport_vehicle_id) references cp_private.transport_vehicles(profile_id,id),
  add check ((transport_profile_id is null)=(transport_snapshot is null)),
  add check (transport_vehicle_id is null or transport_profile_id is not null),
  add check (carrier_user_id is not null or (transport_profile_id is not null and stage<=3));

-- Never let SQL UNKNOWN pass the "if not visible" check in cp_advance_parcel.
create or replace function cp_private.visible(p_actor cp_private.actors, p_parcel cp_private.parcels)
returns boolean language sql immutable set search_path = '' as $$
  select case p_actor.role
    when 'agency' then p_parcel.origin_site_id=p_actor.site_id
    when 'carrier' then p_parcel.carrier_user_id is not null and p_parcel.carrier_user_id=p_actor.user_id and p_parcel.origin_site_id=p_actor.site_id and p_parcel.stage>=3
    when 'depot' then p_parcel.depot_site_id=p_actor.site_id and p_parcel.stage>=5
    else false
  end
$$;

create or replace function cp_private.parcel_view(p cp_private.parcels, actor_role text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id',p.id,
    'tracking_number',p.tracking_number,
    'created_at',to_char(p.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'status',cp_private.status(p.stage),
    'data',case actor_role
      when 'carrier' then (p.data - 'sender' - 'recipient') ||
        jsonb_build_object('sender',jsonb_build_object('city',p.data#>>'{sender,city}'),
                           'recipient',jsonb_build_object('city',p.data#>>'{recipient,city}'))
      when 'depot' then p.data || jsonb_build_object('sender',jsonb_build_object('city',p.data#>>'{sender,city}'))
      else p.data
    end,'depot_site_id',p.depot_site_id,'source_site_id',p.origin_site_id,
    'carrier_user_id',p.carrier_user_id,
    'transport',case
      when actor_role='agency' then p.transport_snapshot
      when actor_role='carrier' and p.transport_vehicle_id is not null then
        jsonb_build_object('vehicle_identifier',p.transport_snapshot->'vehicle_identifier',
          'vehicle_label',p.transport_snapshot->'vehicle_label')
    end,
    'events',coalesce((
      select jsonb_agg(jsonb_build_object('status',cp_private.status(e.stage),
         'at',to_char(e.at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
         'actorId',e.operator_id, 'role',e.role,'location',e.location)||
         case actor_role when 'carrier' then e.extra-'proof' else e.extra end order by e.stage)
      from cp_private.events e where e.parcel_id=p.id
    ),'[]'::jsonb))
$$;

-- Both assignment and pickup serialize on the parcel; also lock the account
-- against concurrent deactivation/role changes during custody transfers.
create function cp_private.check_transport_actor() returns trigger
language plpgsql set search_path='' as $$
begin
  if tg_op='UPDATE' and old.stage=3 and new.stage=4 and new.transport_profile_id is not null
    and new.transport_vehicle_id is null then raise exception 'vehicle_required' using errcode='22023'; end if;
  if new.carrier_user_id is not null and
     ((tg_op='INSERT' and new.stage=0) or (tg_op='UPDATE' and (new.carrier_user_id is distinct from old.carrier_user_id
      or (new.stage in (4,5) and new.stage is distinct from old.stage)))) then
    perform 1 from cp_private.actors where user_id=new.carrier_user_id
      and role='carrier' and active and site_id=new.origin_site_id for share;
    if not found then raise exception 'carrier_unavailable' using errcode='22023'; end if;
  end if;
  return new;
end $$;
create trigger cp_check_transport_actor before insert or update of stage,carrier_user_id on cp_private.parcels
  for each row execute function cp_private.check_transport_actor();

create trigger cp_audit_transport_profiles after insert or update on cp_private.transport_profiles
  for each row execute function cp_private.audit_admin_change();
create trigger cp_audit_transport_vehicles after insert or update on cp_private.transport_vehicles
  for each row execute function cp_private.audit_admin_change();

create function cp_private.transport_directory(site uuid, admin_view boolean) returns jsonb
language sql stable set search_path='' as $$
  select jsonb_build_object(
    'carriers',coalesce((select jsonb_agg(jsonb_build_object(
      'user_id',user_id,'operator_id',operator_id,'site_id',site_id) order by operator_id)
      from cp_private.actors where role='carrier' and active and site_id=site),'[]'::jsonb),
    'profiles',coalesce((select jsonb_agg(jsonb_build_object(
        'id',p.id,'first_name',p.first_name,'last_name',p.last_name,'company',p.company,
        'phone',case when admin_view then p.phone end,'carrier_user_id',p.carrier_user_id,
        'vehicles',coalesce((select jsonb_agg(jsonb_build_object(
          'id',v.id,'identifier',v.identifier,'label',v.label) order by v.identifier,v.id)
          from cp_private.transport_vehicles v where v.profile_id=p.id),'[]'::jsonb))
        order by p.last_name,p.first_name,p.id)
      from cp_private.transport_profiles p where p.site_id=site),'[]'::jsonb)
  )
$$;

create or replace function public.cp_dispatch_options() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor();
begin
  if a.user_id is null or a.role <> 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
  return cp_private.transport_directory(a.site_id,cp_private.admin_role() in ('dev_admin','tata_admin') and auth.jwt()->>'aal'='aal2')
    || jsonb_build_object('depots',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name,id)
      from cp_private.sites where kind in ('depot','both') and active),'[]'::jsonb));
end $$;

create function cp_private.transport_site(site uuid) returns uuid
language plpgsql set search_path='' as $$
begin
  perform cp_private.require_tata_admin();
  perform 1 from cp_private.sites where id=site and active and kind in ('agency','both') for share;
  if not found then raise exception 'site_unavailable' using errcode='22023'; end if;
  return site;
end $$;

create function public.cp_transport_directory(p_site_id uuid) returns jsonb
language sql security definer set search_path='' as $$
  select cp_private.transport_directory(cp_private.transport_site(p_site_id),true)
$$;

create function public.cp_save_transport_profile(
  p_first_name text,p_last_name text,p_company text,p_phone text,p_id uuid default null,p_site_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare site uuid:=cp_private.transport_site(coalesce(p_site_id,(cp_private.actor()).site_id));
  uid uuid; fn text:=btrim(p_first_name); ln text:=btrim(p_last_name);
  company_name text:=coalesce(btrim(p_company),''); tel text:=coalesce(btrim(p_phone),'');
begin
  if fn is null or ln is null or length(fn) not between 1 and 80 or length(ln) not between 1 and 80
    or length(company_name)>120 or length(tel)>32 or (fn||ln||company_name||tel) ~ '[[:cntrl:]]'
  then raise exception 'transport_invalid' using errcode='22023'; end if;
  if p_id is null then
    insert into cp_private.transport_profiles(site_id,first_name,last_name,company,phone)
    values(site,fn,ln,company_name,tel) returning id into uid;
  else
    update cp_private.transport_profiles set first_name=fn,last_name=ln,company=company_name,phone=tel
      where id=p_id and site_id=site returning id into uid;
    if not found then raise exception 'profile_unavailable' using errcode='22023'; end if;
  end if;
  return jsonb_build_object('id',uid);
end $$;

create function public.cp_save_transport_vehicle(
  p_profile_id uuid,p_identifier text,p_label text,p_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare site uuid; uid uuid; code text:=btrim(p_identifier); title text:=coalesce(btrim(p_label),'');
begin
  perform cp_private.require_tata_admin();
  select cp_private.transport_site(site_id) into site from cp_private.transport_profiles where id=p_profile_id;
  if not found then raise exception 'profile_unavailable' using errcode='22023'; end if;
  if code is null or length(code) not between 1 and 40 or length(title)>80 or (code||title) ~ '[[:cntrl:]]'
  then raise exception 'transport_invalid' using errcode='22023'; end if;
  if p_id is null then
    insert into cp_private.transport_vehicles(site_id,profile_id,identifier,label)
      values(site,p_profile_id,code,title) returning id into uid;
  else
    update cp_private.transport_vehicles set identifier=code,label=title
      where id=p_id and profile_id=p_profile_id returning id into uid;
    if not found then raise exception 'vehicle_unavailable' using errcode='22023'; end if;
  end if;
  return jsonb_build_object('id',uid);
exception when unique_violation then raise exception 'vehicle_duplicate' using errcode='23505';
end $$;

create function public.cp_link_transport_account(p_profile_id uuid,p_carrier_user_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r cp_private.transport_profiles;
begin
  perform cp_private.require_tata_admin();
  select * into r from cp_private.transport_profiles where id=p_profile_id for update;
  if not found then raise exception 'profile_unavailable' using errcode='22023'; end if;
  perform cp_private.transport_site(r.site_id);
  if p_carrier_user_id is not null then
    perform 1 from cp_private.actors where user_id=p_carrier_user_id and role='carrier'
      and active and site_id=r.site_id for share;
    if not found then raise exception 'carrier_unavailable' using errcode='22023'; end if;
  end if;
  if r.carrier_user_id is distinct from p_carrier_user_id then
    update cp_private.transport_profiles set carrier_user_id=p_carrier_user_id where id=r.id;
    insert into cp_private.admin_audit(actor_id,resource,action,target_id,details)
      values(auth.uid(),'transport_profiles','link',r.id,jsonb_build_object(
        'previous_carrier',r.carrier_user_id,'carrier',p_carrier_user_id,'site_id',r.site_id));
  end if;
  return jsonb_build_object('id',r.id);
exception when unique_violation then raise exception 'carrier_linked' using errcode='23505';
end $$;

create function public.cp_create_profile_parcel(
  p_data jsonb,p_depot_site_id uuid,p_profile_id uuid,p_vehicle_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels;
  r cp_private.transport_profiles; v cp_private.transport_vehicles; assigned uuid;
begin
  if a.user_id is null or a.role <> 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
  perform 1 from cp_private.sites where id=p_depot_site_id and kind in ('depot','both') and active for share;
  if not found then raise exception 'site_unavailable' using errcode='22023'; end if;
  select * into r from cp_private.transport_profiles where id=p_profile_id and site_id=a.site_id for share;
  if not found then raise exception 'profile_unavailable' using errcode='22023'; end if;
  if p_vehicle_id is not null then
    select * into v from cp_private.transport_vehicles where id=p_vehicle_id and profile_id=r.id for share;
    if not found then raise exception 'vehicle_unavailable' using errcode='22023'; end if;
  end if;
  select user_id into assigned from cp_private.actors
    where user_id=r.carrier_user_id and active and role='carrier' and site_id=a.site_id for share;
  insert into cp_private.parcels(creator_id,origin_site_id,depot_site_id,carrier_user_id,data,
      transport_profile_id,transport_vehicle_id,transport_snapshot)
    values(a.user_id,a.site_id,p_depot_site_id,assigned,cp_private.clean_parcel(p_data),r.id,v.id,
      jsonb_build_object('profile_id',r.id,'first_name',r.first_name,'last_name',r.last_name,'company',r.company,
        'vehicle_id',v.id,'vehicle_identifier',v.identifier,'vehicle_label',v.label)) returning * into p;
  return cp_private.parcel_view(p,a.role);
end $$;

create function public.cp_admin_assign_carrier(p_parcel_id uuid,p_carrier_user_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; previous uuid;
begin
  perform cp_private.require_tata_admin();
  select * into p from cp_private.parcels where id=p_parcel_id for update;
  if not found or p.transport_profile_id is null or p.stage>3 then
    raise exception 'assignment_unavailable' using errcode='22023';
  end if;
  perform cp_private.transport_site(p.origin_site_id);
  if p_carrier_user_id is not null then
    perform 1 from cp_private.transport_profiles where id=p.transport_profile_id
      and carrier_user_id=p_carrier_user_id for share;
    if not found then raise exception 'carrier_unavailable' using errcode='22023'; end if;
    perform 1 from cp_private.actors where user_id=p_carrier_user_id and role='carrier'
      and active and site_id=p.origin_site_id for share;
    if not found then raise exception 'carrier_unavailable' using errcode='22023'; end if;
  end if;
  previous:=p.carrier_user_id;
  if previous is distinct from p_carrier_user_id then
    update cp_private.parcels set carrier_user_id=p_carrier_user_id where id=p.id returning * into p;
    insert into cp_private.admin_audit(actor_id,resource,action,target_id,details)
      values(auth.uid(),'parcels','assign_carrier',p.id,jsonb_build_object(
        'previous_carrier',previous,'carrier',p_carrier_user_id,'site_id',p.origin_site_id));
  end if;
  if a.role='agency' and a.site_id=p.origin_site_id then return cp_private.parcel_view(p,a.role); end if;
  return jsonb_build_object('id',p.id,'carrier_user_id',p.carrier_user_id);
end $$;

-- A draft may reach the reserve before a vehicle is selected. Changing that
-- selection before pickup leaves the original transport identity untouched.
create function public.cp_set_parcel_vehicle(p_parcel_id uuid,p_vehicle_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; v cp_private.transport_vehicles; previous uuid;
begin
  if a.user_id is null or a.role <> 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
  select * into p from cp_private.parcels where id=p_parcel_id and origin_site_id=a.site_id for update;
  if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
  if p.transport_profile_id is null or p.stage>3 then raise exception 'assignment_unavailable' using errcode='22023'; end if;
  select * into v from cp_private.transport_vehicles where id=p_vehicle_id and profile_id=p.transport_profile_id for share;
  if not found then raise exception 'vehicle_unavailable' using errcode='22023'; end if;
  previous:=p.transport_vehicle_id;
  if previous is distinct from v.id then
    update cp_private.parcels set transport_vehicle_id=v.id,
      transport_snapshot=transport_snapshot||jsonb_build_object(
        'vehicle_id',v.id,'vehicle_identifier',v.identifier,'vehicle_label',v.label)
      where id=p.id returning * into p;
    insert into cp_private.admin_audit(actor_id,resource,action,target_id,details)
      values(auth.uid(),'parcels','set_vehicle',p.id,jsonb_build_object(
        'previous_vehicle',previous,'vehicle',v.id,'site_id',p.origin_site_id));
  end if;
  return cp_private.parcel_view(p,a.role);
end $$;

revoke all on function cp_private.transport_site(uuid),cp_private.check_transport_actor(),
  cp_private.transport_directory(uuid,boolean) from public,anon,authenticated;
revoke all on function public.cp_transport_directory(uuid),
  public.cp_save_transport_profile(text,text,text,text,uuid,uuid),public.cp_save_transport_vehicle(uuid,text,text,uuid),
  public.cp_link_transport_account(uuid,uuid),public.cp_create_profile_parcel(jsonb,uuid,uuid,uuid),
  public.cp_admin_assign_carrier(uuid,uuid),public.cp_set_parcel_vehicle(uuid,uuid) from public,anon,authenticated;
grant execute on function public.cp_transport_directory(uuid),
  public.cp_save_transport_profile(text,text,text,text,uuid,uuid),public.cp_save_transport_vehicle(uuid,text,text,uuid),
  public.cp_link_transport_account(uuid,uuid),public.cp_create_profile_parcel(jsonb,uuid,uuid,uuid),
  public.cp_admin_assign_carrier(uuid,uuid),public.cp_set_parcel_vehicle(uuid,uuid) to authenticated;
commit;
