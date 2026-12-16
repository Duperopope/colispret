begin;
create table cp_private.city_colors (
  city_key text primary key,
  color text not null check(color ~ '^#[0-9a-f]{6}$'),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid not null references auth.users(id),
  check (char_length(city_key) between 1 and 40 and city_key=lower(btrim(city_key))
    and city_key not in ('__proto__','prototype','constructor') and city_key !~ '[[:cntrl:]]')
);
alter table cp_private.city_colors enable row level security;
revoke all on cp_private.city_colors from public,anon,authenticated;

create function public.cp_city_colors() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor();
begin
  if a.user_id is null and public.cp_my_admin() is null then
    raise exception 'Compte équipe requis' using errcode='42501';
  end if;
  return coalesce((select jsonb_object_agg(city_key,color) from cp_private.city_colors),'{}'::jsonb);
end $$;

create function public.cp_set_city_color(p_city text,p_color text,p_expected_color text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare k text:=lower(btrim(p_city)); v text; a cp_private.actors:=cp_private.actor();
begin
  if coalesce(public.cp_my_admin()->>'role','') not in ('tata_admin','dev_admin')
    and coalesce(a.role,'')<>'agency' then
    raise exception 'Réglages réservés à l’agence ou aux admins' using errcode='42501';
  end if;
  if k is null or char_length(k) not between 1 and 40 or k in ('__proto__','prototype','constructor')
    or k ~ '[[:cntrl:]]' or (p_color is not null and p_color !~ '^#[0-9a-f]{6}$')
    or (p_expected_color is not null and p_expected_color !~ '^#[0-9a-f]{6}$') then
    raise exception 'Ville ou couleur invalide' using errcode='22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('colispret-city:'||k,0));
  select color into v from cp_private.city_colors where city_key=k;
  if v is distinct from p_expected_color then
    raise exception 'Couleur actualisée depuis votre lecture' using errcode='40001';
  end if;
  if p_color is null then
    delete from cp_private.city_colors where city_key=k;
  else
    insert into cp_private.city_colors(city_key,color,updated_by) values(k,p_color,auth.uid())
      on conflict(city_key) do update set color=excluded.color,updated_at=clock_timestamp(),updated_by=excluded.updated_by;
  end if;
  return public.cp_city_colors();
end $$;
revoke all on function public.cp_city_colors(),public.cp_set_city_color(text,text,text) from public,anon,authenticated;
grant execute on function public.cp_city_colors(),public.cp_set_city_color(text,text,text) to authenticated;
commit;
