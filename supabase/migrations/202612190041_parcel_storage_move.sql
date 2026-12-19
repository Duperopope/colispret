begin;
-- Movement inside the current origin office. The original scan remains intact.
alter table cp_private.parcels add column storage_revision integer not null default 0 check(storage_revision>=0);
create table cp_private.parcel_storage_moves(
 parcel_id uuid not null references cp_private.parcels(id),
 status_revision integer not null check(status_revision>=0),
 revision integer not null check(revision>0),
 previous_location text not null check(char_length(previous_location) between 1 and 80),
 location text not null check(char_length(location) between 1 and 80 and location !~ '[[:cntrl:]]'),
 reason text not null check(char_length(reason) between 3 and 120 and reason !~ '[[:cntrl:]]'),
 actor_id uuid not null references cp_private.actors(user_id),
 operator_id text not null,
 at timestamptz not null default clock_timestamp(),
 primary key(parcel_id,revision)
);
alter table cp_private.parcel_storage_moves enable row level security;
revoke all on cp_private.parcel_storage_moves from public,anon,authenticated;

create function cp_private.parcel_storage_options(p cp_private.parcels) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object(
   'eligible',p.stage=3 and not p.archived and e.location is not null,
   'status_revision',p.status_revision,
   'revision',p.storage_revision,
   'location',case when p.stage=3 then coalesce(r.location,e.location) end,
   'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.status_revision desc,h.revision desc)
     from (select m.status_revision,m.revision,m.previous_location,m.location,m.reason,m.operator_id,m.at
      from cp_private.parcel_storage_moves m where m.parcel_id=p.id
      order by m.status_revision desc,m.revision desc limit 20) h),'[]'::jsonb))
 from (select 1) base
 left join lateral (select e0.location from cp_private.current_parcel_events(p.id) e0
   where e0.stage=3 and e0.site_id=p.origin_site_id and char_length(btrim(e0.location))>0 limit 1) e on true
 left join lateral (select r0.location,r0.revision from cp_private.parcel_storage_moves r0
   where r0.parcel_id=p.id and r0.status_revision=p.status_revision order by r0.revision desc limit 1) r on true
$$;

create function public.cp_admin_parcel_storage_options(p_parcel_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels;
begin
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
 select * into p from cp_private.parcels x where x.id=p_parcel_id and x.origin_site_id=a.site_id;
 if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
 return cp_private.parcel_storage_options(p);
end $$;

create function public.cp_admin_move_parcel_storage(
 p_parcel_id uuid,p_expected_status_revision integer,p_expected_revision integer,
 p_location text,p_reason text,p_confirmed_in_office boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; info jsonb;
 loc text:=btrim(p_location); why text:=btrim(p_reason);
begin
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
 if loc is null or char_length(loc) not between 1 and 80 or loc ~ '[[:cntrl:]]'
  or why is null or char_length(why) not between 3 and 120 or why ~ '[[:cntrl:]]'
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

revoke all on function cp_private.parcel_storage_options(cp_private.parcels),
 public.cp_admin_parcel_storage_options(uuid),public.cp_admin_move_parcel_storage(uuid,integer,integer,text,text,boolean)
 from public,anon,authenticated;
grant execute on function public.cp_admin_parcel_storage_options(uuid),
 public.cp_admin_move_parcel_storage(uuid,integer,integer,text,text,boolean) to authenticated;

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
      from cp_private.current_parcel_events(p.id) e
    ),'[]'::jsonb))||case when actor_role='agency' and p.deposit_receipt_id is not null
      then jsonb_build_object('deposit_receipt_id',p.deposit_receipt_id,'receipt_position',p.receipt_position)
      else '{}'::jsonb end||case when p.stage in (2,3) and p.operational_hold
      then jsonb_build_object('operational_hold',true) else '{}'::jsonb end||
      case when actor_role='agency' and p.stage=3 and exists(select from cp_private.sites s
        where s.id=p.origin_site_id and s.active and s.pickup_control_required)
      then jsonb_build_object('pickup_control_required',true,'pickup_driver_matricule',(select a.operator_id from cp_private.actors a
        where a.user_id=p.carrier_user_id and a.site_id=p.origin_site_id and a.active and a.role='carrier'))
      else '{}'::jsonb end||
      case when p.status_revision>0 then jsonb_build_object('status_revision',p.status_revision) else '{}'::jsonb end||
      case when actor_role='agency' and p.stage between 1 and 3
        then jsonb_build_object('inspection',cp_private.parcel_inspection_info(p)) else '{}'::jsonb end||
      case when p.stage=3 then jsonb_strip_nulls(jsonb_build_object('saturday_departure',cp_private.parcel_saturday(p.origin_site_id))) else '{}'::jsonb end||
      case when actor_role='agency' and p.management_revision>0 then jsonb_build_object(
        'management_status',p.management_status,'management_revision',p.management_revision)
      else '{}'::jsonb end||
      case when actor_role='agency' and p.removal_revision>0 then jsonb_build_object(
        'archived',p.archived,'removal_revision',p.removal_revision)
      else '{}'::jsonb end||
      case when p.stage=3 and actor_role in ('agency','carrier')
        then coalesce((select jsonb_build_object('storage_location',r.location,'storage_revision',r.revision)
          from cp_private.parcel_storage_moves r where r.parcel_id=p.id and r.status_revision=p.status_revision
          order by r.revision desc limit 1),'{}'::jsonb)
        else '{}'::jsonb end||
      case when actor_role='agency' and p.storage_revision>0 then jsonb_build_object('storage_revision',p.storage_revision)
        else '{}'::jsonb end
$$;



commit;
