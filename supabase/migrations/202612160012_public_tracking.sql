begin;

-- Tracking numbers are separate, high-entropy bearer references. Never accept
-- the staff QR, the UUID, an order reference, or partial matches.
create function cp_private.new_tracking_number() returns text
language sql volatile set search_path = '' as $$
  with entropy as materialized (
    select replace(pg_catalog.gen_random_uuid()::text,'-','') as h
  )
  select upper('TG-'||substr(h,1,4)||'-'||substr(h,5,4)||'-'||substr(h,9,4)||'-'||substr(h,25,4)||'-'||substr(h,29,4))
    from entropy
$$;

alter table cp_private.parcels
  add column tracking_number text not null default cp_private.new_tracking_number(),
  add constraint cp_parcel_tracking_unique unique (tracking_number),
  add constraint cp_parcel_tracking_format check (tracking_number ~ '^TG(-[0-9A-F]{4}){5}$');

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
    'events',coalesce((
      select jsonb_agg(jsonb_build_object('status',cp_private.status(e.stage),
         'at',to_char(e.at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
         'actorId',e.operator_id, 'role',e.role,'location',e.location)||
         case actor_role when 'carrier' then e.extra-'proof' else e.extra end order by e.stage)
      from cp_private.events e where e.parcel_id=p.id
    ),'[]'::jsonb))
$$;

create function public.cp_track_public(p_tracking_number text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare normalized text; display_code text; result jsonb;
begin
  if p_tracking_number is null or char_length(p_tracking_number)>64 or
     p_tracking_number !~ '^[[:space:]A-Fa-fTtGg0-9-]+$' then return null; end if;
  normalized:=upper(regexp_replace(p_tracking_number,'[[:space:]-]','','g'));
  if normalized !~ '^TG[0-9A-F]{20}$' then return null; end if;
  display_code:= 'TG-' || substr(normalized,3,4) || '-' || substr(normalized,7,4) || '-' ||
    substr(normalized,11,4) || '-' || substr(normalized,15,4) || '-' || substr(normalized,19,4);
  -- Closed projection: no address, client, route, proof, staff, IDs or scans.
  -- Group technical warehouse stages into four milestones understandable by customers.
  select jsonb_build_object(
    'status',cp_private.status(case
      when p.stage>=7 then 7 when p.stage>=6 then 6 when p.stage>=4 then 5 else 1 end),
    'updated_at',to_char(latest.at at time zone 'Europe/Paris','YYYY-MM-DD'),
    'history',coalesce((
      select jsonb_agg(jsonb_build_object('status',cp_private.status(h.public_stage),'at',
        to_char(h.at at time zone 'Europe/Paris','YYYY-MM-DD')) order by h.public_stage)
      from (
        select case when e.stage=4 then 5 else e.stage end as public_stage,e.at
        from cp_private.events e where e.parcel_id=p.id and e.stage in (1,4,6,7)
      ) h
    ),'[]'::jsonb)
  ) into result
  from cp_private.parcels p
  left join lateral (
    select e.at from cp_private.events e where e.parcel_id=p.id and e.stage in (1,4,6,7)
      order by e.stage desc limit 1
  ) latest on true
  where p.tracking_number=display_code and p.stage>=1;
  return result;
end $$;

revoke all on function public.cp_track_public(text) from public,anon,authenticated;
grant execute on function public.cp_track_public(text) to anon,authenticated;

commit;
