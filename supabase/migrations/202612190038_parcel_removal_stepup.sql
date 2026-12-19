begin;
alter table cp_private.parcels
 add column archived boolean not null default false,
 add column removal_revision integer not null default 0 check(removal_revision>=0);
create index cp_agency_archived_page on cp_private.parcels(origin_site_id,created_at desc,id desc) where archived;

-- Server validates Auth-signed proof of a new password and MFA login. Never
-- accept a time, credential, or step-up flag supplied as an RPC argument.
create table cp_private.parcel_removal_auth_usage(
 session_id uuid primary key,
 actor_id uuid not null references auth.users(id),
 used_at timestamptz not null default clock_timestamp()
);
alter table cp_private.parcel_removal_auth_usage enable row level security;
revoke all on cp_private.parcel_removal_auth_usage from public,anon,authenticated;

create function cp_private.consume_parcel_removal_auth() returns void
language plpgsql security definer set search_path='' as $$
declare claims jsonb:=auth.jwt(); methods jsonb; sid uuid; pw numeric; mfa numeric; now_s numeric:=extract(epoch from clock_timestamp());
begin
 if coalesce(claims->>'aal','')<>'aal2' or coalesce(claims->>'session_id','') !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
 then raise exception 'CP_REMOVAL_STEP_UP_REQUIRED' using errcode='42501'; end if;
 methods:=claims->'amr';
 if jsonb_typeof(methods) is distinct from 'array' then raise exception 'CP_REMOVAL_STEP_UP_REQUIRED' using errcode='42501'; end if;
 if jsonb_array_length(methods) not between 2 and 20 then raise exception 'CP_REMOVAL_STEP_UP_REQUIRED' using errcode='42501'; end if;
 select max(case when m->>'method'='password' then (m->>'timestamp')::numeric end),
        max(case when m->>'method'='totp' then (m->>'timestamp')::numeric end)
 into pw,mfa from jsonb_array_elements(methods) m
 where jsonb_typeof(m->'timestamp')='number' and m->>'timestamp' ~ '^[0-9]{1,14}$';
 sid:=(claims->>'session_id')::uuid;
 if pw is null or mfa is null or least(pw,mfa)<now_s-120 or greatest(pw,mfa)>now_s+3 or mfa<pw
    or not exists(select from auth.sessions s where s.id=sid and s.user_id=auth.uid())
 then raise exception 'CP_REMOVAL_STEP_UP_REQUIRED' using errcode='42501'; end if;
 insert into cp_private.parcel_removal_auth_usage(session_id,actor_id) values(sid,auth.uid())
 on conflict(session_id) do nothing;
 if not found then raise exception 'CP_REMOVAL_STEP_UP_REQUIRED' using errcode='42501'; end if;
end $$;

create function cp_private.parcel_removal_action(p cp_private.parcels) returns text
language sql stable set search_path='' as $$
 select case
  when p.archived then 'restore'
  when p.stage=7 then 'archive'
  when p.stage=0 and p.deposit_receipt_id is null and not exists(select from cp_private.events e where e.parcel_id=p.id)
   then case when p.management_revision=0 then 'delete' else 'archive' end
  else 'blocked' end
$$;

create function public.cp_admin_parcel_removal_options(p_parcel_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; action text;
begin
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
 select * into p from cp_private.parcels x where x.id=p_parcel_id and x.origin_site_id=a.site_id;
 if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
 action:=cp_private.parcel_removal_action(p);
 return jsonb_build_object('action',action,'status',cp_private.status(p.stage),'status_revision',p.status_revision,
  'revision',p.removal_revision,'blocked',case when action='blocked' then
    case when p.stage=0 and p.deposit_receipt_id is not null then 'grouped' else 'active' end end);
end $$;

create function public.cp_admin_apply_parcel_removal(
 p_parcel_id uuid,p_action text,p_expected_revision integer,p_expected_status text,
 p_expected_status_revision integer,p_reason text
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; action text; why text:=btrim(p_reason);
begin
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
 if p_action is null or p_action not in ('delete','archive','restore')
  or why is null or char_length(why) not between 3 and 120 or why ~ '[[:cntrl:]]'
 then raise exception 'Motif de gestion invalide' using errcode='22023'; end if;
 select * into p from cp_private.parcels x where x.id=p_parcel_id and x.origin_site_id=a.site_id for update;
 if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
 perform cp_private.require_tata_admin();
 a:=cp_private.actor();
 if a.role is distinct from 'agency' or a.site_id is distinct from p.origin_site_id
 then raise exception 'Compte agence requis' using errcode='42501'; end if;
 if p.removal_revision is distinct from p_expected_revision or p.status_revision is distinct from p_expected_status_revision
  or cp_private.status(p.stage) is distinct from p_expected_status
 then raise exception 'CP_REMOVAL_STALE' using errcode='40001'; end if;
 action:=cp_private.parcel_removal_action(p);
 if action is distinct from p_action
 then raise exception 'CP_REMOVAL_BLOCKED' using errcode='55000'; end if;
 perform cp_private.consume_parcel_removal_auth();
 if action='delete' then
  delete from cp_private.parcels x where x.id=p.id;
 else
  update cp_private.parcels x set archived=(action='archive'),removal_revision=p.removal_revision+1 where x.id=p.id;
 end if;
 insert into cp_private.admin_audit(actor_id,resource,action,target_id,details)
 values(a.user_id,'parcels',case action when 'delete' then 'delete_draft' else action end,p.id,
  jsonb_build_object('site_id',a.site_id,'reason',why,'verified_status',cp_private.status(p.stage)));
 return jsonb_build_object('id',p.id,'action',action);
end $$;

-- Existing installed versions must update before deleting. Keeping its named
-- entry lets PostgREST return a controlled authorization error rather than 404.
create or replace function public.cp_delete_parcel_draft(p_id uuid,p_tracking_number text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 raise exception 'CP_REMOVAL_STEP_UP_REQUIRED' using errcode='42501';
end $$;

create function cp_private.guard_archived_parcel() returns trigger
language plpgsql set search_path='' as $$
begin
 if old.archived and new.stage is distinct from old.stage then
  raise exception 'CP_REMOVAL_ARCHIVED' using errcode='55000';
 end if;
 return new;
end $$;
create trigger cp_no_advance_archived before update of stage on cp_private.parcels
 for each row execute function cp_private.guard_archived_parcel();

create function public.cp_admin_archived_parcels(p_before_created_at timestamptz default null,p_before_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor();
begin
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
 if (p_before_created_at is null)<>(p_before_id is null) or (p_before_created_at is not null and not isfinite(p_before_created_at))
 then raise exception 'Curseur invalide' using errcode='22023'; end if;
 return (
  with entries as (
    select p as parcel,p.created_at,p.id from cp_private.parcels p where p.origin_site_id=a.site_id and p.archived
     and (p_before_created_at is null or (p.created_at,p.id)<(p_before_created_at,p_before_id))
    order by p.created_at desc,p.id desc limit 31
   ), ranked as (select e.*,row_number() over(order by e.created_at desc,e.id desc) n from entries e)
  select jsonb_build_object(
   'parcels',coalesce(jsonb_agg(cp_private.parcel_view(parcel,'agency') order by n) filter(where n<=30),'[]'::jsonb),
   'next_cursor',case when count(*)>30 then (jsonb_agg(jsonb_build_object('created_at',created_at,'id',id)) filter(where n=30))->0 end)
  from ranked
 );
end $$;

revoke all on function cp_private.consume_parcel_removal_auth(),cp_private.parcel_removal_action(cp_private.parcels),
 cp_private.guard_archived_parcel(),public.cp_admin_parcel_removal_options(uuid),public.cp_admin_archived_parcels(timestamptz,uuid),
 public.cp_admin_apply_parcel_removal(uuid,text,integer,text,integer,text) from public,anon,authenticated;
grant execute on function public.cp_admin_parcel_removal_options(uuid),public.cp_admin_archived_parcels(timestamptz,uuid),
 public.cp_admin_apply_parcel_removal(uuid,text,integer,text,integer,text) to authenticated;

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
      else '{}'::jsonb end
$$;


create or replace function public.cp_page_parcels(
  p_before_created_at timestamptz default null,
  p_before_id uuid default null,
  p_limit integer default 50
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  a cp_private.actors:=cp_private.actor();
  bound_at timestamptz:=coalesce(p_before_created_at,'infinity'::timestamptz);
  bound_id uuid:=coalesce(p_before_id,'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid);
  result jsonb;
begin
  if a.user_id is null then raise exception 'Compte opérateur requis' using errcode='42501'; end if;
  if (p_before_created_at is null)<>(p_before_id is null) or
     (p_before_created_at is not null and not isfinite(p_before_created_at)) or
     p_limit is null or p_limit not between 1 and 100 then
    raise exception 'Curseur ou taille de page invalide' using errcode='22023';
  end if;
  -- Each branch can use the role's covering sort keys and bound its work.
  -- Reuse the canonical visibility predicate and presentation projection.
  with entries as (
    (select p as parcel,p.created_at,p.id from cp_private.parcels p
     where a.role='agency' and p.origin_site_id=a.site_id and not p.archived and cp_private.visible(a,p)
       and (p.created_at,p.id)<(bound_at,bound_id)
     order by p.created_at desc,p.id desc limit (p_limit+1))
    union all
    (select p as parcel,p.created_at,p.id from cp_private.parcels p
     where a.role='carrier' and p.carrier_user_id=a.user_id and p.origin_site_id=a.site_id and p.stage>=3 and cp_private.visible(a,p)
       and (p.created_at,p.id)<(bound_at,bound_id)
     order by p.created_at desc,p.id desc limit (p_limit+1))
    union all
    (select p as parcel,p.created_at,p.id from cp_private.parcels p
     where a.role='depot' and p.depot_site_id=a.site_id and p.stage>=5 and cp_private.visible(a,p)
       and (p.created_at,p.id)<(bound_at,bound_id)
     order by p.created_at desc,p.id desc limit (p_limit+1))
  ), ranked as (
    select entries.*,row_number() over(order by created_at desc,id desc) as n from entries
  )
  select jsonb_build_object(
    'parcels',coalesce(jsonb_agg(cp_private.parcel_view(parcel,a.role) order by n) filter(where n<=p_limit),'[]'::jsonb),
    'next_cursor',case when count(*)>p_limit then (jsonb_agg(jsonb_build_object(
      'created_at',to_char(created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
      'id',id)) filter(where n=p_limit))->0 else null end
  ) into result from ranked;
  return result;
end $$;

create or replace function public.cp_list_parcels() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a cp_private.actors:=cp_private.actor();
begin
  if a.user_id is null then raise exception 'Compte opérateur requis' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(cp_private.parcel_view(p.parcel,a.role) order by p.created_at desc,p.id)
    from (select p as parcel,p.created_at,p.id from cp_private.parcels p where cp_private.visible(a,p) and (a.role<>'agency' or not p.archived) order by p.created_at desc,p.id limit 200) p),'[]'::jsonb);
end $$;

commit;
