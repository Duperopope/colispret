begin;
create table cp_private.admin_invites (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  email text not null check (email=lower(btrim(email))),
  token_hash bytea not null unique,
  created_by uuid not null references cp_private.team_admins(user_id),
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp()+interval '72 hours'),
  claimed_by uuid references cp_private.team_admins(user_id),
  claimed_at timestamptz,
  revoked_at timestamptz,
  check((claimed_by is null)=(claimed_at is null))
);
create unique index cp_pending_admin_invite on cp_private.admin_invites(email) where claimed_at is null and revoked_at is null;
create table cp_private.admin_audit(
  id bigint generated always as identity primary key,
  at timestamptz not null default clock_timestamp(),
  actor_id uuid,
  resource text not null,
  action text not null,
  target_id uuid not null,
  details jsonb not null
);
alter table cp_private.admin_invites enable row level security;
alter table cp_private.admin_audit enable row level security;
revoke all on cp_private.admin_invites,cp_private.admin_audit from public,anon,authenticated;

create function cp_private.audit_admin_change() returns trigger
language plpgsql set search_path='' as $$
declare a jsonb:=to_jsonb(new); b jsonb:=to_jsonb(old); target uuid;
begin
  if tg_op='UPDATE' and a=b then return new; end if;
  target:=coalesce(a->>'id',a->>'user_id')::uuid;
  insert into cp_private.admin_audit(actor_id,resource,action,target_id,details)
   values(auth.uid(),tg_table_name,lower(tg_op),target,
     jsonb_strip_nulls(jsonb_build_object(
       'role',a->'role','site_id',a->'site_id','operator_id',a->'operator_id','active',a->'active',
       'previous_role',b->'role','previous_site_id',b->'site_id','previous_active',b->'active',
       'claimed',a->'claimed_at' is distinct from b->'claimed_at',
       'revoked',a->'revoked_at' is distinct from b->'revoked_at')));
  return new;
end $$;
create trigger cp_audit_team_admins after insert or update on cp_private.team_admins for each row execute function cp_private.audit_admin_change();
create trigger cp_audit_team_invites after insert or update on cp_private.team_invites for each row execute function cp_private.audit_admin_change();
create trigger cp_audit_admin_invites after insert or update on cp_private.admin_invites for each row execute function cp_private.audit_admin_change();
create trigger cp_audit_actors after insert or update on cp_private.actors for each row execute function cp_private.audit_admin_change();
create trigger cp_audit_sites after insert or update on cp_private.sites for each row execute function cp_private.audit_admin_change();

create or replace function cp_private.require_tata_admin() returns void
language plpgsql stable set search_path='' as $$
begin
  if coalesce(cp_private.admin_role(),'') not in ('tata_admin','dev_admin') then
    raise exception 'Administrateur requis' using errcode='42501';
  end if;
end $$;

create function cp_private.require_dev_admin() returns void
language plpgsql stable set search_path='' as $$
begin
  if cp_private.admin_role() is distinct from 'dev_admin' then
    raise exception 'Administrateur propriétaire requis' using errcode='42501';
  end if;
end $$;

create or replace function public.cp_admin_health() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  perform cp_private.require_tata_admin();
  return jsonb_build_object('status','ok','schema_version','202612160008');
end $$;

create or replace function public.cp_admin_team() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare owner_admin boolean;
begin
  perform cp_private.require_tata_admin();
  owner_admin:=cp_private.admin_role()='dev_admin';
  return jsonb_build_object(
    'sites',coalesce((select jsonb_agg(to_jsonb(s) order by s.name,s.id) from cp_private.sites s),'[]'::jsonb),
    'operators',coalesce((select jsonb_agg(to_jsonb(a)||jsonb_build_object('protected',
       exists(select from cp_private.team_admins t where t.user_id=a.user_id and (t.role='dev_admin' or t.active)),
       'email',u.email) order by a.operator_id) from cp_private.actors a join auth.users u on u.id=a.user_id),'[]'::jsonb),
    'invites',coalesce((select jsonb_agg(to_jsonb(i)-'token_hash'-'created_by'-'claimed_by'-'revoked_by' order by i.created_at desc,i.id)
      from (select * from cp_private.team_invites order by created_at desc,id limit 200) i),'[]'::jsonb),
    'admins',case when owner_admin then coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('email',u.email) order by t.role,u.email)
      from cp_private.team_admins t join auth.users u on u.id=t.user_id),'[]'::jsonb) else '[]'::jsonb end,
    'admin_invites',case when owner_admin then coalesce((select jsonb_agg(to_jsonb(i)-'token_hash'-'created_by'-'claimed_by' order by i.created_at desc,i.id)
      from (select * from cp_private.admin_invites order by created_at desc,id limit 200) i),'[]'::jsonb) else '[]'::jsonb end,
    'audit',coalesce((select jsonb_agg(to_jsonb(l) order by l.id desc)
      from (select * from cp_private.admin_audit order by id desc limit 50) l),'[]'::jsonb)
  );
end $$;

create function public.cp_admin_invite_owner(p_email text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare target_email text:=lower(btrim(p_email)); token text; i cp_private.admin_invites;
begin
  perform cp_private.require_dev_admin();
  if target_email is null or char_length(target_email)>254 or target_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'Adresse invalide' using errcode='22023';
  end if;
  if exists(select from cp_private.team_admins a join auth.users u on u.id=a.user_id where a.active and lower(btrim(u.email))=target_email)
     or exists(select from cp_private.admin_bootstrap a where a.email=target_email) then
    raise exception 'Administrateur déjà enregistré' using errcode='23505';
  end if;
  update cp_private.admin_invites set revoked_at=clock_timestamp()
   where claimed_at is null and revoked_at is null and expires_at<=clock_timestamp() and email=target_email;
  token:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  insert into cp_private.admin_invites(email,token_hash,created_by)
   values(target_email,sha256(convert_to(token,'UTF8')),auth.uid()) returning * into i;
  return jsonb_build_object('id',i.id,'token',token,'expires_at',i.expires_at);
end $$;

alter function public.cp_claim_invite(text) set schema cp_private;
revoke all on function cp_private.cp_claim_invite(text) from public,anon,authenticated;
create function public.cp_claim_invite(p_token text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); mailbox text; h bytea; i cp_private.admin_invites;
begin
  if u is null or p_token is null or p_token !~ '^[a-f0-9]{64}$' then
    raise exception 'Invitation invalide' using errcode='42501';
  end if;
  h:=sha256(convert_to(p_token,'UTF8'));
  if not exists(select from cp_private.admin_invites where token_hash=h) then
    return cp_private.cp_claim_invite(p_token);
  end if;
  select lower(btrim(a.email)) into mailbox from auth.users a
   where a.id=u and a.email_confirmed_at is not null and a.is_anonymous is not true for update;
  if not found or mailbox is null then raise exception 'Invitation invalide' using errcode='42501'; end if;
  select * into i from cp_private.admin_invites x where x.token_hash=h and x.email=mailbox
    and x.expires_at>clock_timestamp() and x.revoked_at is null and x.claimed_at is null for update;
  if not found then raise exception 'Invitation invalide' using errcode='42501'; end if;
  insert into cp_private.team_admins(user_id,role) values(u,'tata_admin')
    on conflict(user_id) do update set active=true where cp_private.team_admins.role='tata_admin' and not cp_private.team_admins.active;
  if not found then raise exception 'Invitation invalide' using errcode='42501'; end if;
  update cp_private.admin_invites set claimed_by=u,claimed_at=clock_timestamp() where id=i.id;
  return jsonb_build_object('user_id',u,'role','tata_admin');
end $$;

create function public.cp_admin_revoke_owner(p_user_id uuid default null,p_invite_id uuid default null) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  perform cp_private.require_dev_admin();
  if (p_user_id is null)=(p_invite_id is null) then raise exception 'Cible invalide' using errcode='22023'; end if;
  if p_invite_id is not null then
    update cp_private.admin_invites set revoked_at=clock_timestamp()
     where id=p_invite_id and claimed_at is null and revoked_at is null;
    return found;
  end if;
  -- Owner accounts cannot be disabled by an app administrator. Thus an active
  -- owner survives every API revocation, including concurrent requests.
  if p_user_id=auth.uid() or exists(select from cp_private.team_admins where user_id=p_user_id and role='dev_admin') then
    raise exception 'Impossible de retirer l’accès propriétaire' using errcode='42501';
  end if;
  update cp_private.team_admins set active=false where user_id=p_user_id and role='tata_admin' and active;
  return found;
end $$;

create function public.cp_admin_update_operator(p_user_id uuid,p_operator_id text,p_role text,p_site_id uuid,p_active boolean) returns boolean
language plpgsql security definer set search_path='' as $$
declare matricule text:=upper(btrim(p_operator_id)); old_actor cp_private.actors;
begin
  perform cp_private.require_tata_admin();
  if p_user_id=auth.uid() or exists(select from cp_private.team_admins t where t.user_id=p_user_id and (t.role='dev_admin' or t.active)) then
    raise exception 'Ce compte administrateur est protégé' using errcode='42501';
  end if;
  if matricule is null or matricule !~ '^(TG|TR|DP)-([0-9]{4}|[1-9][0-9]{4,7})$' or substring(matricule from 4)='0000' or
     p_active is null or p_role is null or not (
       (p_role='agency' and left(matricule,3)='TG-') or
       (p_role='carrier' and left(matricule,3)='TR-') or
       (p_role='depot' and left(matricule,3)='DP-')
     ) or not exists(select from cp_private.sites s where s.id=p_site_id and s.active and
             s.kind=case when p_role='depot' then 'depot' else 'agency' end)
  then raise exception 'Matricule, fonction ou bureau invalide' using errcode='22023'; end if;
  select * into old_actor from cp_private.actors where user_id=p_user_id for update;
  if not found then return false; end if;
  if (old_actor.role is distinct from p_role or old_actor.site_id is distinct from p_site_id) and
      exists(select from cp_private.parcels p where p.carrier_user_id=p_user_id and p.stage<7) then
    raise exception 'Ce transporteur a des colis non livrés' using errcode='55000';
  end if;
  if exists(select from cp_private.team_invites i where i.operator_id=matricule
      and i.expires_at>clock_timestamp() and i.revoked_at is null and i.claimed_at is null) or
     exists(select from cp_private.agency_invitations i where i.operator_id=matricule and i.claimed_by is null) then
    raise exception 'Matricule réservé par une invitation' using errcode='23505';
  end if;
  update cp_private.actors set operator_id=matricule,role=p_role,site_id=p_site_id,active=p_active where user_id=p_user_id;
  return true;
end $$;

create or replace function public.cp_admin_revoke(p_invite_id uuid default null,p_user_id uuid default null) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  perform cp_private.require_tata_admin();
  if (p_invite_id is null)=(p_user_id is null) then raise exception 'Cible invalide' using errcode='22023'; end if;
  if p_invite_id is not null then
    update cp_private.team_invites set revoked_by=auth.uid(),revoked_at=clock_timestamp()
     where id=p_invite_id and claimed_at is null and revoked_at is null;
    return found;
  end if;
  if p_user_id=auth.uid() or exists(select from cp_private.team_admins a where a.user_id=p_user_id and (a.role='dev_admin' or a.active)) then
    raise exception 'Le rôle administrateur est géré séparément' using errcode='42501';
  end if;
  update cp_private.actors set active=false where user_id=p_user_id and active;
  if not found then return false; end if;
  insert into cp_private.staff_revocations(user_id,revoked_by) values (p_user_id,auth.uid())
    on conflict(user_id) do update set revoked_by=excluded.revoked_by, revoked_at=excluded.revoked_at;
  return true;
end $$;

revoke all on function cp_private.audit_admin_change(),cp_private.require_dev_admin() from public,anon,authenticated;
revoke all on function public.cp_claim_invite(text),public.cp_admin_invite_owner(text),
   public.cp_admin_revoke_owner(uuid,uuid),public.cp_admin_update_operator(uuid,text,text,uuid,boolean)
   from public,anon,authenticated;
grant execute on function public.cp_claim_invite(text),public.cp_admin_invite_owner(text),
   public.cp_admin_revoke_owner(uuid,uuid),public.cp_admin_update_operator(uuid,text,text,uuid,boolean)
   to authenticated;
commit;
