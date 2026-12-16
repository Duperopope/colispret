begin;

create index cp_parcel_page_agency
  on cp_private.parcels (origin_site_id,created_at desc,id desc);
create index cp_parcel_page_carrier
  on cp_private.parcels (carrier_user_id,origin_site_id,created_at desc,id desc) where stage>=3;
create index cp_parcel_page_depot
  on cp_private.parcels (depot_site_id,created_at desc,id desc) where stage>=5;

-- Keep cp_list_parcels() for installed clients. The new keyset uses the exact
-- database timestamp (not the milliseconds in the presentation projection).
create function public.cp_page_parcels(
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
     where a.role='agency' and p.origin_site_id=a.site_id and cp_private.visible(a,p)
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

-- A scanned QR is not a bearer token. Existing but hidden and nonexistent
-- parcels both yield null, and no data outside the role's normal view escape.
create function public.cp_get_parcel(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a cp_private.actors:=cp_private.actor();
begin
  if a.user_id is null then raise exception 'Compte opérateur requis' using errcode='42501'; end if;
  return (select cp_private.parcel_view(p,a.role) from cp_private.parcels p
    where p.id=p_id and cp_private.visible(a,p));
end $$;

revoke all on function public.cp_page_parcels(timestamptz,uuid,integer),public.cp_get_parcel(uuid) from public,anon,authenticated;
grant execute on function public.cp_page_parcels(timestamptz,uuid,integer),public.cp_get_parcel(uuid) to authenticated;
commit;
