-- Fictive environment only; everything is rolled back.
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('f1000000-0000-4000-8000-00000000000'||g)::uuid,'dual-'||g||'@example.invalid',now(),false from generate_series(1,7) g;
insert into cp_private.sites(id,name,kind) values
 ('f2000000-0000-4000-8000-000000000001','Test bureau unique','agency'),
 ('f2000000-0000-4000-8000-000000000002','Test autre bureau','depot');
insert into cp_private.actors(user_id,operator_id,role,site_id) values
 ('f1000000-0000-4000-8000-000000000002','TG-990002','agency','f2000000-0000-4000-8000-000000000001'),
 ('f1000000-0000-4000-8000-000000000003','TR-990003','carrier','f2000000-0000-4000-8000-000000000001'),
 ('f1000000-0000-4000-8000-000000000005','DP-990005','depot','f2000000-0000-4000-8000-000000000002');
insert into cp_private.team_admins(user_id,role) values ('f1000000-0000-4000-8000-000000000001','tata_admin');
insert into cp_private.agency_invitations(email,site_id,operator_id) values
 ('dual-7@example.invalid','f2000000-0000-4000-8000-000000000001','TG-990007');

set local role authenticated;
do $$
declare
 aid constant text:='f1000000-0000-4000-8000-000000000001';
 agency constant text:='f1000000-0000-4000-8000-000000000002';
 carrier constant uuid:='f1000000-0000-4000-8000-000000000003';
 depot constant text:='f1000000-0000-4000-8000-000000000004';
 outsider constant text:='f1000000-0000-4000-8000-000000000005';
 bureau constant uuid:='f2000000-0000-4000-8000-000000000001';
 d jsonb:='{"sender":{"name":"A","address":"Exemple","city":"Test"},"recipient":{"name":"B","address":"Exemple","city":"Test"}}';
 created jsonb; parcel uuid; invitation jsonb;
begin
 perform set_config('request.jwt.claim.sub',agency,true);
 if exists(select from jsonb_array_elements(public.cp_dispatch_options()->'depots') s where s->>'id'=bureau::text)
   then raise exception 'agency-only bureau listed as destination'; end if;

 perform set_config('request.jwt.claim.sub',aid,true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 begin perform public.cp_admin_enable_dual_site(bureau); raise exception 'AAL1 promoted bureau'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 if public.cp_admin_enable_dual_site(bureau)->>'kind' is distinct from 'both' then raise exception 'promotion failed'; end if;
 if public.cp_admin_enable_dual_site(bureau)->>'id' is distinct from bureau::text then raise exception 'promotion not idempotent'; end if;
 if public.cp_admin_add_site('Test nouveau bureau double','both')->>'kind' is distinct from 'both' then raise exception 'cannot create dual bureau'; end if;
 begin perform public.cp_admin_add_site('test nouveau bureau double','depot'); raise exception 'duplicate dual bureau allowed'; exception when unique_violation then null; end;
 perform public.cp_admin_add_site('Test homonymes','agency');
 created:=public.cp_admin_add_site('Test homonymes','depot');
 begin perform public.cp_admin_enable_dual_site((created->>'id')::uuid); raise exception 'homonyms silently merged'; exception when unique_violation then null; end;
 invitation:=public.cp_admin_invite('dual-4@example.invalid','DP-990004','depot',bureau);
 if not public.cp_admin_update_operator(carrier,'TR-990003','carrier',bureau,true) then raise exception 'cannot update carrier at dual bureau'; end if;
 perform set_config('request.jwt.claim.sub',depot,true);
 if public.cp_claim_invite(invitation->>'token')->>'site_id' is distinct from bureau::text then raise exception 'cannot claim depot invitation'; end if;
 if public.cp_my_actor()->>'role' is distinct from 'depot' then raise exception 'dual bureau changed depot role'; end if;
 perform set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000007',true);
 if not public.cp_activate_my_agency() then raise exception 'cannot claim agency account at dual bureau'; end if;

 perform set_config('request.jwt.claim.sub',agency,true);
 if not exists(select from jsonb_array_elements(public.cp_dispatch_options()->'depots') s where s->>'id'=bureau::text)
   then raise exception 'dual bureau not a destination'; end if;
 if public.cp_my_actor()->>'role' is distinct from 'agency' then raise exception 'agency role not preserved'; end if;
 created:=public.cp_create_parcel(d,bureau,carrier);
 parcel:=(created->>'id')::uuid;
 if created->>'source_site_id' is distinct from bureau::text or created->>'depot_site_id' is distinct from bureau::text then raise exception 'office not reused'; end if;
 perform public.cp_advance_parcel(parcel,'draft',p_receipt_given=>true);
 perform public.cp_advance_parcel(parcel,'received');
 perform public.cp_advance_parcel(parcel,'labelled','Rayon A',p_scanned_id=>parcel);

 perform set_config('request.jwt.claim.sub',depot,true);
 if public.cp_get_parcel(parcel) is not null then raise exception 'depot sees parcel before transit'; end if;
 perform set_config('request.jwt.claim.sub',carrier::text,true);
 perform public.cp_advance_parcel(parcel,'stored',p_scanned_id=>parcel);
 perform public.cp_advance_parcel(parcel,'collected');

 perform set_config('request.jwt.claim.sub',outsider,true);
 if public.cp_get_parcel(parcel) is not null then raise exception 'other depot sees dual bureau parcel'; end if;
 perform set_config('request.jwt.claim.sub',agency,true);
 begin perform public.cp_advance_parcel(parcel,'transit','Arrivée',p_scanned_id=>parcel); raise exception 'agency inherited depot role'; exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',depot,true);
 begin perform public.cp_create_parcel(d,bureau,carrier); raise exception 'depot inherited agency role'; exception when insufficient_privilege then null; end;
 if public.cp_advance_parcel(parcel,'transit','Arrivée',p_scanned_id=>parcel)->>'status' is distinct from 'depot' then raise exception 'dual bureau cannot receive'; end if;
end $$;
reset role;
rollback;
