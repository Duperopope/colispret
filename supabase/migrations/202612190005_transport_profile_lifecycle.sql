begin;
alter table cp_private.transport_profiles add column active boolean not null default true;

create function cp_private.transport_profile_json(p cp_private.transport_profiles, admin_view boolean) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('id',p.id,'first_name',p.first_name,'last_name',p.last_name,'company',p.company,
  'active',p.active,'phone',case when admin_view then p.phone end,'carrier_user_id',p.carrier_user_id,
  'vehicles',coalesce((select jsonb_agg(jsonb_build_object('id',v.id,'identifier',v.identifier,'label',v.label)
     order by v.identifier,v.id) from cp_private.transport_vehicles v where v.profile_id=p.id),'[]'::jsonb))
$$;

create or replace function cp_private.transport_directory(site uuid, admin_view boolean) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object(
   'carriers',coalesce((select jsonb_agg(jsonb_build_object('user_id',user_id,'operator_id',operator_id,'site_id',site_id)
       order by operator_id) from cp_private.actors where role='carrier' and active and site_id=site),'[]'::jsonb),
   'profiles',coalesce((select jsonb_agg(cp_private.transport_profile_json(p,admin_view) order by p.last_name,p.first_name,p.id)
       from cp_private.transport_profiles p where p.site_id=site and p.active),'[]'::jsonb))
$$;

create or replace function public.cp_transport_directory(p_site_id uuid) returns jsonb
language sql security definer set search_path='' as $$
 select cp_private.transport_directory(s.site_id,true)||jsonb_build_object('archived_profiles',coalesce((
  select jsonb_agg(cp_private.transport_profile_json(p,true) order by p.last_name,p.first_name,p.id)
   from cp_private.transport_profiles p where p.site_id=s.site_id and not p.active),'[]'::jsonb))
 from (select cp_private.transport_site(p_site_id) as site_id) s
$$;

-- Dispatch chooses from active profiles. Apply the same rule for all parcel writers.
create function cp_private.reject_archived_assignment() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.transport_profile_id is null then return new; end if;
 if tg_op='UPDATE' and new.transport_profile_id is not distinct from old.transport_profile_id then return new; end if;
 perform 1 from cp_private.transport_profiles p where p.id=new.transport_profile_id and p.site_id=new.origin_site_id and p.active for share;
 if not found then raise exception 'profile_unavailable' using errcode='22023'; end if;
 return new;
end $$;
create trigger cp_reject_archived_assignment before insert or update of transport_profile_id on cp_private.parcels
 for each row execute function cp_private.reject_archived_assignment();

create function public.cp_admin_transport_profile_lifecycle(p_profile_id uuid,p_site_id uuid,p_action text,p_expected_active boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p cp_private.transport_profiles;
begin
 perform cp_private.transport_site(p_site_id);
 if current_setting('transaction_isolation') <> 'read committed' then
  raise exception 'CP_TRANSPORT_STALE' using errcode='40001'; end if;
 if p_expected_active is null or p_action is null or p_action not in ('archive','restore','delete_unused') then
  raise exception 'transport_invalid' using errcode='22023'; end if;
 select * into p from cp_private.transport_profiles where id=p_profile_id and site_id=p_site_id for update;
 if not found then raise exception 'profile_unavailable' using errcode='22023'; end if;
 if p.active is distinct from p_expected_active then raise exception 'CP_TRANSPORT_STALE' using errcode='40001'; end if;
 if p_action='delete_unused' then
  if p.carrier_user_id is not null or exists(select from cp_private.parcels x where x.transport_profile_id=p.id) then
   raise exception 'CP_TRANSPORT_LINKED' using errcode='55000'; end if;
  delete from cp_private.transport_vehicles where profile_id=p.id and site_id=p.site_id;
  delete from cp_private.transport_profiles where id=p.id and site_id=p.site_id;
 elsif p_action='archive' then
  if not p.active then raise exception 'CP_TRANSPORT_STALE' using errcode='40001'; end if;
  if exists(select from cp_private.parcels x where x.transport_profile_id=p.id and x.stage<7) then
   raise exception 'CP_TRANSPORT_IN_USE' using errcode='55000'; end if;
  update cp_private.transport_profiles set active=false where id=p.id and site_id=p.site_id;
 else
  if p.active then raise exception 'CP_TRANSPORT_STALE' using errcode='40001'; end if;
  update cp_private.transport_profiles set active=true where id=p.id and site_id=p.site_id;
 end if;
 insert into cp_private.admin_audit(actor_id,resource,action,target_id,details)
 values(auth.uid(),'transport_profiles',p_action,p.id,jsonb_build_object('site_id',p.site_id));
 return jsonb_build_object('id',p.id,'action',p_action);
end $$;

revoke all on function cp_private.transport_profile_json(cp_private.transport_profiles,boolean),cp_private.reject_archived_assignment(),
 public.cp_admin_transport_profile_lifecycle(uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.cp_admin_transport_profile_lifecycle(uuid,uuid,text,boolean) to authenticated;
commit;
