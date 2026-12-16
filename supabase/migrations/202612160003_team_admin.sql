begin;
create table cp_private.team_admins (
  user_id uuid primary key references auth.users(id),
  role text not null check (role in ('tata_admin','dev_admin')),
  active boolean not null default true
);
create table cp_private.team_invites (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  email text not null check (email=lower(btrim(email))),
  operator_id text not null,
  role text not null check (role in ('agency','carrier','depot')),
  site_id uuid not null references cp_private.sites(id),
  token_hash bytea not null unique,
  created_by uuid not null references cp_private.team_admins(user_id),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp()+interval '72 hours'),
  claimed_by uuid references auth.users(id),
  claimed_at timestamptz,
  revoked_by uuid references cp_private.team_admins(user_id),
  revoked_at timestamptz,
  check ((claimed_by is null)=(claimed_at is null) and (revoked_by is null)=(revoked_at is null))
);
create unique index cp_pending_invite_email on cp_private.team_invites(email) where claimed_at is null and revoked_at is null;
create unique index cp_pending_invite_operator on cp_private.team_invites(operator_id) where claimed_at is null and revoked_at is null;
create table cp_private.staff_revocations (
  user_id uuid primary key references cp_private.actors(user_id),
  revoked_by uuid not null references cp_private.team_admins(user_id),
  revoked_at timestamptz not null default clock_timestamp()
);
alter table cp_private.team_admins enable row level security;
alter table cp_private.team_invites enable row level security;
alter table cp_private.staff_revocations enable row level security;
revoke all on cp_private.team_admins,cp_private.team_invites,cp_private.staff_revocations from public,anon,authenticated;

create function cp_private.admin_role() returns text
language sql stable set search_path='' as $$
  select a.role from cp_private.team_admins a join auth.users u on u.id=a.user_id
  where a.user_id=auth.uid() and a.active and u.email_confirmed_at is not null and u.is_anonymous is not true
$$;

create function cp_private.require_tata_admin() returns void
language plpgsql stable set search_path='' as $$
begin
  if cp_private.admin_role() is distinct from 'tata_admin' then
    raise exception 'Administrateur TATA GOLDEN requis' using errcode='42501';
  end if;
end $$;

create function public.cp_my_admin() returns jsonb
language sql stable security definer set search_path='' as $$
  select jsonb_build_object('role', r) from cp_private.admin_role() r where r is not null
$$;

create function public.cp_admin_health() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if cp_private.admin_role() is null then raise exception 'Administrateur requis' using errcode='42501'; end if;
  return jsonb_build_object('status','ok','schema_version','202612160003');
end $$;

create function public.cp_admin_team() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform cp_private.require_tata_admin();
  return jsonb_build_object(
    'sites',coalesce((select jsonb_agg(to_jsonb(s) order by s.name,s.id) from cp_private.sites s),'[]'::jsonb),
    'operators',coalesce((select jsonb_agg(to_jsonb(a) order by a.operator_id) from cp_private.actors a),'[]'::jsonb),
    'invites',coalesce((select jsonb_agg(to_jsonb(i)-'token_hash'-'created_by'-'claimed_by'-'revoked_by' order by i.created_at desc,i.id)
      from (select * from cp_private.team_invites order by created_at desc,id limit 200) i),'[]'::jsonb)
  );
end $$;

create function public.cp_admin_add_site(p_name text,p_kind text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s cp_private.sites;
begin
  perform cp_private.require_tata_admin();
  if p_name is null or char_length(btrim(p_name)) not between 1 and 100 or p_name ~ '[[:cntrl:]]'
     or p_kind is null or p_kind not in ('agency','depot') then
    raise exception 'Nom de bureau ou type invalide' using errcode='22023';
  end if;
  -- Serialize admin additions so retries do not create duplicate offices.
  perform pg_advisory_xact_lock(707301);
  if exists(select from cp_private.sites where lower(btrim(name))=lower(btrim(p_name)) and kind=p_kind and active) then
    raise exception 'Bureau déjà créé' using errcode='23505';
  end if;
  insert into cp_private.sites(name,kind) values(btrim(p_name),p_kind) returning * into s;
  return to_jsonb(s);
end $$;

create function public.cp_admin_invite(p_email text,p_operator_id text,p_role text,p_site_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare target_email text:=lower(btrim(p_email)); matricule text:=upper(btrim(p_operator_id));
  secret text; i cp_private.team_invites;
begin
  perform cp_private.require_tata_admin();
  if target_email is null or char_length(target_email)>254 or target_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or
     matricule is null or matricule !~ '^(TG|TR|DP)-([0-9]{4}|[1-9][0-9]{4,7})$' or substring(matricule from 4)='0000' or
     p_role is null or not (
       (p_role='agency' and left(matricule,3)='TG-') or
       (p_role='carrier' and left(matricule,3)='TR-') or
       (p_role='depot' and left(matricule,3)='DP-')
     ) or not exists(select from cp_private.sites s where s.id=p_site_id and s.active and
             s.kind=case when p_role='depot' then 'depot' else 'agency' end)
  then raise exception 'Adresse, matricule ou bureau invalide' using errcode='22023'; end if;
  if exists(select from cp_private.actors a join auth.users u on u.id=a.user_id where a.operator_id=matricule or lower(btrim(u.email))=target_email)
     or exists(select from cp_private.team_admins a join auth.users u on u.id=a.user_id where lower(btrim(u.email))=target_email)
     or exists(select from cp_private.agency_invitations l where l.email=target_email or l.operator_id=matricule) then
    raise exception 'Une affectation existe déjà pour cette adresse ou ce matricule' using errcode='23505';
  end if;
  update cp_private.team_invites set revoked_by=auth.uid(),revoked_at=clock_timestamp()
   where claimed_at is null and revoked_at is null and expires_at<=clock_timestamp()
     and (email=target_email or operator_id=matricule);
  secret:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  insert into cp_private.team_invites(email,operator_id,role,site_id,token_hash,created_by)
   values(target_email,matricule,p_role,p_site_id,sha256(convert_to(secret,'UTF8')),auth.uid()) returning * into i;
  return jsonb_build_object('id',i.id,'token',secret,'expires_at',i.expires_at);
end $$;

create function public.cp_claim_invite(p_token text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); expected_email text; i cp_private.team_invites;
begin
  if u is null or p_token is null or p_token !~ '^[a-f0-9]{64}$' then
    raise exception 'Invitation invalide' using errcode='42501';
  end if;
  select lower(btrim(a.email)) into expected_email from auth.users a
   where a.id=u and a.email_confirmed_at is not null and a.is_anonymous is not true for update;
  if not found or expected_email is null
     or exists(select from cp_private.team_admins a where a.user_id=u)
     or exists(select from cp_private.actors a where a.user_id=u)
  then raise exception 'Invitation invalide' using errcode='42501'; end if;
  select t.* into i from cp_private.team_invites t
   join cp_private.sites s on s.id=t.site_id and s.active
   where t.token_hash=sha256(convert_to(p_token,'UTF8')) and t.email=expected_email
     and t.revoked_at is null and t.claimed_at is null and t.expires_at>clock_timestamp()
     and s.kind=case when t.role='depot' then 'depot' else 'agency' end
   for update of t;
  if not found then raise exception 'Invitation invalide' using errcode='42501'; end if;
  insert into cp_private.actors(user_id,operator_id,role,site_id) values(u,i.operator_id,i.role,i.site_id);
  update cp_private.team_invites set claimed_by=u,claimed_at=clock_timestamp() where id=i.id;
  return jsonb_build_object('user_id',u,'operator_id',i.operator_id,'role',i.role,'site_id',i.site_id);
end $$;

create function public.cp_admin_revoke(p_invite_id uuid default null,p_user_id uuid default null) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  perform cp_private.require_tata_admin();
  if (p_invite_id is null)=(p_user_id is null) then raise exception 'Cible invalide' using errcode='22023'; end if;
  if p_invite_id is not null then
    update cp_private.team_invites set revoked_by=auth.uid(),revoked_at=clock_timestamp()
     where id=p_invite_id and claimed_at is null and revoked_at is null;
    return found;
  end if;
  if exists(select from cp_private.team_admins a where a.user_id=p_user_id) then
    raise exception 'Le rôle administrateur est géré séparément' using errcode='42501';
  end if;
  update cp_private.actors set active=false where user_id=p_user_id and active;
  if not found then return false; end if;
  insert into cp_private.staff_revocations(user_id,revoked_by) values (p_user_id,auth.uid());
  return true;
end $$;

revoke all on function cp_private.admin_role(),cp_private.require_tata_admin() from public,anon,authenticated;
revoke all on function public.cp_my_admin(),public.cp_admin_health(),public.cp_admin_team(),public.cp_admin_add_site(text,text),
   public.cp_admin_invite(text,text,text,uuid),public.cp_claim_invite(text),public.cp_admin_revoke(uuid,uuid)
   from public,anon,authenticated;
grant execute on function public.cp_my_admin(),public.cp_admin_health(),public.cp_admin_team(),public.cp_admin_add_site(text,text),
   public.cp_admin_invite(text,text,text,uuid),public.cp_claim_invite(text),public.cp_admin_revoke(uuid,uuid)
   to authenticated;
commit;
