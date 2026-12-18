begin;
-- A receipt groups real parcels, without grouping custody or public tracking.
create table cp_private.deposit_receipts(
 id uuid primary key default gen_random_uuid(),
 request_id uuid not null,
 request_digest bytea not null,
 site_id uuid not null references cp_private.sites(id),
 created_by uuid not null references cp_private.actors(user_id),
 created_at timestamptz not null default clock_timestamp(),
 unique(created_by,request_id),
 unique(id,site_id)
);
alter table cp_private.deposit_receipts enable row level security;
revoke all on cp_private.deposit_receipts from public,anon,authenticated;
alter table cp_private.parcels
 add column deposit_receipt_id uuid,
 add column receipt_position smallint,
 add foreign key(deposit_receipt_id,origin_site_id) references cp_private.deposit_receipts(id,site_id),
 add check ((deposit_receipt_id is null)=(receipt_position is null) and (receipt_position is null or receipt_position between 1 and 6)),
 add unique(deposit_receipt_id,receipt_position);

create function cp_private.no_delete_deposit_member() returns trigger
language plpgsql set search_path='' as $$
begin
 if old.deposit_receipt_id is not null then
  raise exception 'CP_DEPOSIT_GROUPED_DRAFT' using errcode='40001';
 end if;
 return old;
end $$;
create trigger cp_no_delete_deposit_member before delete on cp_private.parcels
 for each row execute function cp_private.no_delete_deposit_member();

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
      else '{}'::jsonb end
$$;

create function public.cp_get_deposit_receipt(p_parcel_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); r cp_private.deposit_receipts;
begin
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
 select d.* into r from cp_private.parcels p join cp_private.deposit_receipts d on d.id=p.deposit_receipt_id
 where p.id=p_parcel_id and p.origin_site_id=a.site_id and d.site_id=a.site_id;
 if not found then return null; end if;
 return jsonb_build_object('id',r.id,'created_at',r.created_at,'parcels',(
  select jsonb_agg(cp_private.parcel_view(p,'agency')||jsonb_build_object('deposit_receipt_id',r.id,'receipt_position',p.receipt_position)
   order by p.receipt_position) from cp_private.parcels p where p.deposit_receipt_id=r.id and p.origin_site_id=r.site_id
 ));
end $$;

create function public.cp_create_deposit_receipt(p_request_id uuid,p_contacts jsonb,p_items jsonb,
 p_depot_site_id uuid,p_profile_id uuid,p_vehicle_id uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); r cp_private.deposit_receipts;
 fingerprint bytea; item jsonb; position int:=0; parcel_id uuid; first_id uuid;
begin
 if a.role is distinct from 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
 if p_request_id is null or jsonb_typeof(p_contacts) is distinct from 'object' or pg_column_size(p_contacts)>15000
  or jsonb_typeof(p_items) is distinct from 'array' or pg_column_size(p_items)>12000
 then raise exception 'Bon de dépôt invalide' using errcode='22023'; end if;
 if jsonb_array_length(p_items) not between 2 and 6 then raise exception 'De 2 à 6 colis par bon' using errcode='22023'; end if;
 for item in select value from jsonb_array_elements(p_items) loop
  if jsonb_typeof(item) is distinct from 'object' then raise exception 'Colis invalide' using errcode='22023'; end if;
  if (item-'ref'-'weight'-'handling')<>'{}'::jsonb then raise exception 'Attributs de colis invalides' using errcode='22023'; end if;
 end loop;
 fingerprint:=sha256(convert_to(jsonb_build_array(p_contacts,p_items,p_depot_site_id,p_profile_id,p_vehicle_id)::text,'UTF8'));
 -- Lock retries for this account, without blocking unrelated receipts.
 perform pg_advisory_xact_lock(hashtextextended(a.user_id::text||':'||p_request_id::text,0));
 select * into r from cp_private.deposit_receipts d where d.request_id=p_request_id and d.created_by=a.user_id;
 if found then
  if r.request_digest<>fingerprint or r.site_id<>a.site_id then raise exception 'Bon de dépôt indisponible' using errcode='40001'; end if;
  select p.id into first_id from cp_private.parcels p where p.deposit_receipt_id=r.id and p.receipt_position=1;
  return public.cp_get_deposit_receipt(first_id);
 end if;
 insert into cp_private.deposit_receipts(request_id,request_digest,site_id,created_by)
 values(p_request_id,fingerprint,a.site_id,a.user_id) returning * into r;
 for item in select value from jsonb_array_elements(p_items) loop
  position:=position+1;
  parcel_id:=(public.cp_create_profile_parcel(jsonb_build_object('sender',p_contacts->'sender','recipient',p_contacts->'recipient')||item,
   p_depot_site_id,p_profile_id,p_vehicle_id)->>'id')::uuid;
  update cp_private.parcels p set deposit_receipt_id=r.id,receipt_position=position where p.id=parcel_id;
  if position=1 then first_id:=parcel_id; end if;
 end loop;
 return public.cp_get_deposit_receipt(first_id);
end $$;
revoke all on function cp_private.no_delete_deposit_member(),public.cp_get_deposit_receipt(uuid),
 public.cp_create_deposit_receipt(uuid,jsonb,jsonb,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.cp_get_deposit_receipt(uuid),public.cp_create_deposit_receipt(uuid,jsonb,jsonb,uuid,uuid,uuid) to authenticated;
commit;
