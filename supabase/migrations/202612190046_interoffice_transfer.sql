begin;
alter table cp_private.parcels
 add column office_transfer_open boolean not null default false,
 add column office_transfer_revision integer not null default 0 check(office_transfer_revision>=0),
 add column receipt_origin_site_id uuid references cp_private.sites(id);

create table cp_private.office_transfer(
 id uuid primary key default pg_catalog.gen_random_uuid(),
 parcel_id uuid not null references cp_private.parcels(id),
 source_site_id uuid not null references cp_private.sites(id),
 target_site_id uuid not null references cp_private.sites(id),
 source_name text not null,
 target_name text not null,
 reason text not null check(length(reason) between 3 and 120 and reason !~ '[[:cntrl:]]'),
 state text not null default 'requested' check(state in ('requested','awaiting_pickup','dispatched','received','cancelled')),
 revision integer not null default 1,
 requested_by uuid not null references cp_private.actors(user_id),
 requested_at timestamptz not null default clock_timestamp(),
 international boolean not null default false,
 carrier_user_id uuid references cp_private.actors(user_id),
 carrier_profile_id uuid,
 carrier_vehicle_id uuid,
 vehicle_snapshot text,
 journey_ref text,
 collected_at timestamptz,
 check ((international and carrier_user_id is not null and carrier_profile_id is not null
   and carrier_vehicle_id is not null and vehicle_snapshot is not null and journey_ref is not null)
   or (not international and carrier_user_id is null and carrier_profile_id is null
   and carrier_vehicle_id is null and vehicle_snapshot is null and journey_ref is null and collected_at is null)),
 dispatched_by uuid references cp_private.actors(user_id),
 dispatched_at timestamptz,
 received_by uuid references cp_private.actors(user_id),
 received_at timestamptz,
 check(source_site_id<>target_site_id)
);
create unique index cp_one_open_office_transfer on cp_private.office_transfer(parcel_id) where state in ('requested','awaiting_pickup','dispatched');
create index cp_transfer_source on cp_private.office_transfer(source_site_id,requested_at desc);
create index cp_transfer_target on cp_private.office_transfer(target_site_id,requested_at desc);

create table cp_private.office_transfer_events(
 transfer_id uuid not null references cp_private.office_transfer(id),
 revision int not null check(revision between 1 and 4),
 action text not null check(action in ('request','dispatch','collect','receive','cancel')),
 operator_id text not null,
 actor_id uuid not null references cp_private.actors(user_id),
 site_id uuid not null references cp_private.sites(id),
 at timestamptz not null default clock_timestamp(),
 details jsonb not null,
 primary key(transfer_id,revision)
);
create table cp_private.office_transfer_scan_tickets(
 id uuid primary key default pg_catalog.gen_random_uuid(),
 transfer_id uuid not null references cp_private.office_transfer(id),
 revision int not null,
 action text not null check(action in ('dispatch','collect','receive')),
 actor_id uuid not null references cp_private.actors(user_id),
 expires_at timestamptz not null,
 unique(transfer_id,revision,action,actor_id)
);
alter table cp_private.office_transfer enable row level security;
alter table cp_private.office_transfer_events enable row level security;
alter table cp_private.office_transfer_scan_tickets enable row level security;
revoke all on cp_private.office_transfer,cp_private.office_transfer_events,cp_private.office_transfer_scan_tickets from public,anon,authenticated;

create function cp_private.office_transfer_item(t cp_private.office_transfer,_site uuid) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',t.id,'parcel_id',t.parcel_id,'tracking_number',p.tracking_number,
  'source_site_id',t.source_site_id,'target_site_id',t.target_site_id,'source_name',t.source_name,'target_name',t.target_name,
  'side',case when t.carrier_user_id=auth.uid() then 'carrier' when t.source_site_id=_site then 'source' else 'target' end,'reason',case when t.carrier_user_id is distinct from auth.uid() then t.reason end,
  'international',t.international,'journey_ref',t.journey_ref,'vehicle_identifier',t.vehicle_snapshot,'state',t.state,'revision',t.revision,'requested_at',t.requested_at,'dispatched_at',t.dispatched_at,'received_at',t.received_at)
 from cp_private.parcels p where p.id=t.parcel_id
$$;

-- Transfer transport is separate from the parcel's next customer leg.
create function cp_private.office_transfer_carrier_ready(p cp_private.parcels) returns boolean
language sql stable set search_path='' as $$
 select exists(select from cp_private.transport_profiles f
 join cp_private.transport_vehicles v on v.site_id=f.site_id and v.profile_id=f.id
 join cp_private.actors a on a.user_id=f.carrier_user_id and a.site_id=f.site_id
 where f.id=p.transport_profile_id and f.site_id=p.origin_site_id and f.active
  and v.id=p.transport_vehicle_id and a.user_id=p.carrier_user_id and a.active and a.role='carrier')
$$;

create function cp_private.office_transfer_targets(p cp_private.parcels) returns jsonb
language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'international',route.over_border,
  'available',not route.over_border or cp_private.office_transfer_carrier_ready(p)) order by route.over_border,s.name,s.id),'[]'::jsonb)
 from cp_private.sites s
 join cp_private.office_profiles o on o.site_id=s.id
 join cp_private.office_profiles src on src.site_id=p.origin_site_id
 cross join lateral (select cp_private.declaration_country_zone(o.country) <> cp_private.declaration_country_zone(src.country) as over_border) route
 where s.id<>p.origin_site_id and s.id<>p.depot_site_id and s.active and s.kind in ('agency','both')
   and route.over_border is not null
   and exists(select from cp_private.actors a where a.site_id=s.id and a.role='agency' and a.active)
   and exists(select from cp_private.transport_profiles f where f.site_id=s.id and f.active)
   and (not exists(select from cp_private.office_reserves r where r.site_id=s.id)
     or exists(select from cp_private.office_reserves r where r.site_id=s.id and r.active))
$$;

create function public.cp_office_transfer_options(p_parcel_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; t cp_private.office_transfer;
 available jsonb; blocked text;
begin
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501';end if;
 select * into p from cp_private.parcels x where x.id=p_parcel_id and x.origin_site_id=a.site_id;
 if not found then raise exception 'Colis inaccessible' using errcode='42501';end if;
 select * into t from cp_private.office_transfer x where x.parcel_id=p.id and x.state in ('requested','awaiting_pickup','dispatched');
 available:=cp_private.office_transfer_targets(p);
 blocked:=case when p.office_transfer_open then 'already_open'
  when p.stage<>3 or p.archived then 'stage_locked'
  when p.deposit_receipt_id is not null then 'grouped'
  when p.operational_hold then 'hold_active'
  when cp_private.parcel_storage_options(p)->>'location' is null then 'no_storage'
  when coalesce(cp_private.admin_role() in ('dev_admin','tata_admin') and auth.jwt()->>'aal'='aal2',false) is not true then 'admin_required'
  when not exists(select from cp_private.office_profiles o where o.site_id=a.site_id and cp_private.declaration_country_zone(o.country) is not null) then 'source_country'
  when jsonb_array_length(available)=0 then 'no_target'
  when not exists(select from jsonb_array_elements(available) x where x->>'available'='true') then 'transfer_transport_required'
  else null end;
 return jsonb_build_object('eligible',blocked is null,'blocked',blocked,'targets',available,'status_revision',p.status_revision,
  'transfer_revision',p.office_transfer_revision,'transfer',case when t.id is not null then cp_private.office_transfer_item(t,a.site_id) end);
end $$;

create function public.cp_office_transfer_queue(p_include_closed boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor();
begin
 if a.role is distinct from 'agency' and a.role is distinct from 'carrier' then raise exception 'Compte équipe requis' using errcode='42501';end if;
 return (
  with q as (
   select x as tr,x.requested_at,x.id,row_number() over(order by x.requested_at desc,x.id desc) as n
   from cp_private.office_transfer x where
    ((a.role='agency' and a.site_id in (x.source_site_id,x.target_site_id)) or
     (a.role='carrier' and x.carrier_user_id=a.user_id and x.source_site_id=a.site_id
      and x.state in ('awaiting_pickup','dispatched','received')))
    and (x.state in ('received','cancelled'))=coalesce(p_include_closed,false)
   order by x.requested_at desc,x.id desc limit 101
  )
  select jsonb_build_object('transfers',coalesce(jsonb_agg(cp_private.office_transfer_item(q.tr,a.site_id)
    order by q.requested_at desc,q.id desc) filter(where q.n<=100),'[]'::jsonb),'truncated',count(*)>100)
  from q
 );
end $$;

create function public.cp_request_office_transfer(
 p_parcel_id uuid,p_target_site uuid,p_expected_status_revision integer,p_reason text,p_expected_transfer_revision integer default 0,p_journey_ref text default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; t cp_private.office_transfer;
 src cp_private.sites; dst cp_private.sites; why text:=btrim(p_reason); selected integer; target jsonb;
 journey text:=btrim(p_journey_ref); crossing boolean; identifier text;
begin
 perform cp_private.require_tata_admin();
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501';end if;
 if why is null or length(why) not between 3 and 120 or why ~ '[[:cntrl:]]' or p_target_site is null or p_target_site=a.site_id
 then raise exception 'Bureau et motif requis' using errcode='22023';end if;
 select * into p from cp_private.parcels x where x.id=p_parcel_id and x.origin_site_id=a.site_id for update;
 if not found then raise exception 'Colis inaccessible' using errcode='42501';end if;
 perform cp_private.require_tata_admin();
 a:=cp_private.actor();
 if a.role is distinct from 'agency' or a.site_id is distinct from p.origin_site_id then raise exception 'Compte agence requis' using errcode='42501';end if;
 if p.status_revision is distinct from p_expected_status_revision or p.office_transfer_revision is distinct from p_expected_transfer_revision
 then raise exception 'CP_TRANSFER_STALE' using errcode='40001';end if;
 if p.stage<>3 or p.archived or p.operational_hold or p.office_transfer_open or p.deposit_receipt_id is not null
  or cp_private.parcel_storage_options(p)->>'location' is null
 then raise exception 'CP_TRANSFER_BLOCKED' using errcode='55000';end if;
 perform 1 from cp_private.sites s where s.id in (p.origin_site_id,p_target_site) and s.active and s.kind in ('agency','both') order by s.id for share;
 get diagnostics selected=row_count;
 if selected<>2 then raise exception 'Bureau non compatible ou inactif' using errcode='22023';end if;
 perform 1 from cp_private.office_profiles o where o.site_id in (p.origin_site_id,p_target_site) order by o.site_id for share;
 select q into target from jsonb_array_elements(cp_private.office_transfer_targets(p)) q where q->>'id'=p_target_site::text;
 if target is null then raise exception 'Bureau non compatible ou inactif' using errcode='22023';end if;
 crossing:=target->>'international'='true';
 if crossing then
  if target->>'available' is distinct from 'true' then raise exception 'CP_TRANSFER_CARRIER_UNREADY' using errcode='55000';end if;
  if journey is null or length(journey) not between 3 and 80 or journey !~ '^[A-Za-z0-9][A-Za-z0-9 ./_-]*$'
   then raise exception 'CP_TRANSFER_JOURNEY_REQUIRED' using errcode='22023';end if;
  select z.identifier into strict identifier from cp_private.transport_vehicles z where z.id=p.transport_vehicle_id for share;
 elsif journey is not null then
  raise exception 'Référence réservée au transfert international' using errcode='22023';
 end if;
 select * into src from cp_private.sites s where s.id=p.origin_site_id;
 select * into dst from cp_private.sites s where s.id=p_target_site;
 insert into cp_private.office_transfer(parcel_id,source_site_id,target_site_id,source_name,target_name,reason,requested_by,
   international,carrier_user_id,carrier_profile_id,carrier_vehicle_id,vehicle_snapshot,journey_ref)
 values(p.id,src.id,dst.id,src.name,dst.name,why,a.user_id,crossing,
   case when crossing then p.carrier_user_id end,case when crossing then p.transport_profile_id end,
   case when crossing then p.transport_vehicle_id end,identifier,journey) returning * into t;
 update cp_private.parcels x set office_transfer_open=true,office_transfer_revision=p.office_transfer_revision+1 where x.id=p.id;
 update cp_private.pickup_clearances c set revoked_at=clock_timestamp()
 where c.parcel_id=p.id and c.used_at is null and c.revoked_at is null;
 insert into cp_private.office_transfer_events(transfer_id,revision,action,operator_id,actor_id,site_id,details)
 values(t.id,t.revision,'request',a.operator_id,a.user_id,a.site_id,jsonb_build_object('reason',why,'international',crossing,'journey_ref',journey));
 return cp_private.office_transfer_item(t,a.site_id);
end $$;

create function public.cp_office_transfer_receiving_options(p_transfer_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); t cp_private.office_transfer; reserves jsonb;
begin
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501';end if;
 select * into t from cp_private.office_transfer x where x.id=p_transfer_id and x.target_site_id=a.site_id and x.state='dispatched'
  and a.user_id is distinct from x.carrier_user_id and a.user_id is distinct from x.dispatched_by;
 if not found then raise exception 'Transfert inaccessible' using errcode='42501';end if;
 reserves:=cp_private.office_reserve_config(a.site_id);
 return jsonb_build_object('profiles',coalesce(cp_private.transport_directory(a.site_id,false)->'profiles','[]'::jsonb))||reserves;
end $$;

create function public.cp_scan_office_transfer(p_transfer_id uuid,p_action text,p_scanned_parcel uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; t cp_private.office_transfer; ticket cp_private.office_transfer_scan_tickets;
begin
 if a.role is distinct from 'agency' and a.role is distinct from 'carrier' then raise exception 'Compte équipe requis' using errcode='42501';end if;
 select * into t from cp_private.office_transfer x where x.id=p_transfer_id and
  ((a.role='agency' and a.site_id in (x.source_site_id,x.target_site_id)) or
   (a.role='carrier' and x.international and a.user_id=x.carrier_user_id and a.site_id=x.source_site_id
    and x.state in ('awaiting_pickup','dispatched')));
 if not found then raise exception 'Transfert inaccessible' using errcode='42501';end if;
 select * into p from cp_private.parcels x where x.id=t.parcel_id for update;
 select * into t from cp_private.office_transfer x where x.id=p_transfer_id for update;
 a:=cp_private.actor();
 if not p.office_transfer_open or p.origin_site_id<>t.source_site_id or p.stage<>3 or p.archived or p.operational_hold then
  raise exception 'CP_TRANSFER_BLOCKED' using errcode='55000';end if;
 if (case p_action
  when 'dispatch' then (a.role='agency' and t.state='requested' and a.site_id=t.source_site_id)
  when 'collect' then (a.role='carrier' and t.international and t.state='awaiting_pickup' and a.site_id=t.source_site_id and a.user_id=t.carrier_user_id)
  when 'receive' then (a.role='agency' and t.state='dispatched' and a.site_id=t.target_site_id and a.user_id is distinct from t.dispatched_by and a.user_id is distinct from t.carrier_user_id)
  else false end) is not true then raise exception 'Scan non autorisé dans ce bureau' using errcode='42501';end if;
 if p_scanned_parcel is distinct from t.parcel_id then raise exception 'QR du colis requis' using errcode='22023';end if;
 insert into cp_private.office_transfer_scan_tickets(transfer_id,revision,action,actor_id,expires_at)
 values(t.id,t.revision,p_action,a.user_id,clock_timestamp()+interval '90 seconds')
 on conflict(transfer_id,revision,action,actor_id) do update set id=excluded.id,expires_at=excluded.expires_at
 returning * into ticket;
 return jsonb_build_object('scan_ticket',ticket.id,'expires_at',ticket.expires_at,'revision',ticket.revision);
end $$;

create function public.cp_act_office_transfer(
 p_transfer_id uuid,p_expected_revision integer,p_action text,p_scan_ticket uuid default null,
 p_storage_location text default null,p_profile_id uuid default null,p_vehicle_id uuid default null,p_reason text default null,
 p_reserve_id uuid default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; t cp_private.office_transfer;
 f cp_private.transport_profiles; v cp_private.transport_vehicles; loc text; old_loc text;
 why text:=btrim(p_reason); detail jsonb:='{}';
begin
 if a.role is distinct from 'agency' and a.role is distinct from 'carrier' then raise exception 'Compte équipe requis' using errcode='42501';end if;
 select * into t from cp_private.office_transfer x where x.id=p_transfer_id and
  ((a.role='agency' and a.site_id in (x.source_site_id,x.target_site_id)) or
   (a.role='carrier' and x.international and a.user_id=x.carrier_user_id and a.site_id=x.source_site_id
    and x.state in ('awaiting_pickup','dispatched')));
 if not found then raise exception 'Transfert inaccessible' using errcode='42501';end if;
 select * into p from cp_private.parcels x where x.id=t.parcel_id for update;
 select * into t from cp_private.office_transfer x where x.id=p_transfer_id for update;
 a:=cp_private.actor();
 if a.role not in ('agency','carrier') or a.role is null or a.site_id not in (t.source_site_id,t.target_site_id) then
  raise exception 'Compte agence requis' using errcode='42501';end if;
 perform 1 from cp_private.actors z where z.user_id=a.user_id and z.role=a.role and z.site_id=a.site_id and z.active for share;
 if not found then raise exception 'Compte agence requis' using errcode='42501';end if;
 if t.revision is distinct from p_expected_revision then raise exception 'CP_TRANSFER_STALE' using errcode='40001';end if;
 if not p.office_transfer_open or p.origin_site_id<>t.source_site_id or p.stage<>3 or p.archived or p.operational_hold then
  raise exception 'CP_TRANSFER_BLOCKED' using errcode='55000';end if;
 if p_action='cancel' then
  perform cp_private.require_tata_admin();
  if a.role<>'agency' or t.state not in ('requested','awaiting_pickup') or a.site_id<>t.source_site_id then raise exception 'Annulation non autorisée' using errcode='42501';end if;
  if why is null or length(why) not between 3 and 120 or why ~ '[[:cntrl:]]' then raise exception 'Motif d’annulation requis' using errcode='22023';end if;
  detail:=jsonb_build_object('reason',why);
  update cp_private.office_transfer x set state='cancelled',revision=t.revision+1 where x.id=t.id returning * into t;
  update cp_private.parcels x set office_transfer_open=false where x.id=p.id;
 else
  if (case p_action
   when 'dispatch' then (a.role='agency' and t.state='requested' and a.site_id=t.source_site_id)
   when 'collect' then (a.role='carrier' and t.international and t.state='awaiting_pickup' and a.site_id=t.source_site_id and a.user_id=t.carrier_user_id)
  when 'receive' then (a.role='agency' and t.state='dispatched' and a.site_id=t.target_site_id and a.user_id is distinct from t.dispatched_by and a.user_id is distinct from t.carrier_user_id)
   else false end) is not true then raise exception 'Action non autorisée dans ce bureau' using errcode='42501';end if;
  -- The signed-in actor, step, revision and expiry all match. Consumption and
  -- custody write commit together; a failed write cannot burn the ticket.
  delete from cp_private.office_transfer_scan_tickets k where k.id=p_scan_ticket and k.transfer_id=t.id and k.actor_id=a.user_id
   and k.action=p_action and k.revision=t.revision and k.expires_at>clock_timestamp();
  if not found then raise exception 'CP_TRANSFER_SCAN_REQUIRED' using errcode='55000';end if;
  if t.international and p_action in ('dispatch','collect') then
   perform 1 from cp_private.transport_profiles z
    where z.id=t.carrier_profile_id and z.site_id=t.source_site_id and z.active and z.carrier_user_id=t.carrier_user_id for share;
   if not found then raise exception 'CP_TRANSFER_CARRIER_UNREADY' using errcode='55000';end if;
   perform 1 from cp_private.transport_vehicles z
    where z.id=t.carrier_vehicle_id and z.profile_id=t.carrier_profile_id and z.identifier=t.vehicle_snapshot for share;
   if not found then raise exception 'CP_TRANSFER_CARRIER_UNREADY' using errcode='55000';end if;
   perform 1 from cp_private.actors z
    where z.user_id=t.carrier_user_id and z.site_id=t.source_site_id and z.active and z.role='carrier' for share;
   if not found then raise exception 'CP_TRANSFER_CARRIER_UNREADY' using errcode='55000';end if;
  end if;
  if p_action in ('dispatch','collect') then
   perform cp_private.lock_office_reserves(t.target_site_id);
   perform 1 from cp_private.sites z where z.id=t.target_site_id and z.active and z.kind in ('agency','both') for share;
   if not found then raise exception 'CP_TRANSFER_TARGET_UNREADY' using errcode='55000';end if;
   -- Keep at least one currently active employee through this transaction.
   -- Emergency account suspension during transit is never blocked.
   perform 1 from cp_private.actors z where z.site_id=t.target_site_id and z.role='agency' and z.active
    order by z.user_id limit 1 for share;
   if not found or not exists(select from cp_private.transport_profiles z where z.site_id=t.target_site_id and z.active)
    or (exists(select from cp_private.office_reserves r where r.site_id=t.target_site_id)
      and not exists(select from cp_private.office_reserves r where r.site_id=t.target_site_id and r.active))
   then raise exception 'CP_TRANSFER_TARGET_UNREADY' using errcode='55000';end if;
   if p_action='collect' then
    update cp_private.office_transfer x set state='dispatched',revision=t.revision+1,dispatched_at=clock_timestamp(),
     collected_at=clock_timestamp() where x.id=t.id returning * into t;
    detail:=jsonb_build_object('vehicle_identifier',t.vehicle_snapshot,'journey_ref',t.journey_ref);
   else
    update cp_private.office_transfer x set state=case when t.international then 'awaiting_pickup' else 'dispatched' end,
     revision=t.revision+1,dispatched_by=a.user_id,
     dispatched_at=case when not t.international then clock_timestamp() end where x.id=t.id returning * into t;
   end if;
  else
   loc:=cp_private.resolve_office_reserve(a.site_id,p_reserve_id,p_storage_location);
   select * into f from cp_private.transport_profiles z where z.id=p_profile_id and z.site_id=a.site_id and z.active for share;
   if not found then raise exception 'Fiche transporteur active du nouveau bureau requise' using errcode='22023';end if;
   if p_vehicle_id is not null then
    select * into v from cp_private.transport_vehicles y where y.id=p_vehicle_id and y.profile_id=f.id and y.site_id=a.site_id for share;
    if not found then raise exception 'Véhicule du nouveau bureau requis' using errcode='22023';end if;
   end if;
   old_loc:=cp_private.parcel_storage_options(p)->>'location';
   if old_loc is null then raise exception 'Stockage source introuvable' using errcode='55000';end if;
   update cp_private.office_transfer x set state='received',revision=t.revision+1,received_by=a.user_id,
    received_at=clock_timestamp() where x.id=t.id returning * into t;
   update cp_private.parcels x set office_transfer_open=false,
     receipt_origin_site_id=coalesce(p.receipt_origin_site_id,p.origin_site_id),origin_site_id=a.site_id,
     transport_profile_id=f.id,transport_vehicle_id=v.id,carrier_user_id=null,
     transport_snapshot=jsonb_build_object('profile_id',f.id,'first_name',f.first_name,'last_name',f.last_name,'company',f.company,
       'vehicle_id',v.id,'vehicle_identifier',v.identifier,'vehicle_label',v.label),
     status_revision=p.status_revision+1,storage_revision=p.storage_revision+1
   where x.id=p.id returning * into p;
   insert into cp_private.parcel_storage_moves(parcel_id,status_revision,revision,previous_location,location,reason,actor_id,operator_id)
   values(p.id,p.status_revision,p.storage_revision,old_loc,loc,'Réception du transfert inter-bureaux',a.user_id,a.operator_id);
   detail:=jsonb_build_object('location',loc,'previous_location',old_loc,'target_profile_id',f.id,'target_vehicle_id',v.id);
  end if;
 end if;
 insert into cp_private.office_transfer_events(transfer_id,revision,action,operator_id,actor_id,site_id,details)
 values(t.id,t.revision,p_action,a.operator_id,a.user_id,a.site_id,detail);
 return cp_private.office_transfer_item(t,a.site_id);
end $$;

-- Existing actions remain unchanged on unrelated parcels. Source custodial
-- state cannot be edited during transfer or rewound after physical receipt.
create function cp_private.guard_transfer_parcel() returns trigger
language plpgsql set search_path='' as $$
begin
 if old.office_transfer_open and new.office_transfer_open and new is distinct from old then
  raise exception 'CP_TRANSFER_BLOCKED' using errcode='55000';end if;
 if old.receipt_origin_site_id is not null and new.stage<old.stage then
  raise exception 'CP_TRANSFER_BLOCKED' using errcode='55000';end if;
 return new;
end $$;
create trigger cp_office_transfer_parcel_guard before update on cp_private.parcels
 for each row execute function cp_private.guard_transfer_parcel();

create function cp_private.guard_transfer_pickup_grant() returns trigger
language plpgsql set search_path='' as $$
begin
 if exists(select from cp_private.parcels p where p.id=new.parcel_id and p.office_transfer_open) then
  raise exception 'CP_TRANSFER_BLOCKED' using errcode='55000';end if;
 return new;
end $$;
create trigger cp_office_transfer_pickup_guard before insert on cp_private.pickup_clearances
 for each row execute function cp_private.guard_transfer_pickup_grant();

create function cp_private.guard_transfer_sites() returns trigger
language plpgsql set search_path='' as $$
begin
 if (old.active is distinct from new.active and not new.active or old.kind is distinct from new.kind and new.kind not in ('agency','both'))
  and exists(select from cp_private.office_transfer t where old.id in (t.source_site_id,t.target_site_id) and t.state in ('requested','awaiting_pickup','dispatched'))
 then raise exception 'CP_SITE_HAS_OPEN_PARCELS' using errcode='55000';end if;
 return new;
end $$;
create trigger cp_office_transfer_site_guard before update of active,kind on cp_private.sites
 for each row execute function cp_private.guard_transfer_sites();

create function cp_private.guard_transfer_country() returns trigger
language plpgsql set search_path='' as $$
begin
 if (tg_op='DELETE' or cp_private.declaration_country_zone(old.country) is distinct from cp_private.declaration_country_zone(new.country))
  and exists(select from cp_private.office_transfer t where old.site_id in (t.source_site_id,t.target_site_id) and t.state in ('requested','awaiting_pickup','dispatched'))
 then raise exception 'CP_SITE_HAS_OPEN_PARCELS' using errcode='55000';end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end $$;
create trigger cp_office_transfer_country_guard before update of country or delete on cp_private.office_profiles
 for each row execute function cp_private.guard_transfer_country();

-- Do not remove the last usable dispatch profile or named reserve
-- of a physical transfer. Emergency staff suspension remains possible.
create function cp_private.guard_transfer_fleet() returns trigger
language plpgsql set search_path='' as $$
begin
 if old.active and (tg_op='DELETE' or not new.active or new.site_id<>old.site_id) then
  perform 1 from cp_private.sites s where s.id=old.site_id for update;
  if exists(select from cp_private.office_transfer t where t.target_site_id=old.site_id and t.state in ('awaiting_pickup','dispatched'))
   and not exists(select from cp_private.transport_profiles f where f.site_id=old.site_id and f.active and f.id<>old.id)
  then raise exception 'CP_TRANSFER_TARGET_UNREADY' using errcode='55000';end if;
 end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end $$;
create trigger cp_office_transfer_fleet_guard before update of active,site_id or delete on cp_private.transport_profiles
 for each row execute function cp_private.guard_transfer_fleet();

create function cp_private.guard_transfer_reserve() returns trigger
language plpgsql set search_path='' as $$
begin
 if old.active and (tg_op='DELETE' or not new.active or new.site_id<>old.site_id) then
  perform cp_private.lock_office_reserves(old.site_id);
  if exists(select from cp_private.office_transfer t where t.target_site_id=old.site_id and t.state in ('awaiting_pickup','dispatched'))
   and not exists(select from cp_private.office_reserves r where r.site_id=old.site_id and r.active and r.id<>old.id)
  then raise exception 'CP_TRANSFER_TARGET_UNREADY' using errcode='55000';end if;
 end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end $$;
create trigger cp_office_transfer_reserve_guard before update of active,site_id or delete on cp_private.office_reserves
 for each row execute function cp_private.guard_transfer_reserve();

revoke all on function cp_private.office_transfer_item(cp_private.office_transfer,uuid),cp_private.office_transfer_targets(cp_private.parcels),cp_private.office_transfer_carrier_ready(cp_private.parcels),
 cp_private.guard_transfer_parcel(),cp_private.guard_transfer_pickup_grant(),cp_private.guard_transfer_sites(),cp_private.guard_transfer_country(),
 cp_private.guard_transfer_fleet(),cp_private.guard_transfer_reserve(),
 public.cp_office_transfer_options(uuid),public.cp_office_transfer_queue(boolean),public.cp_request_office_transfer(uuid,uuid,integer,text,integer,text),
 public.cp_office_transfer_receiving_options(uuid),public.cp_scan_office_transfer(uuid,text,uuid),
 public.cp_act_office_transfer(uuid,integer,text,uuid,text,uuid,uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.cp_office_transfer_options(uuid),public.cp_office_transfer_queue(boolean),
 public.cp_request_office_transfer(uuid,uuid,integer,text,integer,text),public.cp_office_transfer_receiving_options(uuid),
 public.cp_scan_office_transfer(uuid,text,uuid),public.cp_act_office_transfer(uuid,integer,text,uuid,text,uuid,uuid,text,uuid) to authenticated;

create or replace function cp_private.visible(p_actor cp_private.actors, p_parcel cp_private.parcels)
returns boolean language sql immutable set search_path = '' as $$
  select case p_actor.role
    when 'agency' then p_parcel.origin_site_id=p_actor.site_id
    when 'carrier' then p_parcel.carrier_user_id is not null and p_parcel.carrier_user_id=p_actor.user_id and p_parcel.origin_site_id=p_actor.site_id and p_parcel.stage>=3 and not p_parcel.office_transfer_open
    when 'depot' then p_parcel.depot_site_id=p_actor.site_id and p_parcel.stage>=5
    else false
  end
$$;


create or replace function cp_private.parcel_storage_options(p cp_private.parcels) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object(
   'eligible',p.stage=3 and not p.archived and not p.office_transfer_open and (e.location is not null or r.location is not null),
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


create or replace function cp_private.parcel_status_options(p cp_private.parcels,a cp_private.actors,admin boolean,t timestamptz)
returns jsonb language sql stable set search_path='' as $$
 with latest as (
  select e.user_id,e.at from cp_private.current_parcel_events(p.id) e where e.stage=p.stage
 ), decision as (
  select case
   when p.office_transfer_open or p.receipt_origin_site_id is not null then 'stage_locked'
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
  'targets',case when d.blocked is not null then '[]'::jsonb
    when admin and p.stage=3 and exists(select from cp_private.current_parcel_events(p.id) e where e.stage=2)
    then jsonb_build_array(cp_private.status(2),cp_private.status(1))
    else jsonb_build_array(cp_private.status(p.stage-1)) end,
  'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.revision desc) from history h),'[]'::jsonb))
 from decision d
$$;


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
      case when actor_role='agency' and p.stage=3 and not p.office_transfer_open and exists(select from cp_private.sites s
        where s.id=p.origin_site_id and s.active and s.pickup_control_required)
      then jsonb_build_object('pickup_control_required',true,'pickup_driver_matricule',(select a.operator_id from cp_private.actors a
        where a.user_id=p.carrier_user_id and a.site_id=p.origin_site_id and a.active and a.role='carrier'))
      else '{}'::jsonb end||
      case when p.status_revision>0 then jsonb_build_object('status_revision',p.status_revision) else '{}'::jsonb end||
      case when actor_role='agency' and p.stage between 1 and 4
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
        else '{}'::jsonb end||
      case when actor_role='agency' and p.receipt_origin_site_id is not null then
        jsonb_build_object('receipt_origin_site_id',p.receipt_origin_site_id) else '{}'::jsonb end||
      case when actor_role='agency' and p.office_transfer_open then
        coalesce((select jsonb_build_object('open_office_transfer',cp_private.office_transfer_item(t,p.origin_site_id))
          from cp_private.office_transfer t where t.parcel_id=p.id and t.state in ('requested','awaiting_pickup','dispatched')),'{}'::jsonb)
        else '{}'::jsonb end
$$;




commit;
