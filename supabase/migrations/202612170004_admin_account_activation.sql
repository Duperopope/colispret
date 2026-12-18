-- Owner-approved admin invitations bound to one existing, verified login.
-- Older token invitations are not converted or broadened.
begin;
alter table cp_private.admin_invites
 add column target_user_id uuid references auth.users(id),
 alter column token_hash drop not null,
 add constraint cp_admin_invite_exactly_one_mode check ((target_user_id is null)<>(token_hash is null));

create function public.cp_admin_invite_owner_account(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare mailbox text; i cp_private.admin_invites;
begin
 perform cp_private.require_dev_admin();
 select lower(btrim(u.email)) into mailbox from auth.users u
 where u.id=p_user_id and u.email_confirmed_at is not null and u.is_anonymous is false and u.deleted_at is null
  and (u.banned_until is null or u.banned_until<=clock_timestamp()) for update;
 if not found or nullif(mailbox,'') is null
  or not exists(select from cp_private.actors a where a.user_id=p_user_id and a.active)
  or exists(select from auth.users u where u.id<>p_user_id and lower(btrim(u.email))=mailbox)
 then raise exception 'Compte opérateur actif et adresse confirmée requis' using errcode='22023'; end if;
 if exists(select from cp_private.team_admins a join auth.users u on u.id=a.user_id where (a.role='dev_admin' or a.active) and (a.user_id=p_user_id or lower(btrim(u.email))=mailbox))
  or exists(select from cp_private.admin_bootstrap a where a.email=mailbox)
 then raise exception 'Administrateur déjà enregistré' using errcode='23505'; end if;
 update cp_private.admin_invites set revoked_at=clock_timestamp()
  where email=mailbox and claimed_at is null and revoked_at is null and expires_at<=clock_timestamp();
 insert into cp_private.admin_invites(email,target_user_id,created_by) values(mailbox,p_user_id,auth.uid()) returning * into i;
 return jsonb_build_object('id',i.id,'email',i.email,'expires_at',i.expires_at);
end $$;

create function public.cp_activate_my_admin_invite() returns boolean
language plpgsql security definer set search_path='' as $$
declare uid uuid:=auth.uid(); mailbox text; i cp_private.admin_invites;
begin
 if uid is null or not cp_private.session_ready() then return false; end if;
 if not exists(select from cp_private.admin_invites x where x.target_user_id=uid and x.expires_at>clock_timestamp() and x.revoked_at is null and x.claimed_at is null) then return false; end if;
 select lower(btrim(u.email)) into mailbox from auth.users u
 where u.id=uid and u.email_confirmed_at is not null and u.is_anonymous is false and u.deleted_at is null
  and (u.banned_until is null or u.banned_until<=clock_timestamp()) for update;
 if not found or nullif(mailbox,'') is null or lower(btrim(auth.jwt()->>'email')) is distinct from mailbox
  or not exists(select from cp_private.actors a where a.user_id=uid and a.active for share)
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

revoke all on function public.cp_admin_invite_owner_account(uuid),public.cp_activate_my_admin_invite() from public,anon,authenticated;
grant execute on function public.cp_admin_invite_owner_account(uuid),public.cp_activate_my_admin_invite() to authenticated;
commit;
