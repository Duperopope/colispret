-- Optional operator onboarding at sign-in. No backfill, account creation,
-- administrator grant, or change to the manual invitation-code path.
-- Keep Auth email confirmation enabled. Apply before serving the new client.
begin;
create function public.cp_activate_my_team() returns boolean
language plpgsql security definer set search_path='' as $$
declare
  u uuid:=auth.uid();
  mailbox text;
  invitation cp_private.team_invites;
begin
  if u is null then return false; end if;
  -- Same user lock as the code path. Never accept role, address, site or
  -- operator id from the browser, including user-editable metadata.
  select lower(btrim(a.email)) into mailbox from auth.users a
  where a.id=u and a.email_confirmed_at is not null
    and a.confirmation_sent_at is not null and a.confirmation_sent_at<=a.email_confirmed_at
    and a.is_anonymous is false and a.is_sso_user is not true
    and a.deleted_at is null and (a.banned_until is null or a.banned_until<=clock_timestamp())
  for update;
  if not found or nullif(mailbox,'') is null
    or lower(btrim(auth.jwt()->>'email')) is distinct from mailbox
    or not cp_private.session_ready()
    or exists(select from auth.users other where other.id<>u and lower(btrim(other.email))=mailbox)
    or exists(select from cp_private.actors where user_id=u)
    or exists(select from cp_private.team_admins where user_id=u)
    or exists(select from cp_private.admin_bootstrap where email=mailbox)
    or exists(select from cp_private.admin_invites where email=mailbox
              and claimed_at is null and revoked_at is null and expires_at>clock_timestamp())
  then return false; end if;

  -- Unique partial indexes cp_pending_invite_email and
  -- cp_pending_invite_operator permit at most one outstanding match.
  select t.* into invitation from cp_private.team_invites t
    join cp_private.team_admins issuer on issuer.user_id=t.created_by and issuer.active
    join cp_private.sites s on s.id=t.site_id and s.active
  where t.email=mailbox and t.claimed_at is null and t.revoked_at is null
    and t.expires_at>clock_timestamp() and t.role in ('agency','carrier','depot')
    and s.kind in ('both',case when t.role='depot' then 'depot' else 'agency' end)
  for update of t for share of s,issuer;
  if not found or invitation.expires_at<=clock_timestamp()
    or exists(select from cp_private.agency_invitations
              where email=mailbox or operator_id=invitation.operator_id)
  then return false; end if;

  -- Never overwrite a suspended account or recycle a matricule. The
  -- claim update fires the existing name-copy and administration audit triggers.
  insert into cp_private.actors(user_id,operator_id,role,site_id)
    values(u,invitation.operator_id,invitation.role,invitation.site_id)
    on conflict do nothing;
  if not found then return false; end if;
  update cp_private.team_invites set claimed_by=u,claimed_at=clock_timestamp()
    where id=invitation.id and claimed_at is null and revoked_at is null and expires_at>clock_timestamp();
  if not found then raise exception 'Invitation indisponible' using errcode='42501'; end if;
  return true;
end $$;
revoke all on function public.cp_activate_my_team() from public,anon,authenticated;
grant execute on function public.cp_activate_my_team() to authenticated;
commit;
