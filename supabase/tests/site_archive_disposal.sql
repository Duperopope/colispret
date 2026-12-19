begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
values ('e8600000-0000-4000-8000-000000000001','site-owner@example.invalid',now(),false),
 ('e8600000-0000-4000-8000-000000000002','site-admin@example.invalid',now(),false),
 ('e8600000-0000-4000-8000-000000000003','site-driver@example.invalid',now(),false);
insert into cp_private.team_admins(user_id,role) values
 ('e8600000-0000-4000-8000-000000000001','dev_admin'),
 ('e8600000-0000-4000-8000-000000000002','tata_admin');
insert into cp_private.sites(id,name,kind,active)
select ('e8610000-0000-4000-8000-00000000000'||g)::uuid,'Office archive '||g,'both',g=1
 from generate_series(1,6) g;
insert into cp_private.actors(user_id,operator_id,role,site_id) values ('e8600000-0000-4000-8000-000000000001','TG-9857','agency','e8610000-0000-4000-8000-000000000001');
insert into cp_private.actors(user_id,operator_id,role,site_id) values ('e8600000-0000-4000-8000-000000000003','TR-9857','carrier','e8610000-0000-4000-8000-000000000001');
insert into cp_private.office_profiles(site_id,city) values('e8610000-0000-4000-8000-000000000003','Historique');
insert into cp_private.parcels(creator_id,origin_site_id,depot_site_id,carrier_user_id,stage,data)
values('e8600000-0000-4000-8000-000000000001','e8610000-0000-4000-8000-000000000001','e8610000-0000-4000-8000-000000000003','e8600000-0000-4000-8000-000000000003',7,'{}');
insert into cp_private.admin_audit(resource,action,target_id,details)
values('parcels','reassign_arrival','e8620000-0000-4000-8000-000000000002',
 '{"old_destination":"e8610000-0000-4000-8000-000000000004"}');
-- Future FK with destructive action must still be found and blocked.
create table cp_private.archive_future_link(site uuid references cp_private.sites(id) on delete cascade);
insert into cp_private.archive_future_link values ('e8610000-0000-4000-8000-000000000005');

set local role anon;
do $$ begin
 begin perform public.cp_admin_site_archive_preview(null); raise exception 'anon preview'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$
declare
 owner constant uuid:='e8600000-0000-4000-8000-000000000001';
 tata constant uuid:='e8600000-0000-4000-8000-000000000002';
 live constant uuid:='e8610000-0000-4000-8000-000000000001';
 unused constant uuid:='e8610000-0000-4000-8000-000000000002';
 used constant uuid:='e8610000-0000-4000-8000-000000000003';
 journalled constant uuid:='e8610000-0000-4000-8000-000000000004';
 future constant uuid:='e8610000-0000-4000-8000-000000000005';
 changing constant uuid:='e8610000-0000-4000-8000-000000000006';
 seen jsonb; archived uuid;
begin
 perform set_config('request.jwt.claim.sub',owner::text,true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 begin perform public.cp_admin_site_archive_preview(unused); raise exception 'no MFA preview'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 perform set_config('request.jwt.claim.sub',tata::text,true);
 seen:=public.cp_admin_site_archive_preview(unused);
 if seen->>'can_delete' is distinct from 'false' then raise exception 'staff delete enabled'; end if;
 begin
  perform public.cp_admin_delete_unused_site(unused,seen->>'revision',seen->>'name'); raise exception 'Tata deletion';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',owner::text,true);
 if not exists(select from jsonb_array_elements(public.cp_admin_team()->'sites') x
  where x->>'id'=unused::text and x->>'active'='false') then raise exception 'legacy hidden'; end if;
 begin
  perform public.cp_admin_delete_unused_site(live,'0','Office archive 1'); raise exception 'live deletion';
 exception when serialization_failure then null; end;
 seen:=public.cp_admin_site_archive_preview(used);
 if seen->>'can_delete' is distinct from 'false' or seen->'dependencies'->>'cp_private.office_profiles' is distinct from '1'
  or seen->'dependencies'->>'cp_private.parcels' is distinct from '1' then raise exception 'historical FK not counted: %',seen; end if;
 if public.cp_admin_site_archive_preview(journalled)->'dependencies'->>'operational_audit' is distinct from '1'
  or public.cp_admin_site_archive_preview(future)->'dependencies'->>'cp_private.archive_future_link' is distinct from '1'
 then raise exception 'unstructured or future cascade history not counted'; end if;
 foreach archived in array array[used,journalled,future] loop
  seen:=public.cp_admin_site_archive_preview(archived);
  begin
   perform public.cp_admin_delete_unused_site(archived,seen->>'revision',seen->>'name'); raise exception 'linked deletion';
  exception when sqlstate '55000' then if sqlerrm<>'CP_SITE_ARCHIVE_LINKED' then raise; end if;
  end;
 end loop;
 seen:=public.cp_admin_site_archive_preview(changing);
 -- A second reviewer reactivates and rearchives with the same name; stale
 -- confirmation must still fail because the server's office revision changed.
 perform public.cp_admin_set_site_active(changing,true);
 perform public.cp_admin_set_site_active(changing,false);
 begin
  perform public.cp_admin_delete_unused_site(changing,seen->>'revision',seen->>'name'); raise exception 'stale deletion';
 exception when serialization_failure then null; end;
 seen:=public.cp_admin_site_archive_preview(changing);
 execute 'reset role';
 insert into cp_private.office_profiles(site_id,city) values(changing,'Nouveau lien');
 execute 'set local role authenticated';
 begin
  perform public.cp_admin_delete_unused_site(changing,seen->>'revision',seen->>'name'); raise exception 'new FK deletion';
 exception when sqlstate '55000' then if sqlerrm<>'CP_SITE_ARCHIVE_LINKED' then raise; end if;
 end;
 seen:=public.cp_admin_site_archive_preview(unused);
 if seen->>'can_delete' is distinct from 'true' or seen->'dependencies' is distinct from '{}'::jsonb then raise exception 'empty archived not eligible'; end if;
 if public.cp_admin_delete_unused_site(unused,seen->>'revision',seen->>'name')->>'id' is distinct from unused::text
 then raise exception 'delete unconfirmed'; end if;
end $$;
reset role;
do $$ declare removed constant uuid:='e8610000-0000-4000-8000-000000000002'; begin
 if exists(select from cp_private.sites where id=removed)
  or (select count(*) from cp_private.admin_audit where resource='sites' and target_id=removed)<>2
  or (select count(*) from cp_private.admin_audit where action='delete_unused' and target_id=removed)<>1
  or (select count(*) from cp_private.archive_future_link)<>1
  or (select count(*) from cp_private.parcels)<>1
 then raise exception 'unexpected remaining rows or audit'; end if;
end $$;
rollback;
