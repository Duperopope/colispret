begin;
-- Operational business contact details, deliberately separate from legal receipt identity,
-- staff/invite email and parcel contact records. Never serve these to anonymous callers.
create table cp_private.office_profiles (
 site_id uuid primary key references cp_private.sites(id),
 address text not null default '',
 postal_code text not null default '',
 city text not null default '',
 country text not null default '',
 phone text not null default '',
 email text not null default '',
 updated_at timestamptz not null default clock_timestamp()
);
alter table cp_private.office_profiles enable row level security;
revoke all on cp_private.office_profiles from public, anon, authenticated;

create function cp_private.audit_office_profile() returns trigger
language plpgsql set search_path='' as $$
declare changed jsonb;
begin
 select coalesce(jsonb_agg(key order by key),'[]'::jsonb) into changed
 from jsonb_each(to_jsonb(new)-'site_id'-'updated_at') e
 where e.value is distinct from coalesce(to_jsonb(old)->e.key,'""'::jsonb);
 if jsonb_array_length(changed)>0 then
  insert into cp_private.admin_audit(actor_id,resource,action,target_id,details)
   values(auth.uid(),tg_table_name,lower(tg_op),new.site_id,jsonb_build_object('fields',changed));
 end if;
 return new;
end $$;
create trigger cp_audit_office_profile after insert or update on cp_private.office_profiles
 for each row execute function cp_private.audit_office_profile();
revoke all on function cp_private.audit_office_profile() from public,anon,authenticated;


create function cp_private.office_data(s cp_private.sites, p cp_private.office_profiles)
returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',s.id,'name',s.name,'kind',s.kind,
  'address',coalesce(p.address,''),'postal_code',coalesce(p.postal_code,''),'city',coalesce(p.city,''),
  'country',coalesce(p.country,''),'phone',coalesce(p.phone,''),'email',coalesce(p.email,''))
$$;

create function public.cp_office_profiles() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare admin boolean:=coalesce(cp_private.admin_role() in ('dev_admin','tata_admin'),false);
 actor cp_private.actors:=cp_private.actor();
begin
 if admin then perform cp_private.require_tata_admin(); end if;
 if not admin and (actor.user_id is null or not exists(select from auth.users u where u.id=actor.user_id and u.email_confirmed_at is not null and u.is_anonymous is not true)) then
  raise exception 'Bureau inaccessible pour ce compte' using errcode='42501';
 end if;
 return (select coalesce(jsonb_agg(cp_private.office_data(s,p) order by s.name,s.id),'[]'::jsonb)
  from cp_private.sites s left join cp_private.office_profiles p on p.site_id=s.id
  where s.active and (admin or s.id=actor.site_id));
end $$;

create function public.cp_set_office_profile(p_site_id uuid,p_address text,p_postal_code text,p_city text,
 p_country text,p_phone text,p_email text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s cp_private.sites; p cp_private.office_profiles;
 adr text:=btrim(coalesce(p_address,'')); zip text:=btrim(coalesce(p_postal_code,''));
 town text:=btrim(coalesce(p_city,'')); nation text:=btrim(coalesce(p_country,''));
 tel text:=btrim(coalesce(p_phone,'')); mail text:=btrim(coalesce(p_email,''));
begin
 perform cp_private.require_tata_admin();
 if char_length(adr)>140 or char_length(zip)>16 or char_length(town)>64 or char_length(nation)>64
  or char_length(tel)>32 or char_length(mail)>254
  or (adr||zip||town||nation||tel||mail) ~ '[[:cntrl:]]'
  or (mail<>'' and mail !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')
  or (tel<>'' and (tel !~ '^[+()0-9 .-]+$' or char_length(regexp_replace(tel,'[^0-9]','','g')) not between 6 and 20))
 then raise exception 'Coordonnées du bureau invalides' using errcode='22023'; end if;
 select * into s from cp_private.sites where id=p_site_id and active for share;
 if s.id is null then raise exception 'Bureau indisponible' using errcode='42501'; end if;
 insert into cp_private.office_profiles(site_id,address,postal_code,city,country,phone,email)
  values(s.id,adr,zip,town,nation,tel,mail)
  on conflict(site_id) do update set address=excluded.address,postal_code=excluded.postal_code,
  city=excluded.city,country=excluded.country,phone=excluded.phone,email=excluded.email,updated_at=clock_timestamp()
  returning * into p;
 return cp_private.office_data(s,p);
end $$;

revoke all on function cp_private.office_data(cp_private.sites,cp_private.office_profiles) from public,anon,authenticated;
revoke all on function public.cp_office_profiles(),public.cp_set_office_profile(uuid,text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.cp_office_profiles(),public.cp_set_office_profile(uuid,text,text,text,text,text,text) to authenticated;
commit;
