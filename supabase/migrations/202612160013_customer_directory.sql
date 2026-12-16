-- One customer directory per agency. Only exact, same-site address objects
-- collapse in the directory. All previous ids survive as aliases until a user
-- explicitly deletes the corresponding directory entry; parcel snapshots are independent.
begin;

alter table cp_private.contacts add column merged_into uuid
  references cp_private.contacts(id) on delete cascade;
alter table cp_private.contacts add constraint cp_contacts_no_self_alias check (merged_into is distinct from id);
alter table cp_private.contacts drop constraint contacts_kind_check;
alter table cp_private.contacts add constraint contacts_kind_check check (kind in ('sender','recipient','customer'));

with ranked as (
 select id,first_value(id) over (partition by site_id,address order by id) as keeper
 from cp_private.contacts
)
update cp_private.contacts c
 set merged_into=r.keeper
 from ranked r where c.id=r.id and r.id<>r.keeper;

create unique index cp_contacts_unique_address on cp_private.contacts(site_id,address)
 where merged_into is null;
create index cp_contacts_directory_page on cp_private.contacts(site_id,id)
 where merged_into is null;
create index cp_contacts_alias on cp_private.contacts(merged_into)
 where merged_into is not null;

create or replace function cp_private.contact_site(p_kind text) returns uuid
language plpgsql stable set search_path = '' as $$
declare a cp_private.actors:=cp_private.actor();
begin
 if a.user_id is null or a.role <> 'agency' then
   raise exception 'Carnet réservé aux agences' using errcode='42501';
 end if;
 if p_kind is null or p_kind not in ('sender','recipient','customer') then
   raise exception 'Type de contact invalide' using errcode='22023';
 end if;
 return a.site_id;
end $$;

create or replace function cp_private.contact_view(c cp_private.contacts) returns jsonb
language sql stable set search_path = '' as $$
 select jsonb_build_object('id',c.id,'kind','customer','address',c.address,'updated_at',c.updated_at)
$$;

create or replace function public.cp_search_contacts(p_kind text,p_query text default '',p_after uuid default null,p_limit integer default 20)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s uuid:=cp_private.contact_site(p_kind); terms text; q tsquery; n integer;
begin
 if p_limit is null or p_limit not between 1 and 50 or char_length(coalesce(p_query,''))>100
   or coalesce(p_query,'') ~ '[[:cntrl:]]' then
  raise exception 'Recherche de contact invalide' using errcode='22023';
 end if;
 n:=p_limit;
 if btrim(coalesce(p_query,'')) <> '' then
   if p_query ~ '^[+(). 0-9-]+$' and regexp_replace(p_query,'[^0-9]','','g') <> '' then
     terms:=quote_literal(regexp_replace(p_query,'[^0-9]','','g'))||':*';
   else
     select string_agg(quote_literal(t)||':*',' & ') into terms
     from regexp_split_to_table(cp_private.contact_fold(p_query),'[^[:alnum:]]+') t where t <> '';
   end if;
   if terms is null then return jsonb_build_object('contacts','[]'::jsonb,'next',null); end if;
   q:=to_tsquery('pg_catalog.simple'::regconfig,terms);
 end if;
 return (
   with matches as (
    select * from cp_private.contacts c
    where c.site_id=s and c.merged_into is null and (p_after is null or c.id>p_after)
      and (q is null or c.document @@ q)
    order by c.id limit n+1
   ), page as (select * from matches order by id limit n)
   select jsonb_build_object(
    'contacts',coalesce((select jsonb_agg(cp_private.contact_view(page) order by id) from page),'[]'::jsonb),
    'next',case when (select count(*) from matches)>n then (select id from page order by id desc limit 1) end)
 );
end $$;

create or replace function public.cp_save_contact(p_kind text,p_address jsonb,p_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s uuid:=cp_private.contact_site(p_kind); cleaned jsonb; c cp_private.contacts; keeper uuid;
begin
 if octet_length(p_address::text)>4000 then raise exception 'Adresse invalide' using errcode='22023'; end if;
 cleaned:=cp_private.clean_address(p_address);
 if char_length(cleaned->>'name')>64 or char_length(cleaned->>'address')>64
    or char_length(cleaned->>'city')>40 or char_length(cleaned->>'postalCode')>16
    or char_length(cleaned->>'country')>40 or char_length(cleaned->>'phone')>32
    or not (cleaned ? 'country')
    or (cp_private.contact_fold(cleaned->>'country')='france' and coalesce(cleaned->>'postalCode','') !~ '^[0-9]{5}$') then
   raise exception 'Adresse invalide' using errcode='22023';
 end if;
 if p_id is null then
   insert into cp_private.contacts(site_id,kind,address) values(s,'customer',cleaned)
     on conflict (site_id,address) where merged_into is null do nothing returning * into c;
   if c.id is null then
     select * into c from cp_private.contacts x where x.site_id=s and x.merged_into is null and x.address=cleaned;
     if c.id is null then raise exception 'Le carnet a changé. Réessayez.' using errcode='40001'; end if;
   end if;
 else
   select coalesce(x.merged_into,x.id) into keeper from cp_private.contacts x where x.id=p_id and x.site_id=s;
   update cp_private.contacts set address=cleaned,updated_at=clock_timestamp()
     where id=keeper and site_id=s and merged_into is null returning * into c;
   if c.id is null then raise exception 'Contact indisponible' using errcode='42501'; end if;
 end if;
 return cp_private.contact_view(c);
end $$;

create or replace function public.cp_delete_contact(p_kind text,p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare s uuid:=cp_private.contact_site(p_kind); keeper uuid;
begin
 select coalesce(x.merged_into,x.id) into keeper from cp_private.contacts x where x.id=p_id and x.site_id=s;
 delete from cp_private.contacts where id=keeper and site_id=s and merged_into is null;
 if not found then raise exception 'Contact indisponible' using errcode='42501'; end if;
end $$;

commit;
