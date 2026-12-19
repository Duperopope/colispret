-- Inspect all structured foreign-key dependencies, not only live parcel blockers.
-- This is intentionally conservative: office contact profiles and inactive users
-- count as data. No dependency is removed, reassigned or cascaded.
create function cp_private.site_archive_dependencies(p_site_id uuid) returns jsonb
language plpgsql stable set search_path='' as $$
declare ref record; n bigint; result jsonb:='{}'::jsonb;
begin
 for ref in
  select nsp.nspname, tab.relname,
    string_agg('(' || c.match_columns || ')',' or ') predicate
  from (
   select k.conrelid,k.oid,string_agg(format('r.%I = s.%I', a.attname,b.attname),' and ' order by x.at) match_columns
   from pg_catalog.pg_constraint k
   cross join unnest(k.conkey,k.confkey) with ordinality as x(source,target,at)
   join pg_catalog.pg_attribute a on a.attrelid=k.conrelid and a.attnum=x.source
   join pg_catalog.pg_attribute b on b.attrelid=k.confrelid and b.attnum=x.target
   where k.contype='f' and k.confrelid='cp_private.sites'::regclass and k.conparentid=0
   group by k.conrelid,k.oid
  ) c
  join pg_catalog.pg_class tab on tab.oid=c.conrelid
  join pg_catalog.pg_namespace nsp on nsp.oid=tab.relnamespace
  group by nsp.nspname,tab.relname
 loop
  execute format('select count(*) from %I.%I r join cp_private.sites s on s.id=$1 where %s',
   ref.nspname,ref.relname,ref.predicate) into n using p_site_id;
  if n>0 then
    result:=result||jsonb_build_object(ref.nspname||'.'||ref.relname,n);
  end if;
 end loop;
 -- Keep office lifecycle audit entries, including the act of removal. Any
 -- separate operational event mentioning the office protects the record.
 select count(*) into n from cp_private.admin_audit a
 where not (a.resource='sites' and a.target_id=p_site_id)
 and (a.target_id=p_site_id or jsonb_path_exists(a.details,
     'strict $.** ? (@ == $site)',jsonb_build_object('site',p_site_id::text),true));
 if n>0 then result:=result||jsonb_build_object('operational_audit',n); end if;
 return result;
end $$;

create function public.cp_admin_site_archive_preview(p_site_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare s cp_private.sites; dependencies jsonb; last_change bigint;
begin
 perform cp_private.require_tata_admin();
 select * into s from cp_private.sites where id=p_site_id;
 if not found then raise exception 'CP_SITE_NOT_FOUND' using errcode='22023'; end if;
 if s.active then raise exception 'CP_SITE_ARCHIVE_STALE' using errcode='40001'; end if;
 dependencies:=cp_private.site_archive_dependencies(p_site_id);
 select coalesce(max(id),0) into last_change from cp_private.admin_audit
 where resource='sites' and target_id=p_site_id;
 return jsonb_build_object('site_id',s.id,'name',s.name,'kind',s.kind,'revision',last_change::text,
  'dependencies',dependencies,'can_delete',(dependencies='{}'::jsonb and cp_private.admin_role()='dev_admin'));
end $$;

create function public.cp_admin_delete_unused_site(p_site_id uuid,p_expected_revision text,p_expected_name text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare s cp_private.sites; last_change bigint;
begin
 perform cp_private.require_dev_admin();
 if current_setting('transaction_isolation')<>'read committed' then
  raise exception 'CP_SITE_RETRY' using errcode='40001';
 end if;
 if p_expected_revision is null or p_expected_name is null then
  raise exception 'CP_SITE_ARCHIVE_STALE' using errcode='40001';
 end if;
 -- Same lock namespace as add/archive/rename, then block both edits and new
 -- FK inserts for this row. Every FK and the audit are rechecked under lock.
 perform pg_catalog.pg_advisory_xact_lock(707301);
 select * into s from cp_private.sites where id=p_site_id for update;
 if not found then raise exception 'CP_SITE_NOT_FOUND' using errcode='22023'; end if;
 perform cp_private.require_dev_admin();
 select coalesce(max(id),0) into last_change from cp_private.admin_audit
 where resource='sites' and target_id=p_site_id;
 if s.active or s.name is distinct from p_expected_name or last_change::text is distinct from p_expected_revision then
  raise exception 'CP_SITE_ARCHIVE_STALE' using errcode='40001';
 end if;
 if cp_private.site_archive_dependencies(p_site_id)<>'{}'::jsonb then
  raise exception 'CP_SITE_ARCHIVE_LINKED' using errcode='55000';
 end if;
 delete from cp_private.sites where id=s.id and not active;
 if not found then raise exception 'CP_SITE_ARCHIVE_STALE' using errcode='40001'; end if;
 insert into cp_private.admin_audit(actor_id,resource,action,target_id,details)
 values(auth.uid(),'sites','delete_unused',s.id,jsonb_build_object('name',s.name,'kind',s.kind,'active',false));
 return jsonb_build_object('id',s.id,'deleted',true);
exception when foreign_key_violation then
 raise exception 'CP_SITE_ARCHIVE_LINKED' using errcode='55000';
end $$;

revoke all on function cp_private.site_archive_dependencies(uuid),
 public.cp_admin_site_archive_preview(uuid), public.cp_admin_delete_unused_site(uuid,text,text) from public,anon,authenticated;
grant execute on function public.cp_admin_site_archive_preview(uuid),public.cp_admin_delete_unused_site(uuid,text,text) to authenticated;
