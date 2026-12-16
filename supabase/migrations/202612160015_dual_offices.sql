-- A bureau may serve departure, arrival or both. This does not grant any
-- second operator role, widen parcel scope or rewrite any existing site/parcel.
begin;
alter table cp_private.sites drop constraint sites_kind_check;
alter table cp_private.sites add constraint sites_kind_check check (kind in ('agency','depot','both'));

create or replace function cp_private.actor() returns cp_private.actors
language sql stable set search_path='' as $$
  select a.* from cp_private.actors a
  join cp_private.sites s on s.id=a.site_id and s.active
  where a.user_id=auth.uid() and a.active and cp_private.session_ready()
    and ((a.role in ('agency','carrier') and s.kind in ('agency','both')) or (a.role='depot' and s.kind in ('depot','both')))
$$;

create or replace function public.cp_dispatch_options() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a cp_private.actors:=cp_private.actor();
begin
  if a.user_id is null or a.role <> 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
  return jsonb_build_object(
    'depots',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name,id)
      from cp_private.sites where kind in ('depot','both') and active),'[]'::jsonb),
    'carriers',coalesce((select jsonb_agg(jsonb_build_object('user_id',user_id,'operator_id',operator_id,'site_id',site_id) order by operator_id)
      from cp_private.actors where role='carrier' and active and site_id=a.site_id),'[]'::jsonb)
  );
end $$;

create or replace function public.cp_create_parcel(p_data jsonb,p_depot_site_id uuid,p_carrier_user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels;
begin
  if a.user_id is null or a.role <> 'agency' then raise exception 'Compte agence requis' using errcode='42501'; end if;
  if not exists(select from cp_private.sites where id=p_depot_site_id and kind in ('depot','both') and active)
     or not exists(select from cp_private.actors where user_id=p_carrier_user_id and role='carrier' and active and site_id=a.site_id) then
    raise exception 'Affectation invalide' using errcode='22023';
  end if;
  insert into cp_private.parcels(creator_id,origin_site_id,depot_site_id,carrier_user_id,data)
    values(a.user_id,a.site_id,p_depot_site_id,p_carrier_user_id,cp_private.clean_parcel(p_data)) returning * into p;
  return cp_private.parcel_view(p,a.role);
end $$;

create or replace function public.cp_activate_my_agency() returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); matched cp_private.agency_invitations;
begin
  if u is null then return false; end if;
  select i.* into matched
    from cp_private.agency_invitations i
    join cp_private.sites s on s.id=i.site_id and s.kind in ('agency','both') and s.active
    join auth.users actor on actor.id=u and actor.email_confirmed_at is not null
      and actor.is_anonymous is not true and lower(btrim(actor.email))=i.email
    where i.claimed_by is null for update of i;
  if not found then return false; end if;
  if exists(select from cp_private.actors where user_id=u) then return false; end if;
  insert into cp_private.actors(user_id,operator_id,role,site_id)
    values(u,matched.operator_id,'agency',matched.site_id);
  update cp_private.agency_invitations set claimed_by=u,claimed_at=clock_timestamp()
    where email=matched.email;
  return true;
end $$;

create or replace function public.cp_admin_add_site(p_name text,p_kind text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s cp_private.sites;
begin
  perform cp_private.require_tata_admin();
  if p_name is null or char_length(btrim(p_name)) not between 1 and 100 or p_name ~ '[[:cntrl:]]'
     or p_kind is null or p_kind not in ('agency','depot','both') then
    raise exception 'Nom de bureau ou type invalide' using errcode='22023';
  end if;
  -- Serialize admin additions so retries do not create duplicate offices.
  perform pg_advisory_xact_lock(707301);
  if exists(select from cp_private.sites where lower(btrim(name))=lower(btrim(p_name)) and active and (kind=p_kind or kind='both' or p_kind='both')) then
    raise exception 'Bureau déjà créé' using errcode='23505';
  end if;
  insert into cp_private.sites(name,kind) values(btrim(p_name),p_kind) returning * into s;
  return to_jsonb(s);
end $$;

create or replace function public.cp_admin_invite(p_email text,p_operator_id text,p_role text,p_site_id uuid) returns jsonb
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
             s.kind in ('both',case when p_role='depot' then 'depot' else 'agency' end))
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

create or replace function cp_private.cp_claim_invite(p_token text) returns jsonb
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
     and s.kind in ('both',case when t.role='depot' then 'depot' else 'agency' end)
   for update of t;
  if not found then raise exception 'Invitation invalide' using errcode='42501'; end if;
  insert into cp_private.actors(user_id,operator_id,role,site_id) values(u,i.operator_id,i.role,i.site_id);
  update cp_private.team_invites set claimed_by=u,claimed_at=clock_timestamp() where id=i.id;
  return jsonb_build_object('user_id',u,'operator_id',i.operator_id,'role',i.role,'site_id',i.site_id);
end $$;

create or replace function public.cp_admin_update_operator(p_user_id uuid,p_operator_id text,p_role text,p_site_id uuid,p_active boolean) returns boolean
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
             s.kind in ('both',case when p_role='depot' then 'depot' else 'agency' end))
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

-- Explicit conversion retains the site UUID and every existing membership and parcel.
-- Same-name records are not auto-merged; the administrator must resolve ambiguity.
create function public.cp_admin_enable_dual_site(p_site_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s cp_private.sites;
begin
  perform cp_private.require_tata_admin();
  perform pg_advisory_xact_lock(707301);
  select * into s from cp_private.sites where id=p_site_id and active for update;
  if not found then raise exception 'Bureau actif introuvable' using errcode='22023'; end if;
  if s.kind='both' then return to_jsonb(s); end if;
  if exists(select from cp_private.sites other where other.id<>s.id and other.active
    and lower(btrim(other.name))=lower(btrim(s.name))) then
    raise exception 'Plusieurs bureaux actifs portent ce nom. Aucun bureau n’a été modifié.' using errcode='23505';
  end if;
  update cp_private.sites set kind='both' where id=s.id returning * into s;
  return to_jsonb(s);
end $$;

revoke all on function public.cp_admin_enable_dual_site(uuid) from public,anon,authenticated;
grant execute on function public.cp_admin_enable_dual_site(uuid) to authenticated;
commit;
