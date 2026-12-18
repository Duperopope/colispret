begin;
create or replace function public.cp_declaration_sites() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor();
 all_sites boolean:=auth.jwt()->>'aal'='aal2' and cp_private.admin_role() in ('dev_admin','tata_admin');
begin
 if all_sites is not true and a.role is distinct from 'agency' then
  perform cp_private.require_tata_admin();
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'active',s.active,'timezone',
  cp_private.declaration_zone(p.country,s.kind),'timezone_default',cp_private.declaration_country_zone(p.country) is null)
  order by s.active desc,s.name,s.id)
  from cp_private.sites s left join cp_private.office_profiles p on p.site_id=s.id
  where (
   -- Current register is for operational departure offices only.
   s.active and s.kind in ('agency','both') and (all_sites or s.id=a.site_id)
  ) or (
   -- Archived history remains readable to the same admins only, when it exists.
   all_sites and exists(select from cp_private.parcel_declarations d where d.site_id=s.id)
  )),'[]'::jsonb);
end $$;
commit;
