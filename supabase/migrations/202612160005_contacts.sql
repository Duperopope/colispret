begin;
create function cp_private.contact_fold(value text) returns text
language sql immutable set search_path = '' as $$
 select translate(replace(replace(lower(value),'œ','oe'),'æ','ae'),
  'àâäáãåçéèêëíìîïñóòôöõúùûüýÿ',
  'aaaaaaceeeeiiiinooooouuuuyy')
$$;

create table cp_private.contacts (
 id uuid primary key default pg_catalog.gen_random_uuid(),
 site_id uuid not null references cp_private.sites(id),
 kind text not null check (kind in ('sender','recipient')),
 address jsonb not null,
 updated_at timestamptz not null default clock_timestamp(),
 document tsvector generated always as (to_tsvector('pg_catalog.simple'::regconfig,
  cp_private.contact_fold(coalesce(address->>'name','') || ' ' || coalesce(address->>'city','') ||
    ' ' || coalesce(address->>'postalCode','') || ' ' || coalesce(address->>'address','') ||
    ' ' || regexp_replace(coalesce(address->>'phone',''), '[^0-9]', '', 'g'))
 )) stored
);
create index cp_contacts_site_kind_id on cp_private.contacts(site_id,kind,id);
create index cp_contacts_document on cp_private.contacts using gin(document);
alter table cp_private.contacts enable row level security;
revoke all on cp_private.contacts from public, anon, authenticated;

create function cp_private.contact_site(p_kind text) returns uuid
language plpgsql stable set search_path = '' as $$
declare a cp_private.actors:=cp_private.actor();
begin
 if a.user_id is null or a.role <> 'agency' then
   raise exception 'Carnet réservé aux agences' using errcode='42501';
 end if;
 if p_kind is null or p_kind not in ('sender','recipient') then
   raise exception 'Type de contact invalide' using errcode='22023';
 end if;
 return a.site_id;
end $$;

create function cp_private.contact_view(c cp_private.contacts) returns jsonb
language sql stable set search_path = '' as $$
 select jsonb_build_object('id',c.id,'kind',c.kind,'address',c.address,'updated_at',c.updated_at)
$$;

create function public.cp_search_contacts(p_kind text,p_query text default '',p_after uuid default null,p_limit integer default 20)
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
    where c.site_id=s and c.kind=p_kind and (p_after is null or c.id>p_after)
      and (q is null or c.document @@ q)
    order by c.id limit n+1
   ), page as (select * from matches order by id limit n)
   select jsonb_build_object(
    'contacts',coalesce((select jsonb_agg(cp_private.contact_view(page) order by id) from page),'[]'::jsonb),
    'next',case when (select count(*) from matches)>n then (select id from page order by id desc limit 1) end)
 );
end $$;

create function public.cp_save_contact(p_kind text,p_address jsonb,p_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s uuid:=cp_private.contact_site(p_kind); cleaned jsonb; c cp_private.contacts;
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
   insert into cp_private.contacts(site_id,kind,address) values(s,p_kind,cleaned) returning * into c;
 else
   update cp_private.contacts set address=cleaned,updated_at=clock_timestamp()
     where id=p_id and site_id=s and kind=p_kind returning * into c;
   if c.id is null then raise exception 'Contact indisponible' using errcode='42501'; end if;
 end if;
 return cp_private.contact_view(c);
end $$;

create function public.cp_delete_contact(p_kind text,p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare s uuid:=cp_private.contact_site(p_kind);
begin
 delete from cp_private.contacts where id=p_id and site_id=s and kind=p_kind;
 if not found then raise exception 'Contact indisponible' using errcode='42501'; end if;
end $$;

revoke all on function cp_private.contact_fold(text),cp_private.contact_site(text),cp_private.contact_view(cp_private.contacts) from public, anon, authenticated;
revoke all on function public.cp_search_contacts(text,text,uuid,integer),public.cp_save_contact(text,jsonb,uuid),public.cp_delete_contact(text,uuid) from public, anon, authenticated;
grant execute on function public.cp_search_contacts(text,text,uuid,integer),public.cp_save_contact(text,jsonb,uuid),public.cp_delete_contact(text,uuid) to authenticated;
commit;
