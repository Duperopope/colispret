begin;
create or replace function cp_private.require_tata_admin() returns void
language plpgsql stable set search_path='' as $$
begin
  if coalesce(cp_private.admin_role(),'') not in ('tata_admin','dev_admin') then
    raise exception 'Administrateur requis' using errcode='42501';
  end if;
  if coalesce(auth.jwt()->>'aal','')<>'aal2' then
    raise exception 'Double authentification administrateur requise' using errcode='42501';
  end if;
end $$;

create or replace function cp_private.require_dev_admin() returns void
language plpgsql stable set search_path='' as $$
begin
  perform cp_private.require_tata_admin();
  if cp_private.admin_role() is distinct from 'dev_admin' then
    raise exception 'Administrateur propriétaire requis' using errcode='42501';
  end if;
end $$;
commit;
