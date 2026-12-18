begin;
-- A local, reversible custody hold and one internal instruction. No fields
-- printed on a receipt, routing fields, scan history or tracking are rewritten.
-- A hold modifies the same row that the handoff locks, including at strict
-- isolation levels; the old tuple must never allow pickup after a hold.
alter table cp_private.parcels
 add column operational_hold boolean not null default false,
 add column operational_revision integer not null default 0 check(operational_revision>=0);
create index cp_held_parcel_office_page on cp_private.parcels(origin_site_id,created_at desc,id desc)
 where stage in (2,3) and operational_hold;
create table cp_private.parcel_operation_revisions(
 parcel_id uuid not null references cp_private.parcels(id),
 revision integer not null check(revision>0),
 held boolean not null,
 note text not null check(length(note)<=240 and note !~ '[[:cntrl:]]'),
 reason text not null check(length(reason) between 3 and 120 and reason !~ '[[:cntrl:]]'),
 actor_id uuid not null references cp_private.actors(user_id),
 operator_id text not null,
 at timestamptz not null default clock_timestamp(),
 primary key(parcel_id,revision)
);
alter table cp_private.parcel_operation_revisions enable row level security;
revoke all on cp_private.parcel_operation_revisions from public,anon,authenticated;

create function cp_private.parcel_operations(p_parcel_id uuid) returns jsonb
language sql stable set search_path='' as $$
 with entries as (
  select r.revision,r.held,r.note,r.reason,r.at,r.operator_id
  from cp_private.parcel_operation_revisions r
  where r.parcel_id=p_parcel_id order by r.revision desc limit 20
 ), payload as (
  select coalesce(jsonb_agg(to_jsonb(e) order by e.revision desc),'[]'::jsonb) as h from entries e
 )
 select jsonb_build_object('revision',coalesce((h#>>'{0,revision}')::integer,0),
   'held',coalesce((h#>>'{0,held}')::boolean,false),'note',coalesce(h#>>'{0,note}',''),'history',h) from payload
$$;

create function public.cp_admin_parcel_operations(p_parcel_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor();
begin
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
 if not exists(select from cp_private.parcels p where p.id=p_parcel_id and p.origin_site_id=a.site_id)
 then raise exception 'Colis introuvable' using errcode='P0002'; end if;
 return cp_private.parcel_operations(p_parcel_id);
end $$;

create function public.cp_admin_update_parcel_operations(p_parcel_id uuid,p_expected_revision integer,
 p_held boolean,p_note text,p_reason text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels;
 r cp_private.parcel_operation_revisions;
 clean_note text:=btrim(coalesce(p_note,'')); clean_reason text:=btrim(p_reason);
begin
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
 if p_expected_revision is null or p_expected_revision<0 or p_held is null or clean_reason is null
  or length(clean_reason) not between 3 and 120 or length(clean_note)>240
  or clean_note ~ '[[:cntrl:]]' or clean_reason ~ '[[:cntrl:]]'
 then raise exception 'CP_PARCEL_OPERATIONS_INVALID' using errcode='22023'; end if;
 -- Same row lock as the existing handoff RPC. Once a parcel has left the
 -- origin office, a stale command cannot put it "back" under origin control.
 select * into p from cp_private.parcels x where x.id=p_parcel_id and x.origin_site_id=a.site_id for update;
 if not found then raise exception 'Colis introuvable' using errcode='P0002'; end if;
 perform cp_private.require_tata_admin();
 a:=cp_private.actor();
 if a.role is distinct from 'agency' or a.site_id is distinct from p.origin_site_id
 then raise exception 'Compte agence requis' using errcode='42501'; end if;
 if p.stage not in (2,3) then raise exception 'CP_PARCEL_NOT_STORED' using errcode='55000'; end if;
 select * into r from cp_private.parcel_operation_revisions x
 where x.parcel_id=p.id order by x.revision desc limit 1;
 if p.operational_revision<>p_expected_revision
 then raise exception 'CP_PARCEL_OPERATIONS_STALE' using errcode='40001'; end if;
 if p.operational_hold=p_held and coalesce(r.note,'')=clean_note then return cp_private.parcel_operations(p.id); end if;
 insert into cp_private.parcel_operation_revisions(parcel_id,revision,held,note,reason,actor_id,operator_id)
 values(p.id,p_expected_revision+1,p_held,clean_note,clean_reason,a.user_id,a.operator_id);
 update cp_private.parcels set operational_hold=p_held,operational_revision=p_expected_revision+1 where id=p.id;
 return cp_private.parcel_operations(p.id);
end $$;

-- Runs inside the write transaction, after the parcel lock. If blocked,
-- PostgreSQL rolls back the pickup event and all other writes from the scan.
create function cp_private.guard_held_parcel() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.stage is distinct from old.stage and old.operational_hold then
  raise exception 'CP_PARCEL_ON_HOLD' using errcode='55000';
 end if;
 return new;
end $$;
create trigger cp_held_stage_guard before update of stage on cp_private.parcels
 for each row execute function cp_private.guard_held_parcel();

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
    ),'[]'::jsonb))||case when actor_role='agency' and p.deposit_receipt_id is not null
      then jsonb_build_object('deposit_receipt_id',p.deposit_receipt_id,'receipt_position',p.receipt_position)
      else '{}'::jsonb end||case when p.stage in (2,3) and p.operational_hold
      then jsonb_build_object('operational_hold',true) else '{}'::jsonb end
$$;

create function public.cp_admin_held_parcels(p_before_created_at timestamptz default null,
 p_before_id uuid default null,p_tracking_number text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor();
 tracking text:=upper(nullif(btrim(p_tracking_number),''));
begin
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
 if (p_before_created_at is null)<>(p_before_id is null)
  or (p_before_created_at is not null and not isfinite(p_before_created_at))
  or (tracking is not null and tracking !~ '^TG(-[0-9A-F]{4}){5}$')
 then raise exception 'Filtre de colis invalide' using errcode='22023'; end if;
 return (
  with found as (
   select p as parcel,p.created_at,p.id from cp_private.parcels p
   where p.origin_site_id=a.site_id and p.stage in (2,3) and p.operational_hold
    and (tracking is null or p.tracking_number=tracking)
    and (p_before_created_at is null or (p.created_at,p.id)<(p_before_created_at,p_before_id))
   order by p.created_at desc,p.id desc limit 31
  ), numbered as (select f.*,row_number() over(order by f.created_at desc,f.id desc) n from found f)
  select jsonb_build_object('parcels',coalesce(jsonb_agg(cp_private.parcel_view(parcel,'agency') order by n) filter(where n<=30),'[]'::jsonb),
   'next_cursor',case when count(*)>30 then (jsonb_agg(jsonb_build_object('id',id,'created_at',created_at)) filter(where n=30))->0 end)
  from numbered
 );
end $$;

revoke all on function cp_private.parcel_operations(uuid),cp_private.guard_held_parcel(),
 public.cp_admin_parcel_operations(uuid),public.cp_admin_update_parcel_operations(uuid,integer,boolean,text,text),
 public.cp_admin_held_parcels(timestamptz,uuid,text) from public,anon,authenticated;
grant execute on function public.cp_admin_parcel_operations(uuid),
 public.cp_admin_update_parcel_operations(uuid,integer,boolean,text,text),
 public.cp_admin_held_parcels(timestamptz,uuid,text) to authenticated;
commit;
