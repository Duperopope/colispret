begin;
-- Internal selected objects only. No names, contact details, manifests, or public tracking changes.
create table cp_private.parcel_declarations (
 id uuid primary key,
 parcel_id uuid references cp_private.parcels(id),
 site_id uuid not null references cp_private.sites(id),
 actor_id uuid not null references cp_private.actors(user_id),
 created_at timestamptz not null default clock_timestamp(),
 label text not null check(length(btrim(label)) between 1 and 80 and label !~ '[[:cntrl:]]'),
 quantity integer not null check(quantity between 1 and 999)
);
alter table cp_private.parcel_declarations enable row level security;
revoke all on cp_private.parcel_declarations from public, anon, authenticated;
create index cp_declaration_week on cp_private.parcel_declarations(site_id,created_at desc,id desc);

create function cp_private.declaration_scope(p_site_id uuid) returns void
language plpgsql stable set search_path='' as $$
declare a cp_private.actors:=cp_private.actor();
begin
 if p_site_id is not null and a.role='agency' and a.site_id=p_site_id then return; end if;
 perform cp_private.require_tata_admin();
end $$;

create function cp_private.declaration_country_zone(p_country text) returns text
language sql immutable set search_path='' as $$
 select case when lower(btrim(p_country)) in ('ma','maroc','morocco','المغرب') then 'Africa/Casablanca'
   when lower(btrim(p_country)) in ('fr','france','فرنسا') then 'Europe/Paris' end
$$;
create function cp_private.declaration_zone(p_country text,p_kind text) returns text
language sql immutable set search_path='' as $$
 select coalesce(cp_private.declaration_country_zone(p_country),case when p_kind='depot' then 'Africa/Casablanca' else 'Europe/Paris' end)
$$;

create function public.cp_declaration_sites() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); all_sites boolean:=auth.jwt()->>'aal'='aal2' and cp_private.admin_role() in ('dev_admin','tata_admin');
begin
 if all_sites is not true and a.role is distinct from 'agency' then
  perform cp_private.require_tata_admin();
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'timezone',
  cp_private.declaration_zone(p.country,s.kind),'timezone_default',cp_private.declaration_country_zone(p.country) is null)
  order by s.name,s.id)
  from cp_private.sites s left join cp_private.office_profiles p on p.site_id=s.id
  where all_sites or s.id=a.site_id),'[]'::jsonb);
end $$;

create function public.cp_add_parcel_declaration(p_parcel_id uuid,p_label text,p_quantity integer,p_entry_id uuid)
returns boolean language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; clean text:=btrim(p_label);
begin
 if a.role is distinct from 'agency' then raise exception 'Bureau de départ requis' using errcode='42501'; end if;
 if p_parcel_id is not null then
  select * into p from cp_private.parcels where id=p_parcel_id and origin_site_id=a.site_id for share;
  if not found then raise exception 'Colis introuvable' using errcode='P0002'; end if;
 end if;
 if exists(select from cp_private.parcel_declarations d where d.id=p_entry_id and d.parcel_id is not distinct from p_parcel_id and d.site_id=a.site_id
  and d.actor_id=a.user_id and d.label=clean and d.quantity=p_quantity) then return true; end if;
 if (p_parcel_id is not null and (p.stage<1 or p.stage>=4)) or p_entry_id is null or clean is null or length(clean) not between 1 and 80
  or clean ~ '[[:cntrl:]]' or p_quantity is null or p_quantity not between 1 and 999
 then raise exception 'Objet ou colis non disponible' using errcode='22023'; end if;
 insert into cp_private.parcel_declarations(id,parcel_id,site_id,actor_id,label,quantity)
 values(p_entry_id,p_parcel_id,a.site_id,a.user_id,clean,p_quantity) on conflict(id) do nothing;
 if found then return true; end if;
 if not exists(select from cp_private.parcel_declarations d where d.id=p_entry_id and d.parcel_id is not distinct from p_parcel_id and d.site_id=a.site_id
  and d.actor_id=a.user_id and d.label=clean and d.quantity=p_quantity)
 then raise exception 'Saisie non disponible' using errcode='22023'; end if;
 return true;
end $$;

create function public.cp_weekly_declarations(p_site_id uuid,p_monday date,p_after uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare lower_at timestamptz; upper_at timestamptz; after_at timestamptz; zone text;
begin
 perform cp_private.declaration_scope(p_site_id);
 select cp_private.declaration_zone(p.country,s.kind) into zone
 from cp_private.sites s left join cp_private.office_profiles p on p.site_id=s.id where s.id=p_site_id;
 if p_site_id is null or p_monday is null or not isfinite(p_monday) or extract(isodow from p_monday)<>1
  or zone is null
 then raise exception 'Semaine ou fuseau invalide' using errcode='22023'; end if;
 lower_at:=p_monday::timestamp at time zone zone;
 upper_at:=(p_monday+7)::timestamp at time zone zone;
 if p_after is not null then
  select d.created_at into after_at from cp_private.parcel_declarations d
   where d.id=p_after and d.site_id=p_site_id and d.created_at>=lower_at and d.created_at<upper_at;
  if not found then raise exception 'Pagination non valide' using errcode='22023'; end if;
 end if;
 return (
  with batch as (
   select d.id,d.created_at,d.label,d.quantity,p.tracking_number as reference
   from cp_private.parcel_declarations d left join cp_private.parcels p on p.id=d.parcel_id
   where d.site_id=p_site_id and d.created_at>=lower_at and d.created_at<upper_at
    and (p_after is null or (d.created_at,d.id)<(after_at,p_after))
   order by d.created_at desc,d.id desc limit 101
  ), numbered as (
   select batch.*,row_number() over(order by created_at desc,id desc) n from batch
  )
  select jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(numbered)-'n' order by n) filter(where n<=100),'[]'::jsonb),
   'next_cursor',case when count(*)>100 then (array_agg(id) filter(where n=100))[1] end)
   from numbered
 );
end $$;

revoke all on function cp_private.declaration_scope(uuid),cp_private.declaration_country_zone(text),cp_private.declaration_zone(text,text),public.cp_declaration_sites(),
 public.cp_add_parcel_declaration(uuid,text,integer,uuid),public.cp_weekly_declarations(uuid,date,uuid) from public,anon,authenticated;
grant execute on function public.cp_declaration_sites(),public.cp_add_parcel_declaration(uuid,text,integer,uuid),
 public.cp_weekly_declarations(uuid,date,uuid) to authenticated;
commit;
