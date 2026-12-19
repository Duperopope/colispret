-- Keep one operational role for an existing login. Never mutate the Auth user.
create function cp_private.guard_existing_driver_scope() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.role is distinct from new.role and new.role<>'agency' and exists(
     select from cp_private.admin_invites i join auth.users u on u.id=old.user_id
     where i.claimed_at is null and i.revoked_at is null and i.expires_at>clock_timestamp()
      and (i.target_user_id=old.user_id or (i.target_user_id is null and i.email=lower(btrim(u.email))))) then
  raise exception 'CP_ACCOUNT_PENDING_ADMIN' using errcode='55000';
 end if;
 if (old.role,old.site_id) is distinct from (new.role,new.site_id)
    and exists(select from cp_private.transport_profiles p where p.carrier_user_id=old.user_id) then
  raise exception 'CP_ACCOUNT_FLEET_LINKED' using errcode='55000';
 end if;
 return new;
end $$;
create trigger cp_actor_scope_driver_guard before update of role,site_id on cp_private.actors
 for each row execute function cp_private.guard_existing_driver_scope();

-- An admin-only login can join the operational team as agency, but an
-- existing admin must never gain a separate driver or arrival role via an
-- old operator invitation. Serialize the actor-less bootstrap case by UID.
create function cp_private.guard_admin_operator_insert() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and new.role<>'agency' then
  perform 1 from auth.users where id=new.user_id for update;
  if exists(select from cp_private.team_admins where user_id=new.user_id and active) then
   raise exception 'CP_ADMIN_REQUIRES_AGENCY_ROLE' using errcode='42501';
  end if;
 end if;
 return new;
end $$;
create trigger cp_actor_existing_admin_guard before insert on cp_private.actors
 for each row execute function cp_private.guard_admin_operator_insert();

-- Grandfather existing rows; future activation cannot give admin power to a
-- conductor or arrival-only user while that person is in an operational role.
create function cp_private.guard_existing_admin_activation() returns trigger
language plpgsql security definer set search_path='' as $$
declare employee cp_private.actors;
begin
 -- Trusted DBA fixtures can represent pre-existing data. All public claim
 -- routes carry a non-null authenticated identity and use this guard.
 if auth.uid() is null or not new.active then return new; end if;
 if tg_op='UPDATE' and old.active then return new; end if;
 select * into employee from cp_private.actors where user_id=new.user_id for share;
 if not found then
  perform 1 from auth.users where id=new.user_id for update;
  select * into employee from cp_private.actors where user_id=new.user_id for share;
 end if;
 if employee.user_id is not null and (not employee.active or employee.role<>'agency') then
  raise exception 'CP_ADMIN_REQUIRES_AGENCY_ROLE' using errcode='42501';
 end if;
 return new;
end $$;
create trigger cp_admin_existing_role_guard before insert or update of active on cp_private.team_admins
 for each row execute function cp_private.guard_existing_admin_activation();

create function public.cp_admin_update_existing_operator(
 p_user_id uuid,p_operator_id text,p_role text,p_site_id uuid,p_active boolean,
 p_first_name text,p_last_name text,p_expected jsonb
) returns jsonb language plpgsql security definer set search_path='' as $$
declare a cp_private.actors; first text:=nullif(btrim(p_first_name),''); last text:=nullif(btrim(p_last_name),'');
begin
 perform cp_private.require_tata_admin();
 if p_user_id is null or jsonb_typeof(p_expected) is distinct from 'object' or pg_column_size(p_expected)>2000 then
  raise exception 'CP_ACCOUNT_STALE' using errcode='40001';
 end if;
 select * into a from cp_private.actors where user_id=p_user_id for update;
 if not found or p_expected is distinct from jsonb_build_object(
   'operator_id',a.operator_id,'role',a.role,'site_id',a.site_id,'active',a.active,
   'first_name',a.first_name,'last_name',a.last_name) then
  raise exception 'CP_ACCOUNT_STALE' using errcode='40001';
 end if;
 perform cp_private.require_tata_admin();
 if a.role='carrier' and (a.role is distinct from p_role or a.site_id is distinct from p_site_id or p_active is false)
    and exists(select from cp_private.parcels p where p.carrier_user_id=a.user_id and p.stage<7) then
  raise exception 'CP_ACCOUNT_OPEN_PARCELS' using errcode='55000';
 end if;
 if (first,last) is distinct from (a.first_name,a.last_name) then perform cp_private.validate_team_name(first,last); end if;
 if not public.cp_admin_update_operator(p_user_id,p_operator_id,p_role,p_site_id,p_active) then
  raise exception 'CP_ACCOUNT_STALE' using errcode='40001';
 end if;
 if (first,last) is distinct from (a.first_name,a.last_name) then
  update cp_private.actors set first_name=first,last_name=last where user_id=p_user_id returning * into a;
 else
  select * into a from cp_private.actors where user_id=p_user_id;
 end if;
 return to_jsonb(a);
end $$;

-- Existing verified-account admin invitations remain owner-only; they cannot
-- be created or activated while the account is a driver or arrival employee.
create or replace function public.cp_admin_invite_owner_account(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare mailbox text; i cp_private.admin_invites;
begin
 perform cp_private.require_dev_admin();
 select lower(btrim(u.email)) into mailbox from auth.users u
 where u.id=p_user_id and u.email_confirmed_at is not null and u.is_anonymous is false and u.deleted_at is null
  and (u.banned_until is null or u.banned_until<=clock_timestamp()) for update;
 if not found or nullif(mailbox,'') is null
  or not exists(select from cp_private.actors a where a.user_id=p_user_id and a.active and a.role='agency' for share)
  or exists(select from auth.users u where u.id<>p_user_id and lower(btrim(u.email))=mailbox)
 then raise exception 'Un employé de départ actif avec un courriel confirmé est requis.' using errcode='22023'; end if;
 if exists(select from cp_private.team_admins a join auth.users u on u.id=a.user_id where (a.role='dev_admin' or a.active) and (a.user_id=p_user_id or lower(btrim(u.email))=mailbox))
  or exists(select from cp_private.admin_bootstrap a where a.email=mailbox)
 then raise exception 'Administrateur déjà enregistré' using errcode='23505'; end if;
 update cp_private.admin_invites set revoked_at=clock_timestamp()
  where email=mailbox and claimed_at is null and revoked_at is null and expires_at<=clock_timestamp();
 insert into cp_private.admin_invites(email,target_user_id,created_by) values(mailbox,p_user_id,auth.uid()) returning * into i;
 return jsonb_build_object('id',i.id,'email',i.email,'expires_at',i.expires_at);
end $$;

create or replace function public.cp_activate_my_admin_invite() returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); mailbox text; i cp_private.admin_invites;
begin
 if uid is null or not cp_private.session_ready() then return false; end if;
 if not exists(select from cp_private.admin_invites x where x.target_user_id=uid and x.expires_at>clock_timestamp() and x.revoked_at is null and x.claimed_at is null) then return false; end if;
 select lower(btrim(u.email)) into mailbox from auth.users u
 where u.id=uid and u.email_confirmed_at is not null and u.is_anonymous is false and u.deleted_at is null
  and (u.banned_until is null or u.banned_until<=clock_timestamp()) for update;
 if not found or nullif(mailbox,'') is null or lower(btrim(auth.jwt()->>'email')) is distinct from mailbox
  or not exists(select from cp_private.actors a where a.user_id=uid and a.active and a.role='agency' for share)
  or exists(select from auth.users u where u.id<>uid and lower(btrim(u.email))=mailbox)
 then return false; end if;
 select x.* into i from cp_private.admin_invites x join cp_private.team_admins issuer on issuer.user_id=x.created_by and issuer.active and issuer.role='dev_admin'
 where x.target_user_id=uid and x.email=mailbox and x.expires_at>clock_timestamp() and x.revoked_at is null and x.claimed_at is null for update of x;
 if not found then return false; end if;
 insert into cp_private.team_admins(user_id,role) values(uid,'tata_admin')
   on conflict(user_id) do update set active=true where cp_private.team_admins.role='tata_admin' and not cp_private.team_admins.active;
 if not found then return false; end if;
 update cp_private.admin_invites set claimed_by=uid,claimed_at=clock_timestamp() where id=i.id;
 return true;
end $$;


revoke all on function cp_private.guard_existing_driver_scope(),cp_private.guard_existing_admin_activation(),cp_private.guard_admin_operator_insert(),
 public.cp_admin_update_existing_operator(uuid,text,text,uuid,boolean,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.cp_admin_update_existing_operator(uuid,text,text,uuid,boolean,text,text,jsonb) to authenticated;
