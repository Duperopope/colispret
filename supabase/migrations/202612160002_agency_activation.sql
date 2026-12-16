begin;
create table cp_private.agency_invitations (
  email text primary key check (email=lower(btrim(email))),
  site_id uuid not null references cp_private.sites(id),
  operator_id text not null unique check (operator_id ~ '^TG-[0-9]{4,8}$' and operator_id !~ '^TG-0+$'),
  claimed_by uuid references auth.users(id),
  claimed_at timestamptz,
  check ((claimed_by is null)=(claimed_at is null))
);
alter table cp_private.agency_invitations enable row level security;
revoke all on cp_private.agency_invitations from public,anon,authenticated;

create function public.cp_activate_my_agency() returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); matched cp_private.agency_invitations;
begin
  if u is null then return false; end if;
  select i.* into matched
    from cp_private.agency_invitations i
    join cp_private.sites s on s.id=i.site_id and s.kind='agency' and s.active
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

revoke all on function public.cp_activate_my_agency() from public,anon,authenticated;
grant execute on function public.cp_activate_my_agency() to authenticated;
commit;
