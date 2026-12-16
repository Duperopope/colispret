begin;
create schema cp_private;
revoke all on schema cp_private from public, anon, authenticated;

create table cp_private.sites (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 100),
  kind text not null check (kind in ('agency','depot')),
  active boolean not null default true
);
create table cp_private.actors (
  user_id uuid primary key references auth.users(id),
  operator_id text not null unique,
  role text not null,
  site_id uuid not null references cp_private.sites(id),
  active boolean not null default true,
  check (operator_id ~ '^(TG|TR|DP)-([0-9]{4}|[1-9][0-9]{4,7})$' and
         substring(operator_id from 4) <> '0000'),
  check ((role='agency' and left(operator_id,3)='TG-') or
         (role='carrier' and left(operator_id,3)='TR-') or
         (role='depot' and left(operator_id,3)='DP-'))
);
create table cp_private.parcels (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  created_at timestamptz not null default clock_timestamp(),
  creator_id uuid not null references cp_private.actors(user_id),
  origin_site_id uuid not null references cp_private.sites(id),
  depot_site_id uuid not null references cp_private.sites(id),
  carrier_user_id uuid not null references cp_private.actors(user_id),
  stage integer not null default 0 check (stage between 0 and 7),
  data jsonb not null
);
create table cp_private.events (
  parcel_id uuid not null references cp_private.parcels(id),
  stage integer not null check (stage between 1 and 7),
  at timestamptz not null,
  user_id uuid not null references cp_private.actors(user_id),
  operator_id text not null,
  role text not null,
  site_id uuid not null references cp_private.sites(id),
  location text not null default '',
  extra jsonb not null default '{}'::jsonb,
  primary key (parcel_id,stage)
);
create index cp_parcel_carrier on cp_private.parcels (carrier_user_id,created_at desc);
create index cp_parcel_depot on cp_private.parcels (depot_site_id,created_at desc);
alter table cp_private.sites enable row level security;
alter table cp_private.actors enable row level security;
alter table cp_private.parcels enable row level security;
alter table cp_private.events enable row level security;
revoke all on all tables in schema cp_private from public, anon, authenticated;

create function cp_private.status(p_stage integer) returns text
language sql immutable set search_path = '' as $$
  select (array['draft','received','labelled','stored','collected','transit','depot','delivered'])[p_stage+1]
$$;

create function cp_private.actor() returns cp_private.actors
language sql stable set search_path = '' as $$
  select a.* from cp_private.actors a
  join cp_private.sites s on s.id=a.site_id and s.active
  where a.user_id=auth.uid() and a.active
    and ((a.role in ('agency','carrier') and s.kind='agency') or (a.role='depot' and s.kind='depot'))
$$;

create function cp_private.visible(p_actor cp_private.actors, p_parcel cp_private.parcels)
returns boolean language sql immutable set search_path = '' as $$
  select case p_actor.role
    when 'agency' then p_parcel.origin_site_id=p_actor.site_id
    when 'carrier' then p_parcel.carrier_user_id=p_actor.user_id and p_parcel.origin_site_id=p_actor.site_id and p_parcel.stage>=3
    when 'depot' then p_parcel.depot_site_id=p_actor.site_id and p_parcel.stage>=5
    else false
  end
$$;

create function cp_private.parcel_view(p cp_private.parcels, actor_role text) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id',p.id,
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

create function cp_private.clean_address(a jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb; out_address jsonb := '{}'::jsonb;
begin
  if jsonb_typeof(a) is distinct from 'object' then raise exception 'Adresse invalide' using errcode='22023'; end if;
  foreach k in array array['name','address','city','postalCode','country','phone'] loop
    v:=a->k;
    if v is null and k=any(array['postalCode','country','phone']) then continue; end if;
    if jsonb_typeof(v) is distinct from 'string' or char_length(btrim(v#>>'{}')) not between 1 and 100
       or (v#>>'{}') ~ '[[:cntrl:]]' then raise exception 'Adresse invalide' using errcode='22023'; end if;
    out_address:=out_address||jsonb_build_object(k,btrim(v#>>'{}'));
  end loop;
  return out_address;
end $$;

create function cp_private.clean_parcel(d jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare clean jsonb; h jsonb; q text;
begin
  if jsonb_typeof(d) is distinct from 'object' or pg_column_size(d)>16000 then
    raise exception 'Colis invalide' using errcode='22023';
  end if;
  clean:=jsonb_build_object('sender',cp_private.clean_address(d->'sender'),'recipient',cp_private.clean_address(d->'recipient'));
  if d ? 'ref' then
    q:=d->>'ref';
    if jsonb_typeof(d->'ref') is distinct from 'string' or char_length(q)>64 or q ~ '[[:cntrl:]]' then
      raise exception 'Référence invalide' using errcode='22023';
    end if;
    clean:=clean||jsonb_build_object('ref',btrim(q));
  end if;
  if d ? 'weight' and d->'weight' <> 'null'::jsonb then
    if jsonb_typeof(d->'weight') <> 'number' or (d->>'weight')::numeric not between 0.001 and 100000 then
      raise exception 'Poids invalide' using errcode='22023';
    end if;
    clean:=clean||jsonb_build_object('weight',d->'weight');
  end if;
  if d ? 'handling' then
    if jsonb_typeof(d->'handling') is distinct from 'array' then raise exception 'Mentions invalides' using errcode='22023'; end if;
    h:=d->'handling';
    if jsonb_array_length(h)>10 or exists(select from jsonb_array_elements(h) v
       where jsonb_typeof(v) <> 'string' or char_length(btrim(v#>>'{}')) not between 1 and 40 or (v#>>'{}') ~ '[[:cntrl:]]') then
      raise exception 'Mentions invalides' using errcode='22023';
    end if;
    clean:=clean||jsonb_build_object('handling',h);
  end if;
  return clean;
end $$;

create function public.cp_my_actor() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('user_id',a.user_id,'operator_id',a.operator_id,'role',a.role,'site_id',a.site_id)
  from cp_private.actor() a where a.user_id is not null
$$;

create function public.cp_list_parcels() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a cp_private.actors:=cp_private.actor();
begin
  if a.user_id is null then raise exception 'Compte opérateur requis' using errcode='42501'; end if;
  return coalesce((select jsonb_agg(cp_private.parcel_view(p.parcel,a.role) order by p.created_at desc,p.id)
    from (select p as parcel,p.created_at,p.id from cp_private.parcels p where cp_private.visible(a,p) order by p.created_at desc,p.id limit 200) p),'[]'::jsonb);
end $$;

create function public.cp_dispatch_options() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a cp_private.actors:=cp_private.actor();
begin
  if a.user_id is null or a.role <> 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
  return jsonb_build_object(
    'depots',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name,id)
      from cp_private.sites where kind='depot' and active),'[]'::jsonb),
    'carriers',coalesce((select jsonb_agg(jsonb_build_object('user_id',user_id,'operator_id',operator_id,'site_id',site_id) order by operator_id)
      from cp_private.actors where role='carrier' and active and site_id=a.site_id),'[]'::jsonb)
  );
end $$;

create function public.cp_create_parcel(p_data jsonb,p_depot_site_id uuid,p_carrier_user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels;
begin
  if a.user_id is null or a.role <> 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
  if not exists(select from cp_private.sites where id=p_depot_site_id and kind='depot' and active)
     or not exists(select from cp_private.actors where user_id=p_carrier_user_id and role='carrier' and active and site_id=a.site_id) then
    raise exception 'Affectation invalide' using errcode='22023';
  end if;
  insert into cp_private.parcels(creator_id,origin_site_id,depot_site_id,carrier_user_id,data)
    values(a.user_id,a.site_id,p_depot_site_id,p_carrier_user_id,cp_private.clean_parcel(p_data)) returning * into p;
  return cp_private.parcel_view(p,a.role);
end $$;

create function public.cp_advance_parcel(p_id uuid,p_expected_status text,
  p_location text default null,p_receipt_given boolean default false,p_scanned_id uuid default null,p_proof jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; n integer;
  loc text:=''; x jsonb:='{}'::jsonb; k text; t timestamptz;
begin
  if a.user_id is null then raise exception 'Compte opérateur requis' using errcode='42501'; end if;
  select * into p from cp_private.parcels where id=p_id for update;
  if not found or not cp_private.visible(a,p) then raise exception 'Colis inaccessible' using errcode='42501'; end if;
  n:=p.stage+1;
  if not (
     (n between 1 and 3 and a.role='agency' and p.origin_site_id=a.site_id) or
     (n between 4 and 5 and a.role='carrier' and p.carrier_user_id=a.user_id and p.origin_site_id=a.site_id) or
     (n between 6 and 7 and a.role='depot' and p.depot_site_id=a.site_id)
  ) then raise exception 'Étape non autorisée' using errcode='42501'; end if;
  if cp_private.status(p.stage) is distinct from p_expected_status then
    raise exception 'Colis modifié depuis votre lecture. Rechargez la liste.' using errcode='40001';
  end if;
  if n in (3,6) then
    if p_location is null or char_length(btrim(p_location)) not between 1 and 80 or p_location ~ '[[:cntrl:]]' then
      raise exception 'Lieu invalide' using errcode='22023';
    end if;
    loc:=btrim(p_location);
  end if;
  if n=1 then
    if p_receipt_given is distinct from true then raise exception 'Confirmez la remise du bon' using errcode='22023'; end if;
    x:=jsonb_build_object('receiptGiven',true,'termsVersion','TG-DEPOT-01-PROJET');
  elsif n=4 then
    if p_scanned_id is distinct from p.id then raise exception 'QR du colis requis' using errcode='22023'; end if;
    x:=jsonb_build_object('scannedId',p_scanned_id);
  elsif n=7 then
    if jsonb_typeof(p_proof) is distinct from 'object' or pg_column_size(p_proof)>1024 then
      raise exception 'Preuve de remise invalide' using errcode='22023';
    end if;
    if p_proof->>'shipmentId' is distinct from p.id::text or p_proof->'identityChecked' is distinct from 'true'::jsonb
       or (select count(*) from jsonb_object_keys(p_proof))<>5 then
      raise exception 'Preuve de remise invalide' using errcode='22023';
    end if;
    foreach k in array array['photoSha256','signatureSha256','archiveSha256'] loop
       if jsonb_typeof(p_proof->k) is distinct from 'string' or (p_proof->>k) !~ '^[a-f0-9]{64}$' then
         raise exception 'Preuve de remise invalide' using errcode='22023';
       end if;
    end loop;
    if (select count(distinct value) from jsonb_each_text(p_proof) where key in ('photoSha256','signatureSha256','archiveSha256'))<>3 then
      raise exception 'Preuve de remise invalide' using errcode='22023';
    end if;
    x:=jsonb_build_object('proof',p_proof);
  end if;
  select greatest(clock_timestamp(),p.created_at,max(e.at)) into t from cp_private.events e where e.parcel_id=p.id;
  insert into cp_private.events(parcel_id,stage,at,user_id,operator_id,role,site_id,location,extra)
    values(p.id,n,t,a.user_id,a.operator_id,a.role,a.site_id,loc,x);
  update cp_private.parcels set stage=n where id=p.id returning * into p;
  return cp_private.parcel_view(p,a.role);
end $$;

revoke all on all functions in schema cp_private from public,anon,authenticated;
revoke all on function public.cp_my_actor(),public.cp_list_parcels(),public.cp_dispatch_options(),
   public.cp_create_parcel(jsonb,uuid,uuid),public.cp_advance_parcel(uuid,text,text,boolean,uuid,jsonb)
   from public,anon,authenticated;
grant execute on function public.cp_my_actor(),public.cp_list_parcels(),public.cp_dispatch_options(),
   public.cp_create_parcel(jsonb,uuid,uuid),public.cp_advance_parcel(uuid,text,text,boolean,uuid,jsonb)
   to authenticated;
commit;
