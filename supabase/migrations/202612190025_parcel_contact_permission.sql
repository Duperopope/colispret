-- An opt-in, office-scoped grant. Never inferred from a job title, QR scan or invitation.
create table cp_private.parcel_contact_grants(
 user_id uuid primary key references cp_private.actors(user_id),
 site_id uuid not null references cp_private.sites(id),
 active boolean not null default false
);
alter table cp_private.parcel_contact_grants enable row level security;
revoke all on cp_private.parcel_contact_grants from public,anon,authenticated;

-- Lock the office assignment and grant until any transaction using this predicate commits.
create function cp_private.can_correct_parcel_contacts(p_site uuid) returns boolean
language plpgsql set search_path='' as $$
declare a cp_private.actors:=cp_private.actor();
begin
 if p_site is null or a.user_id is null or a.role<>'agency' or a.site_id is distinct from p_site then return false; end if;
 perform 1 from cp_private.actors u
 where u.user_id=a.user_id and u.active and u.role='agency' and u.site_id=p_site for share;
 if not found then return false; end if;
 perform 1 from cp_private.parcel_contact_grants g
 where g.user_id=a.user_id and g.site_id=p_site and g.active for share;
 return found;
end $$;

create function public.cp_my_parcel_permissions() returns jsonb
language sql security definer set search_path='' as $$
 select jsonb_build_object('correct_contacts',cp_private.can_correct_parcel_contacts((cp_private.actor()).site_id));
$$;

-- Grant authorization is narrower than general team administration. A Tata
-- administrator may grant only in their own active agency; the owner may act
-- across offices. Neither may use this to grant rights to an administrator.
create function cp_private.parcel_contact_grant_target(p_user_id uuid) returns cp_private.actors
language plpgsql set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); target cp_private.actors; r text:=cp_private.admin_role();
begin
 if coalesce(auth.jwt()->>'aal','')<>'aal2' or coalesce(r,'') not in ('dev_admin','tata_admin') then
  raise exception 'Administrateur avec double vérification requis' using errcode='42501';
 end if;
 select u.* into target from cp_private.actors u join cp_private.sites s on s.id=u.site_id
 where u.user_id=p_user_id and u.active and u.role='agency' and s.active and s.kind in ('both','agency')
 and (r='dev_admin' or (a.role='agency' and a.site_id=u.site_id))
 and not exists(select 1 from cp_private.team_admins owner where owner.user_id=u.user_id and owner.active)
 for update of u;
 if not found then raise exception 'Employé de départ actif requis' using errcode='42501'; end if;
 return target;
end $$;

create function public.cp_admin_parcel_contact_permission(p_user_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.parcel_contact_grant_target(p_user_id);
begin
 return jsonb_build_object('correct_contacts',exists(select 1 from cp_private.parcel_contact_grants
  where user_id=a.user_id and site_id=a.site_id and active),'site_id',a.site_id);
end $$;

create function public.cp_admin_set_parcel_contact_permission(p_user_id uuid,p_site_id uuid,p_enabled boolean,p_expected boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.parcel_contact_grant_target(p_user_id); old_value boolean;
begin
 if p_site_id is distinct from a.site_id or p_expected is null or p_enabled is null then
  raise exception 'parcel_contact_permission_stale' using errcode='40001'; end if;
 select exists(select 1 from cp_private.parcel_contact_grants
  where user_id=a.user_id and site_id=a.site_id and active) into old_value;
 if old_value is distinct from p_expected then raise exception 'parcel_contact_permission_stale' using errcode='40001'; end if;
 if old_value is distinct from p_enabled then
  insert into cp_private.parcel_contact_grants(user_id,site_id,active)
  values(a.user_id,a.site_id,p_enabled) on conflict(user_id) do update set site_id=excluded.site_id,active=excluded.active;
  insert into cp_private.admin_audit(actor_id,resource,action,target_id,details)
  values(auth.uid(),'parcel_contact_grants',case when p_enabled then 'grant' else 'revoke' end,
   a.user_id,jsonb_build_object('site_id',a.site_id,'enabled',p_enabled));
 end if;
 return jsonb_build_object('correct_contacts',p_enabled,'site_id',a.site_id);
end $$;

create function cp_private.reset_parcel_contact_grant() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if (old.role,old.active,old.site_id) is distinct from (new.role,new.active,new.site_id) then
  update cp_private.parcel_contact_grants set active=false where user_id=new.user_id and active;
  if found then
   insert into cp_private.admin_audit(actor_id,resource,action,target_id,details)
   values(auth.uid(),'parcel_contact_grants','reset',new.user_id,jsonb_build_object('site_id',old.site_id,'enabled',false));
  end if;
 end if;
 return new;
end $$;
create trigger cp_reset_parcel_contact_grant after update of role,active,site_id on cp_private.actors
 for each row execute function cp_private.reset_parcel_contact_grant();

revoke all on function cp_private.can_correct_parcel_contacts(uuid),cp_private.parcel_contact_grant_target(uuid),
 cp_private.reset_parcel_contact_grant(),public.cp_my_parcel_permissions(),
 public.cp_admin_parcel_contact_permission(uuid),public.cp_admin_set_parcel_contact_permission(uuid,uuid,boolean,boolean)
 from public,anon,authenticated;
grant execute on function public.cp_my_parcel_permissions(),public.cp_admin_parcel_contact_permission(uuid),
 public.cp_admin_set_parcel_contact_permission(uuid,uuid,boolean,boolean) to authenticated;
