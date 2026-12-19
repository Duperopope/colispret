begin;
-- Identity and assignments stay unchanged; the existing sites trigger logs the rename.
create function public.cp_admin_rename_site(p_site_id uuid,p_expected_name text,p_name text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare s cp_private.sites; new_name text:=btrim(p_name);
begin
 perform cp_private.require_tata_admin();
 if new_name is null or char_length(new_name) not between 1 and 100 or p_name ~ '[[:cntrl:]]' then
  raise exception 'CP_SITE_INVALID_NAME' using errcode='22023';
 end if;
 perform pg_advisory_xact_lock(707301);
 select * into s from cp_private.sites where id=p_site_id for update;
 if not found then raise exception 'CP_SITE_NOT_FOUND' using errcode='22023'; end if;
 if s.name is distinct from p_expected_name then raise exception 'CP_SITE_RENAME_CONFLICT' using errcode='55000'; end if;
 if s.name=new_name then return to_jsonb(s); end if;
 if s.active and exists(select from cp_private.sites other where other.id<>s.id and other.active
   and lower(btrim(other.name))=lower(new_name) and (other.kind=s.kind or other.kind='both' or s.kind='both')) then
  raise exception 'CP_SITE_NAME_CONFLICT' using errcode='23505';
 end if;
 update cp_private.sites set name=new_name where id=s.id returning * into s;
 return to_jsonb(s);
end $$;
revoke all on function public.cp_admin_rename_site(uuid,text,text) from public,anon,authenticated;
grant execute on function public.cp_admin_rename_site(uuid,text,text) to authenticated;
commit;
