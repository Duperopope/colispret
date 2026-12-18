begin;
-- Same admin boundary as cp_admin_set_site_active. This is informational only:
-- the write RPC still checks every dependency under its existing locks.
create function public.cp_admin_site_retirement_preview(p_site_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare s cp_private.sites;
begin
 perform cp_private.require_tata_admin();
 select * into s from cp_private.sites where id=p_site_id;
 if not found then raise exception 'CP_SITE_NOT_FOUND' using errcode='22023'; end if;
 return jsonb_build_object('active',s.active,
  'parcels',coalesce((select jsonb_agg(to_jsonb(g) order by g.stage) from (
   select p.stage,cp_private.status(p.stage) as status,count(*) as total,
    count(*) filter(where p.origin_site_id=s.id and p.depot_site_id<>s.id) as departure,
    count(*) filter(where p.depot_site_id=s.id and p.origin_site_id<>s.id) as arrival,
    count(*) filter(where p.origin_site_id=s.id and p.depot_site_id=s.id) as both
   from cp_private.parcels p where p.stage<7 and (p.origin_site_id=s.id or p.depot_site_id=s.id)
   group by p.stage
  ) g),'[]'::jsonb),
  'accounts',(select count(*) from cp_private.actors a where a.site_id=s.id and a.active),
  'pending_invites',(select count(*) from cp_private.team_invites i where i.site_id=s.id and i.claimed_at is null and i.revoked_at is null and i.expires_at>statement_timestamp())
   +(select count(*) from cp_private.agency_invitations i where i.site_id=s.id and i.claimed_at is null),
  'linked_transport',(select count(*) from cp_private.transport_profiles p where p.site_id=s.id and p.carrier_user_id is not null));
end $$;
revoke all on function public.cp_admin_site_retirement_preview(uuid) from public,anon,authenticated;
grant execute on function public.cp_admin_site_retirement_preview(uuid) to authenticated;
commit;
