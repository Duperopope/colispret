-- Additive pricing proposal; no real tariffs seeded.
begin;
create table cp_private.tariff_rules(
 id uuid primary key default pg_catalog.gen_random_uuid(),
 site_id uuid not null references cp_private.sites(id),
 agent_id uuid references cp_private.actors(user_id),
 city_key text check(city_key is null or char_length(city_key) between 1 and 100),
 direction text not null check(direction in ('FR-MA','MA-FR')),
 currency text not null check(currency in ('EUR','MAD')),
 rate_minor_per_kg bigint not null check(rate_minor_per_kg between 0 and 1000000000),
 minimum_minor bigint not null check(minimum_minor between 0 and 1000000000),
 minimum_mode text not null check(minimum_mode in ('per_parcel','per_deposit')),
 active boolean not null default true,
 revision bigint not null default 1,
 updated_at timestamptz not null default clock_timestamp()
);
create unique index tariff_active_scope on cp_private.tariff_rules(site_id,agent_id,city_key,direction) nulls not distinct where active;
alter table cp_private.tariff_rules enable row level security;
revoke all on cp_private.tariff_rules from public,anon,authenticated;

create function cp_private.tariff_json(r cp_private.tariff_rules) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',r.id,'officeId',r.site_id,'agentId',r.agent_id,'city',r.city_key,
 'direction',r.direction,'currency',r.currency,'rateMinorPerKg',r.rate_minor_per_kg,
 'minimumMinor',r.minimum_minor,'minimumMode',r.minimum_mode,'active',r.active,'revision',r.revision)
$$;

create function public.cp_pricing_admin_list(p_site_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform cp_private.require_tata_admin();
 if p_site_id is null then raise exception 'Bureau requis' using errcode='22023'; end if;
 return coalesce((select jsonb_agg(cp_private.tariff_json(r) order by r.direction,r.city_key,r.agent_id,r.id)
    from cp_private.tariff_rules r where r.site_id=p_site_id),'[]'::jsonb);
end $$;

create function public.cp_pricing_admin_save(p_site_id uuid,p_direction text,p_currency text,
 p_rate_minor_per_kg bigint,p_minimum_minor bigint,p_minimum_mode text,p_city text default null,p_agent_id uuid default null,
 p_id uuid default null,p_expected_revision bigint default null,p_active boolean default true) returns jsonb
language plpgsql security definer set search_path='' as $$
declare r cp_private.tariff_rules; old_row cp_private.tariff_rules; canonical text;
begin
 perform cp_private.require_tata_admin();
 if p_city is not null then
   if char_length(p_city) not between 1 and 100 or p_city ~ '[[:cntrl:]]' then
      raise exception 'Ville invalide' using errcode='22023';
   end if;
   -- Accept the same normalized city key sent by the JS editor. Fold diacritics
   -- in typical French/Moroccan Latin names even when called outside that editor.
   canonical:=nullif(btrim(regexp_replace(lower(regexp_replace(normalize(p_city,NFKD),
     '[̀-ͯ]','','g')),'[[:space:]]+',' ','g')),'');
   if canonical is null then raise exception 'Ville invalide' using errcode='22023'; end if;
 end if;
 if p_direction not in ('FR-MA','MA-FR') or p_direction is null or p_currency not in ('EUR','MAD') or p_currency is null
    or p_rate_minor_per_kg is null or p_rate_minor_per_kg not between 0 and 1000000000
    or p_minimum_minor is null or p_minimum_minor not between 0 and 1000000000 or p_minimum_mode is null or p_minimum_mode not in ('per_parcel','per_deposit') or p_active is null
 then raise exception 'Tarif invalide' using errcode='22023'; end if;

 -- An active tariff must be attached to a valid departure and, if selected,
 -- to an agency employee at that office. Historical rules can be disabled
 -- even after the office or employee has been archived or reassigned.
 if p_active and (
     not exists(select from cp_private.sites s where s.id=p_site_id and s.active and s.kind in ('agency','both')) or
     (p_agent_id is not null and not exists(select from cp_private.actors a
      where a.user_id=p_agent_id and a.site_id=p_site_id and a.role='agency' and a.active))
 ) then raise exception 'Affectation invalide' using errcode='22023'; end if;
 if p_id is null then
   if p_expected_revision is not null or not p_active then raise exception 'Création invalide' using errcode='22023'; end if;
   insert into cp_private.tariff_rules(site_id,agent_id,city_key,direction,currency,rate_minor_per_kg,minimum_minor,minimum_mode)
     values(p_site_id,p_agent_id,canonical,p_direction,p_currency,p_rate_minor_per_kg,p_minimum_minor,p_minimum_mode)
     returning * into r;
 else
   select * into old_row from cp_private.tariff_rules t where t.id=p_id and t.site_id=p_site_id for update;
   if not found or p_expected_revision is distinct from old_row.revision then
      raise exception 'La grille a été modifiée. Rechargez la règle.' using errcode='40001';
   end if;
   update cp_private.tariff_rules set agent_id=p_agent_id,city_key=canonical,direction=p_direction,
     currency=p_currency,rate_minor_per_kg=p_rate_minor_per_kg,minimum_minor=p_minimum_minor,minimum_mode=p_minimum_mode,
     active=p_active,revision=revision+1,updated_at=clock_timestamp() where id=p_id returning * into r;
 end if;
 insert into cp_private.admin_audit(actor_id,resource,action,target_id,details)
   values(auth.uid(),'tariff_rules',case when p_id is null then 'insert' else 'update' end,r.id,
          jsonb_build_object('before',case when p_id is null then null else cp_private.tariff_json(old_row) end,
                             'after',cp_private.tariff_json(r)));
 return cp_private.tariff_json(r);
end $$;

-- Snapshot calculation stays in pure JS until a later server-side persistence
-- migration. No caller-supplied office/agent filters, so no lookup of colleagues.
create function public.cp_pricing_my_rules() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor();
begin
 if a.user_id is null or a.role <> 'agency' then
   raise exception 'Compte agence requis' using errcode='42501';
 end if;
 return jsonb_build_object('officeId',a.site_id,'agentId',a.user_id,'rules',coalesce(
   (select jsonb_agg(cp_private.tariff_json(r) order by r.id)
    from cp_private.tariff_rules r where r.active and r.site_id=a.site_id and (r.agent_id is null or r.agent_id=a.user_id)),
   '[]'::jsonb));
end $$;

revoke all on function cp_private.tariff_json(cp_private.tariff_rules) from public,anon,authenticated;
revoke all on function public.cp_pricing_admin_list(uuid),
 public.cp_pricing_admin_save(uuid,text,text,bigint,bigint,text,text,uuid,uuid,bigint,boolean),
 public.cp_pricing_my_rules() from public,anon,authenticated;
grant execute on function public.cp_pricing_admin_list(uuid),
 public.cp_pricing_admin_save(uuid,text,text,bigint,bigint,text,text,uuid,uuid,bigint,boolean),
 public.cp_pricing_my_rules() to authenticated;
commit;
