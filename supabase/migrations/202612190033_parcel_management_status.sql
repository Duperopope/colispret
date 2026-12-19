begin;
-- Administrative classification is deliberately distinct from private stage,
-- which alone drives scanners, evidence, and customer tracking.
alter table cp_private.parcels
 add column management_status text check(management_status in ('draft','received','inspection','labelled','stored','saturday','collected','transit','depot','delivered')),
 add column management_revision integer not null default 0 check(management_revision>=0);

create table cp_private.parcel_management_revisions(
 parcel_id uuid not null references cp_private.parcels(id),
 revision integer not null check(revision>0),
 previous_status text check(previous_status in ('draft','received','inspection','labelled','stored','saturday','collected','transit','depot','delivered')),
 chosen_status text check(chosen_status in ('draft','received','inspection','labelled','stored','saturday','collected','transit','depot','delivered')),
 verified_stage integer not null check(verified_stage between 0 and 7),
 verified_revision integer not null check(verified_revision>=0),
 actor_id uuid not null references cp_private.actors(user_id),
 operator_id text not null,
 at timestamptz not null default clock_timestamp(),
 reason text not null check(char_length(reason) between 3 and 120 and reason !~ '[[:cntrl:]]'),
 primary key(parcel_id,revision)
);
alter table cp_private.parcel_management_revisions enable row level security;
revoke all on cp_private.parcel_management_revisions from public,anon,authenticated;

create function public.cp_parcel_management_status(p_parcel_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; history jsonb;
begin
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
 select * into p from cp_private.parcels x where x.id=p_parcel_id and x.origin_site_id=a.site_id;
 if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
 select coalesce(jsonb_agg(to_jsonb(h) order by h.revision desc),'[]'::jsonb) into history
 from (select r.revision,r.previous_status,r.chosen_status,cp_private.status(r.verified_stage) as verified_status,
              r.operator_id,r.at,r.reason
       from cp_private.parcel_management_revisions r where r.parcel_id=p.id
       order by r.revision desc limit 20) h;
 return jsonb_build_object('status',p.management_status,'revision',p.management_revision,
   'verified_status',cp_private.status(p.stage),'verified_revision',p.status_revision,
   'targets',jsonb_build_array('draft','received','inspection','labelled','stored','saturday','collected','transit','depot','delivered'),'history',history);
end $$;

create function public.cp_set_parcel_management_status(
 p_parcel_id uuid,p_expected_revision integer,p_expected_verified_status text,
 p_expected_verified_revision integer,p_status text,p_reason text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; why text:=btrim(p_reason);
begin
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
 if (p_status is not null and p_status not in ('draft','received','inspection','labelled','stored','saturday','collected','transit','depot','delivered'))
  or why is null or char_length(why) not between 3 and 120 or why ~ '[[:cntrl:]]'
 then raise exception 'Statut de gestion ou motif invalide' using errcode='22023'; end if;
 select * into p from cp_private.parcels x where x.id=p_parcel_id and x.origin_site_id=a.site_id for update;
 if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
 perform cp_private.require_tata_admin();
 a:=cp_private.actor();
 if a.role is distinct from 'agency' or a.site_id is distinct from p.origin_site_id
 then raise exception 'Compte agence requis' using errcode='42501'; end if;
 if p.management_revision is distinct from p_expected_revision
  or cp_private.status(p.stage) is distinct from p_expected_verified_status
  or p.status_revision is distinct from p_expected_verified_revision
 then raise exception 'parcel_management_status_stale' using errcode='40001'; end if;
 if p.management_status is not distinct from p_status
 then return cp_private.parcel_view(p,a.role); end if;
 insert into cp_private.parcel_management_revisions(
  parcel_id,revision,previous_status,chosen_status,verified_stage,verified_revision,actor_id,operator_id,reason)
 values(p.id,p.management_revision+1,p.management_status,p_status,p.stage,p.status_revision,a.user_id,a.operator_id,why);
 update cp_private.parcels x set management_status=p_status,management_revision=p.management_revision+1 where x.id=p.id returning * into p;
 return cp_private.parcel_view(p,a.role);
end $$;

-- Existing draft remove must not erase administrative corrections.
create function cp_private.prevent_managed_parcel_removal() returns trigger
language plpgsql set search_path='' as $$
begin
 if old.management_revision>0 then raise exception 'Colis avec historique administratif' using errcode='55000'; end if;
 return old;
end $$;
create trigger cp_no_remove_managed_draft before delete on cp_private.parcels
 for each row execute function cp_private.prevent_managed_parcel_removal();

revoke all on function public.cp_parcel_management_status(uuid),
 public.cp_set_parcel_management_status(uuid,integer,text,integer,text,text),
 cp_private.prevent_managed_parcel_removal() from public,anon,authenticated;
grant execute on function public.cp_parcel_management_status(uuid),
 public.cp_set_parcel_management_status(uuid,integer,text,integer,text,text) to authenticated;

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
      else '{}'::jsonb end
$$;

commit;
