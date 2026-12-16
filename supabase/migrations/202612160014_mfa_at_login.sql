begin;

-- Keep the existing stricter rule for privileged administration. In addition,
-- an enrolled operator (including the owner acting as an agency) must step up
-- before obtaining any role-scoped business data.
create function cp_private.session_ready() returns boolean
language sql stable set search_path='' as $$
  select auth.uid() is not null and (
    coalesce(auth.jwt()->>'aal','')='aal2'
    or not exists (
      select 1 from auth.mfa_factors f where f.user_id=auth.uid() and f.status='verified'
    )
  )
$$;
revoke all on function cp_private.session_ready() from public,anon,authenticated;

create or replace function cp_private.actor() returns cp_private.actors
language sql stable set search_path='' as $$
  select a.* from cp_private.actors a
  join cp_private.sites s on s.id=a.site_id and s.active
  where a.user_id=auth.uid() and a.active and cp_private.session_ready()
    and ((a.role in ('agency','carrier') and s.kind='agency') or (a.role='depot' and s.kind='depot'))
$$;

create or replace function cp_private.admin_role() returns text
language sql stable set search_path='' as $$
  select a.role from cp_private.team_admins a join auth.users u on u.id=a.user_id
  where a.user_id=auth.uid() and a.active and u.email_confirmed_at is not null
    and u.is_anonymous is not true and cp_private.session_ready()
$$;

commit;
