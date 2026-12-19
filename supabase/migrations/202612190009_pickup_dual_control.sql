begin;
-- Opt-in. Pending grants from a previous policy revision cannot be replayed.
alter table cp_private.sites
 add column pickup_control_required boolean not null default false,
 add column pickup_control_revision bigint not null default 0;

create table cp_private.pickup_clearances(
 id uuid primary key default pg_catalog.gen_random_uuid(),
 parcel_id uuid not null references cp_private.parcels(id),
 site_id uuid not null references cp_private.sites(id),
 policy_revision bigint not null,
 driver_id uuid not null references cp_private.actors(user_id),
 profile_id uuid not null,
 vehicle_id uuid not null,
 vehicle_snapshot jsonb not null,
 confirmed_by uuid not null references cp_private.actors(user_id),
 confirmer_matricule text not null,
 driver_matricule text not null,
 confirmed_at timestamptz not null,
 expires_at timestamptz not null,
 used_at timestamptz,
 revoked_at timestamptz,
 check (confirmed_by<>driver_id and expires_at>confirmed_at)
);
create unique index cp_pickup_one_used on cp_private.pickup_clearances(parcel_id) where used_at is not null;
create index cp_pickup_latest on cp_private.pickup_clearances(parcel_id,expires_at desc);
alter table cp_private.pickup_clearances enable row level security;
revoke all on cp_private.pickup_clearances from public,anon,authenticated;

create function public.cp_pickup_policy_v1(p_site uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform cp_private.require_dev_admin();
 return (select jsonb_build_object('required',pickup_control_required,'revision',pickup_control_revision::text)
  from cp_private.sites where id=p_site and active and kind in ('agency','both'));
end $$;

create function public.cp_configure_pickup_v1(p_site uuid,p_required boolean,p_expected_revision bigint)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s cp_private.sites;
begin
 -- This first rollout control is reserved to the owner with strong auth.
 perform cp_private.require_dev_admin();
 if p_required is null then raise exception 'Politique d’enlèvement invalide' using errcode='22023'; end if;
 select * into s from cp_private.sites where id=p_site and active and kind in ('agency','both') for update;
 if not found then raise exception 'Bureau d’expédition introuvable' using errcode='22023'; end if;
 if p_expected_revision is distinct from s.pickup_control_revision then raise exception 'Le réglage a changé. Rechargez avant de réessayer.' using errcode='40001'; end if;
 update cp_private.sites set pickup_control_required=p_required,pickup_control_revision=pickup_control_revision+1
 where id=p_site and pickup_control_required is distinct from p_required;
 if found then
  insert into cp_private.admin_audit(actor_id,resource,action,target_id,details)
  values(auth.uid(),'sites','pickup_control_v1',p_site,jsonb_build_object('required',p_required));
 end if;
 return jsonb_build_object('required',p_required,'revision',(s.pickup_control_revision+
  case when s.pickup_control_required is distinct from p_required then 1 else 0 end)::text);
end $$;

create function public.cp_confirm_pickup_release_v1(p_parcel uuid,p_scanned_parcel uuid)
returns timestamptz language plpgsql security definer set search_path='' as $$
declare a cp_private.actors; d cp_private.actors; p cp_private.parcels; s cp_private.sites; t timestamptz; expiry timestamptz;
begin
 a:=cp_private.actor();
 if a.user_id is null or a.role<>'agency' then raise exception 'Un agent du bureau doit confirmer la remise' using errcode='42501'; end if;
 select * into p from cp_private.parcels where id=p_parcel and origin_site_id=a.site_id for update;
 if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
 select * into s from cp_private.sites where id=p.origin_site_id and active for share;
 if not found then raise exception 'Bureau inactif' using errcode='42501'; end if;
 perform 1 from cp_private.actors where user_id=a.user_id and role='agency' and active and site_id=s.id for share;
 if not found then raise exception 'Compte du bureau inactif' using errcode='42501'; end if;
 if not s.pickup_control_required or p.stage<>3 or p.operational_hold
    or p.transport_profile_id is null or p.transport_vehicle_id is null or p_scanned_parcel is distinct from p.id
 then raise exception 'La remise ne peut pas être validée' using errcode='55000'; end if;
 select * into d from cp_private.actors where user_id=p.carrier_user_id and role='carrier' and active and site_id=s.id for share;
 if not found or d.user_id=a.user_id then raise exception 'Conducteur séparé et actif requis' using errcode='42501'; end if;
 -- Repeat of the same confirmation returns the existing deadline, not a second grant.
 t:=clock_timestamp();
 select c.expires_at into expiry from cp_private.pickup_clearances c
 where c.parcel_id=p.id and c.policy_revision=s.pickup_control_revision and c.driver_id=d.user_id
 and c.profile_id=p.transport_profile_id and c.vehicle_id=p.transport_vehicle_id and c.vehicle_snapshot=p.transport_snapshot
 and c.confirmed_by=a.user_id and c.used_at is null and c.revoked_at is null and c.expires_at>t
 order by c.expires_at desc limit 1;
 if found then return expiry; end if;
 insert into cp_private.pickup_clearances(parcel_id,site_id,policy_revision,driver_id,profile_id,vehicle_id,vehicle_snapshot,
 confirmed_by,confirmer_matricule,driver_matricule,confirmed_at,expires_at)
 values(p.id,s.id,s.pickup_control_revision,d.user_id,p.transport_profile_id,p.transport_vehicle_id,p.transport_snapshot,
 a.user_id,a.operator_id,d.operator_id,t,t+interval '10 minutes')
 returning expires_at into expiry;
 return expiry;
end $$;

-- Runs under the row lock of the existing stage transition. A rejected or
-- failed pickup rolls back clearance consumption and the custody insert.
create function cp_private.enforce_pickup_clearance_v1() returns trigger
language plpgsql set search_path='' as $$
declare s cp_private.sites; chosen uuid; t timestamptz;
begin
 if old.stage<>3 or new.stage<>4 then return new; end if;
 select * into s from cp_private.sites where id=old.origin_site_id and active for share;
 if not found then raise exception 'Bureau inactif' using errcode='42501'; end if;
 if not s.pickup_control_required then return new; end if;
 t:=clock_timestamp();
 select c.id into chosen from cp_private.pickup_clearances c
 join cp_private.actors a on a.user_id=c.confirmed_by and a.role='agency' and a.active and a.site_id=s.id
 where c.parcel_id=old.id and c.site_id=s.id and c.policy_revision=s.pickup_control_revision
 and c.driver_id=old.carrier_user_id and c.profile_id=old.transport_profile_id and c.vehicle_id=old.transport_vehicle_id
 and c.vehicle_snapshot=old.transport_snapshot and c.used_at is null and c.revoked_at is null and c.expires_at>t
 order by c.expires_at desc,c.id limit 1 for share of a;
 if not found then raise exception 'Le bureau doit confirmer la remise en présence du conducteur' using errcode='CPR01'; end if;
 update cp_private.pickup_clearances set used_at=t where id=chosen;
 return new;
end $$;
create trigger cp_pickup_clearance_v1 before update of stage on cp_private.parcels
 for each row execute function cp_private.enforce_pickup_clearance_v1();
-- A changed assignment or hold burns pending clearances even if a later
-- edit restores the earlier values. Parcel mutation has the same row lock.
create function cp_private.revoke_pickup_clearance_on_change_v1() returns trigger
language plpgsql set search_path='' as $$
begin
 if row(old.carrier_user_id,old.transport_profile_id,old.transport_vehicle_id,old.transport_snapshot,
        old.origin_site_id,old.depot_site_id,old.operational_hold) is distinct from
    row(new.carrier_user_id,new.transport_profile_id,new.transport_vehicle_id,new.transport_snapshot,
        new.origin_site_id,new.depot_site_id,new.operational_hold) then
  update cp_private.pickup_clearances set revoked_at=clock_timestamp()
  where parcel_id=old.id and used_at is null and revoked_at is null;
 end if;
 return new;
end $$;
create trigger cp_revoke_pickup_clearance_v1
 before update of carrier_user_id,transport_profile_id,transport_vehicle_id,transport_snapshot,origin_site_id,depot_site_id,operational_hold
 on cp_private.parcels for each row execute function cp_private.revoke_pickup_clearance_on_change_v1();
revoke all on function public.cp_configure_pickup_v1(uuid,boolean,bigint),public.cp_pickup_policy_v1(uuid),public.cp_confirm_pickup_release_v1(uuid,uuid) from public,anon,authenticated;
grant execute on function public.cp_configure_pickup_v1(uuid,boolean,bigint),public.cp_pickup_policy_v1(uuid),public.cp_confirm_pickup_release_v1(uuid,uuid) to authenticated;
create or replace function cp_private.parcel_view(p cp_private.parcels, actor_role text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id',p.id,
    'tracking_number',p.tracking_number,
    'created_at',to_char(p.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'status',cp_private.status(p.stage),
    'data',case actor_role
      when 'carrier' then jsonb_build_object('ref',p.data->'ref',
        'sender',jsonb_build_object('city',p.data#>>'{sender,city}'),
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
    ),'[]'::jsonb))||case when actor_role='agency' and p.deposit_receipt_id is not null
      then jsonb_build_object('deposit_receipt_id',p.deposit_receipt_id,'receipt_position',p.receipt_position)
      else '{}'::jsonb end||case when p.stage in (2,3) and p.operational_hold
      then jsonb_build_object('operational_hold',true) else '{}'::jsonb end||
      case when actor_role='agency' and p.stage=3 and exists(select from cp_private.sites s
        where s.id=p.origin_site_id and s.active and s.pickup_control_required)
      then jsonb_build_object('pickup_control_required',true,'pickup_driver_matricule',(select a.operator_id from cp_private.actors a
        where a.user_id=p.carrier_user_id and a.site_id=p.origin_site_id and a.active and a.role='carrier'))
      else '{}'::jsonb end
$$;
commit;
