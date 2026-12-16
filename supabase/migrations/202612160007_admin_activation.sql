begin;
create table cp_private.admin_bootstrap (
  email text primary key check(email=lower(btrim(email))),
  role text not null check(role in ('dev_admin','tata_admin')),
  claimed_by uuid references auth.users(id),
  claimed_at timestamptz,
  check((claimed_by is null)=(claimed_at is null))
);
alter table cp_private.admin_bootstrap enable row level security;
revoke all on cp_private.admin_bootstrap from public,anon,authenticated;

create function public.cp_activate_my_admin() returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); entry cp_private.admin_bootstrap;
begin
  if u is null then return false; end if;
  select i.* into entry from cp_private.admin_bootstrap i
    join auth.users a on a.id=u and lower(btrim(a.email))=i.email
      and a.email_confirmed_at is not null and a.is_anonymous is not true
    where i.claimed_by is null for update of i;
  if not found or exists(select from cp_private.team_admins where user_id=u) then return false; end if;
  insert into cp_private.team_admins(user_id,role) values(u,entry.role);
  update cp_private.admin_bootstrap set claimed_by=u,claimed_at=clock_timestamp() where email=entry.email;
  return true;
end $$;
revoke all on function public.cp_activate_my_admin() from public,anon,authenticated;
grant execute on function public.cp_activate_my_admin() to authenticated;
commit;
