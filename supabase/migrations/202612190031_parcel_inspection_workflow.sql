begin;
-- Older shipments aren't administratively reset. New shipments start with a
-- mandatory inspection between handing over the receipt and confirming labelling.
alter table cp_private.parcels add column inspection_required boolean not null default false;
alter table cp_private.parcels alter column inspection_required set default true;
create table cp_private.parcel_inspections(
 parcel_id uuid not null references cp_private.parcels(id),
 revision integer not null check(revision>0),
 status_revision integer not null check(status_revision>=0),
 outcome text not null check(outcome in ('accepted','held','object_removed')),
 reason text not null check(length(reason)<=120 and reason !~ '[[:cntrl:]]'),
 declaration_id uuid references cp_private.parcel_declarations(id),
 actor_id uuid not null references cp_private.actors(user_id),
 operator_id text not null,
 at timestamptz not null default clock_timestamp(),
 primary key(parcel_id,revision),
 check((outcome='object_removed')=(declaration_id is not null))
);
alter table cp_private.parcel_inspections enable row level security;
revoke all on cp_private.parcel_inspections from public,anon,authenticated;

create function cp_private.parcel_inspection_info(p cp_private.parcels) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('required',p.inspection_required,'revision',coalesce(i.revision,0),
  'outcome',case when i.status_revision=p.status_revision or p.stage>1 then i.outcome end,
  'reason',case when i.status_revision=p.status_revision or p.stage>1 then i.reason end,
  'at',i.at,'operator_id',i.operator_id)
 from (select 1) dummy left join lateral (select * from cp_private.parcel_inspections x where x.parcel_id=p.id order by x.revision desc limit 1) i on true
$$;

create function cp_private.parcel_saturday(p_site uuid) returns date
language sql stable set search_path='' as $$
 select local_day+((6-extract(isodow from local_day)::integer+7)%7)
 from (select (statement_timestamp() at time zone cp_private.declaration_country_zone(o.country))::date local_day
  from cp_private.office_profiles o where o.site_id=p_site) days
$$;

create function public.cp_record_parcel_inspection(
 p_id uuid,p_expected_revision integer,p_expected_status_revision integer,p_outcome text,p_reason text,
 p_object_label text default null,p_quantity integer default null
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; i cp_private.parcel_inspections;
 reason text:=btrim(coalesce(p_reason,'')); entry_id uuid;
begin
 if a.role is distinct from 'agency' then raise exception 'Bureau de départ requis' using errcode='42501'; end if;
 if p_outcome is null or p_outcome not in ('accepted','held','object_removed')
    or char_length(reason)>120 or reason ~ '[[:cntrl:]]'
    or (p_outcome='held' and char_length(reason)<3)
    or (p_outcome<>'object_removed' and (p_object_label is not null or p_quantity is not null))
 then raise exception 'Vérification invalide' using errcode='22023'; end if;
 select * into p from cp_private.parcels where id=p_id and origin_site_id=a.site_id for update;
 if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
 a:=cp_private.actor();
 if a.role is distinct from 'agency' or a.site_id is distinct from p.origin_site_id then
  raise exception 'Bureau de départ requis' using errcode='42501';
 end if;
 select * into i from cp_private.parcel_inspections x where x.parcel_id=p.id order by x.revision desc limit 1;
 if p.stage<>1 or p.status_revision is distinct from p_expected_status_revision
  or coalesce(i.revision,0) is distinct from p_expected_revision
 then raise exception 'CP_INSPECTION_STALE' using errcode='40001'; end if;
 if p_outcome='object_removed' then
  entry_id:=gen_random_uuid();
  perform public.cp_add_parcel_declaration(p.id,p_object_label,p_quantity,entry_id);
 end if;
 if i.status_revision=p.status_revision and i.outcome=p_outcome and i.reason=reason and entry_id is null
 then return cp_private.parcel_view(p,a.role); end if;
 insert into cp_private.parcel_inspections(parcel_id,revision,status_revision,outcome,reason,declaration_id,actor_id,operator_id)
 values(p.id,p_expected_revision+1,p.status_revision,p_outcome,reason,entry_id,a.user_id,a.operator_id);
 return cp_private.parcel_view(p,a.role);
end $$;

-- Runs under the same row lock as the transition, including old clients.
-- Held inspections stay a hard stop, even on legacy parcels.
create function cp_private.guard_parcel_inspection() returns trigger
language plpgsql security definer set search_path='' as $$
declare result text;
begin
 if old.stage<>1 or new.stage<>2 then return new; end if;
 select case when i.status_revision=old.status_revision then i.outcome end into result
 from cp_private.parcel_inspections i where i.parcel_id=old.id order by i.revision desc limit 1;
 if result='held' or (old.inspection_required and result is distinct from 'accepted' and result is distinct from 'object_removed')
 then raise exception 'CP_INSPECTION_REQUIRED' using errcode='55000'; end if;
 return new;
end $$;
create trigger cp_parcel_inspection_guard before update of stage on cp_private.parcels
 for each row execute function cp_private.guard_parcel_inspection();

revoke all on function cp_private.parcel_inspection_info(cp_private.parcels),cp_private.parcel_saturday(uuid),
 cp_private.guard_parcel_inspection(),public.cp_record_parcel_inspection(uuid,integer,integer,text,text,text,integer)
 from public,anon,authenticated;
grant execute on function public.cp_record_parcel_inspection(uuid,integer,integer,text,text,text,integer) to authenticated;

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
      case when p.stage=3 then jsonb_strip_nulls(jsonb_build_object('saturday_departure',cp_private.parcel_saturday(p.origin_site_id))) else '{}'::jsonb end
$$;
commit;
