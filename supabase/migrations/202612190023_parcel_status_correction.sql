begin;
-- Only pre-custody stages 2 and 3 may be reversed. Preserve the canonical
-- event rows and external tracking; any repeat of those stages is appended.
alter table cp_private.parcels add column status_revision integer not null default 0 check(status_revision>=0);

create table cp_private.parcel_event_replays(
 parcel_id uuid not null references cp_private.parcels(id),
 stage integer not null check(stage in (2,3)),
 generation integer not null check(generation>0),
 at timestamptz not null,
 user_id uuid not null references cp_private.actors(user_id),
 operator_id text not null,
 role text not null,
 site_id uuid not null references cp_private.sites(id),
 location text not null,
 extra jsonb not null,
 primary key(parcel_id,stage,generation)
);
create table cp_private.parcel_status_corrections(
 parcel_id uuid not null references cp_private.parcels(id),
 revision integer not null check(revision>0),
 stage integer not null check(stage in (2,3)),
 event_generation integer not null check(event_generation>=0 and event_generation<revision),
 actor_id uuid not null references cp_private.actors(user_id),
 operator_id text not null,
 at timestamptz not null,
 reason text not null check(char_length(reason) between 3 and 120 and reason !~ '[[:cntrl:]]'),
 primary key(parcel_id,revision),
 unique(parcel_id,stage,event_generation)
);
alter table cp_private.parcel_event_replays enable row level security;
alter table cp_private.parcel_status_corrections enable row level security;
revoke all on cp_private.parcel_event_replays,cp_private.parcel_status_corrections from public,anon,authenticated;

create function cp_private.current_parcel_events(p_parcel_id uuid)
returns table(stage integer,at timestamptz,user_id uuid,operator_id text,role text,site_id uuid,location text,extra jsonb,generation integer)
language sql stable set search_path='' as $$
 select e.stage,e.at,e.user_id,e.operator_id,e.role,e.site_id,e.location,e.extra,e.generation
 from (
  select x.stage,x.at,x.user_id,x.operator_id,x.role,x.site_id,x.location,x.extra,0 as generation
  from cp_private.events x where x.parcel_id=p_parcel_id
  union all
  select x.stage,x.at,x.user_id,x.operator_id,x.role,x.site_id,x.location,x.extra,x.generation
  from cp_private.parcel_event_replays x where x.parcel_id=p_parcel_id
 ) e where not exists(
  select 1 from cp_private.parcel_status_corrections c
  where c.parcel_id=p_parcel_id and c.stage=e.stage and c.event_generation=e.generation
 )
$$;

create function cp_private.parcel_status_options(p cp_private.parcels,a cp_private.actors,admin boolean,t timestamptz)
returns jsonb language sql stable set search_path='' as $$
 with latest as (
  select e.user_id,e.at from cp_private.current_parcel_events(p.id) e where e.stage=p.stage
 ), decision as (
  select case
   when p.stage>=4 then 'stage_locked'
   when p.stage not in (2,3) then 'no_reversible_stage'
   when p.operational_hold then 'hold_active'
   when not exists(select 1 from latest) then 'event_missing'
   when not admin and not exists(select 1 from latest l where l.user_id=a.user_id and t>=l.at and t<l.at+interval '5 minutes') then 'not_own_recent'
   else null end as blocked
 ), history as (
  select c.revision,c.stage,c.operator_id,c.at,c.reason,
   coalesce(f.at,r.at) original_at,coalesce(f.operator_id,r.operator_id) original_operator,
   coalesce(f.location,r.location) original_location
  from cp_private.parcel_status_corrections c
  left join cp_private.events f on f.parcel_id=c.parcel_id and f.stage=c.stage and c.event_generation=0
  left join cp_private.parcel_event_replays r on r.parcel_id=c.parcel_id and r.stage=c.stage and r.generation=c.event_generation
  where c.parcel_id=p.id and (admin or c.actor_id=a.user_id)
  order by c.revision desc limit 20
 )
 select jsonb_build_object('status',cp_private.status(p.stage),'revision',p.status_revision,
  'eligible',d.blocked is null,'blocked',d.blocked,
  'target',case when d.blocked is null then cp_private.status(p.stage-1) end,
  'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.revision desc) from history h),'[]'::jsonb))
 from decision d
$$;

create function public.cp_parcel_status_correction(p_parcel_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels;
 admin boolean:=coalesce(cp_private.admin_role() in ('dev_admin','tata_admin') and auth.jwt()->>'aal'='aal2',false);
begin
 if a.user_id is null or a.role<>'agency' then raise exception 'Bureau requis' using errcode='42501'; end if;
 select * into p from cp_private.parcels x where x.id=p_parcel_id and x.origin_site_id=a.site_id;
 if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
 return cp_private.parcel_status_options(p,a,admin,clock_timestamp());
end $$;

create function public.cp_correct_parcel_status(
 p_parcel_id uuid,p_expected_status text,p_expected_revision integer,p_reason text,p_confirmed_in_office boolean
) returns jsonb language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; decision jsonb; e_generation integer;
 admin boolean; t timestamptz; reason text:=btrim(p_reason);
begin
 if a.user_id is null or a.role<>'agency' then raise exception 'Bureau requis' using errcode='42501'; end if;
 select * into p from cp_private.parcels x where x.id=p_parcel_id and x.origin_site_id=a.site_id for update;
 if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
 a:=cp_private.actor();
 if a.user_id is null or a.role<>'agency' or a.site_id is distinct from p.origin_site_id
 then raise exception 'Bureau requis' using errcode='42501'; end if;
 admin:=coalesce(cp_private.admin_role() in ('dev_admin','tata_admin') and auth.jwt()->>'aal'='aal2',false);
 if p.status_revision is distinct from p_expected_revision or cp_private.status(p.stage) is distinct from p_expected_status
 then raise exception 'parcel_status_stale' using errcode='40001'; end if;
 if p_confirmed_in_office is distinct from true or reason is null or char_length(reason) not between 3 and 120 or reason ~ '[[:cntrl:]]'
 then raise exception 'Motif et présence du colis requis' using errcode='22023'; end if;
 if exists(select from cp_private.events x where x.parcel_id=p.id and x.stage>=4)
 then raise exception 'Remise déjà enregistrée' using errcode='55000'; end if;
 t:=clock_timestamp();
 decision:=cp_private.parcel_status_options(p,a,admin,t);
 if (decision->>'eligible')::boolean is distinct from true
 then raise exception 'Correction non autorisée' using errcode='42501'; end if;
 select e.generation,greatest(t,e.at) into strict e_generation,t from cp_private.current_parcel_events(p.id) e where e.stage=p.stage;
 insert into cp_private.parcel_status_corrections(parcel_id,revision,stage,event_generation,actor_id,operator_id,at,reason)
 values(p.id,p.status_revision+1,p.stage,e_generation,a.user_id,a.operator_id,t,reason);
 update cp_private.pickup_clearances c set revoked_at=t
 where c.parcel_id=p.id and c.used_at is null and c.revoked_at is null;
 update cp_private.parcels x set stage=p.stage-1,status_revision=p.status_revision+1 where x.id=p.id returning * into p;
 return cp_private.parcel_view(p,a.role);
end $$;

revoke all on function cp_private.current_parcel_events(uuid),
 cp_private.parcel_status_options(cp_private.parcels,cp_private.actors,boolean,timestamptz),
 public.cp_parcel_status_correction(uuid),public.cp_correct_parcel_status(uuid,text,integer,text,boolean)
 from public,anon,authenticated;
grant execute on function public.cp_parcel_status_correction(uuid),public.cp_correct_parcel_status(uuid,text,integer,text,boolean) to authenticated;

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
      case when p.status_revision>0 then jsonb_build_object('status_revision',p.status_revision) else '{}'::jsonb end
$$;

create function cp_private.advance_parcel_status(p_id uuid,p_expected_status text,p_expected_revision integer,
  p_location text,p_receipt_given boolean,p_scanned_id uuid,p_proof jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; n integer;
  loc text:=''; x jsonb:='{}'::jsonb; k text; t timestamptz;
begin
  if a.user_id is null then raise exception 'Compte opérateur requis' using errcode='42501'; end if;
  select * into p from cp_private.parcels where id=p_id for update;
  if not found or not cp_private.visible(a,p) then raise exception 'Colis inaccessible' using errcode='42501'; end if;
  if p.status_revision is distinct from coalesce(p_expected_revision,0) then
    raise exception 'parcel_status_stale' using errcode='40001';
  end if;
  n:=p.stage+1;
  if not (
     (n between 1 and 3 and a.role='agency' and p.origin_site_id=a.site_id) or
     (n between 4 and 5 and a.role='carrier' and p.carrier_user_id=a.user_id and p.origin_site_id=a.site_id) or
     (n between 6 and 7 and a.role='depot' and p.depot_site_id=a.site_id)
  ) then raise exception 'Étape non autorisée' using errcode='42501'; end if;
  if cp_private.status(p.stage) is distinct from p_expected_status then
    raise exception 'Colis modifié depuis votre lecture. Rechargez la liste.' using errcode='40001';
  end if;
  if n in (3,6) then
    if p_location is null or char_length(btrim(p_location)) not between 1 and 80 or p_location ~ '[[:cntrl:]]' then
      raise exception 'Lieu invalide' using errcode='22023';
    end if;
    loc:=btrim(p_location);
  end if;
  if n=1 then
    if p_receipt_given is distinct from true then raise exception 'Confirmez la remise du bon' using errcode='22023'; end if;
    x:=jsonb_build_object('receiptGiven',true,'termsVersion','TG-DEPOT-01-PROJET');
  elsif n in (3,4,6) then
    if p_scanned_id is distinct from p.id then raise exception 'QR du colis requis' using errcode='22023'; end if;
    x:=jsonb_build_object('scannedId',p_scanned_id);
  elsif n=7 then
    if jsonb_typeof(p_proof) is distinct from 'object' or pg_column_size(p_proof)>1024 then
      raise exception 'Preuve de remise invalide' using errcode='22023';
    end if;
    if p_proof->>'shipmentId' is distinct from p.id::text or p_proof->'identityChecked' is distinct from 'true'::jsonb
       or (select count(*) from jsonb_object_keys(p_proof))<>5 then
      raise exception 'Preuve de remise invalide' using errcode='22023';
    end if;
    foreach k in array array['photoSha256','signatureSha256','archiveSha256'] loop
       if jsonb_typeof(p_proof->k) is distinct from 'string' or (p_proof->>k) !~ '^[a-f0-9]{64}$' then
         raise exception 'Preuve de remise invalide' using errcode='22023';
       end if;
    end loop;
    if (select count(distinct value) from jsonb_each_text(p_proof) where key in ('photoSha256','signatureSha256','archiveSha256'))<>3 then
      raise exception 'Preuve de remise invalide' using errcode='22023';
    end if;
    x:=jsonb_build_object('proof',p_proof);
  end if;
  select greatest(clock_timestamp(),p.created_at,max(e.at),
   (select max(c.at) from cp_private.parcel_status_corrections c where c.parcel_id=p.id)) into t
  from cp_private.current_parcel_events(p.id) e;
  if n in (2,3) and exists(select from cp_private.events e where e.parcel_id=p.id and e.stage=n) then
    insert into cp_private.parcel_event_replays(parcel_id,stage,generation,at,user_id,operator_id,role,site_id,location,extra)
      values(p.id,n,p.status_revision,t,a.user_id,a.operator_id,a.role,a.site_id,loc,x);
  else
    insert into cp_private.events(parcel_id,stage,at,user_id,operator_id,role,site_id,location,extra)
      values(p.id,n,t,a.user_id,a.operator_id,a.role,a.site_id,loc,x);
  end if;
  update cp_private.parcels set stage=n where id=p.id returning * into p;
  return cp_private.parcel_view(p,a.role);
end $$;

-- Old clients may advance unaffected parcels, but never replay a request
-- created before a correction, even if a later scan restores the old stage.
create or replace function public.cp_advance_parcel(p_id uuid,p_expected_status text,
 p_location text default null,p_receipt_given boolean default false,p_scanned_id uuid default null,p_proof jsonb default null)
returns jsonb language sql security definer set search_path='' as $$
 select cp_private.advance_parcel_status(p_id,p_expected_status,null,p_location,p_receipt_given,p_scanned_id,p_proof)
$$;
create function public.cp_advance_parcel(p_id uuid,p_expected_status text,p_expected_revision integer,
 p_location text default null,p_receipt_given boolean default false,p_scanned_id uuid default null,p_proof jsonb default null)
returns jsonb language sql security definer set search_path='' as $$
 select cp_private.advance_parcel_status(p_id,p_expected_status,p_expected_revision,p_location,p_receipt_given,p_scanned_id,p_proof)
$$;
revoke all on function cp_private.advance_parcel_status(uuid,text,integer,text,boolean,uuid,jsonb),
 public.cp_advance_parcel(uuid,text,integer,text,boolean,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.cp_advance_parcel(uuid,text,integer,text,boolean,uuid,jsonb) to authenticated;

commit;
