-- Fictive fixture only, always rollback.
begin;
insert into auth.users(id,email,email_confirmed_at,is_anonymous)
select ('c1000000-0000-4000-8000-00000000000'||g)::uuid,'archive-site-'||g||'@example.invalid',now(),false from generate_series(1,5) g;
insert into cp_private.sites(id,name,kind) values
 ('c2000000-0000-4000-8000-000000000001','Test archive un','both'),
 ('c2000000-0000-4000-8000-000000000002','Test archive deux','both');
insert into cp_private.team_admins(user_id,role) values
 ('c1000000-0000-4000-8000-000000000001','tata_admin');
insert into cp_private.actors(user_id,operator_id,role,site_id,active) values
 ('c1000000-0000-4000-8000-000000000002','TG-990201','agency','c2000000-0000-4000-8000-000000000002',true),
 ('c1000000-0000-4000-8000-000000000003','TR-990203','carrier','c2000000-0000-4000-8000-000000000001',true),
 ('c1000000-0000-4000-8000-000000000004','DP-990204','depot','c2000000-0000-4000-8000-000000000001',true),
 ('c1000000-0000-4000-8000-000000000005','TR-990209','carrier','c2000000-0000-4000-8000-000000000002',true);
insert into cp_private.parcels(id,creator_id,origin_site_id,depot_site_id,carrier_user_id,stage,data) values
 ('c3000000-0000-4000-8000-000000000001','c1000000-0000-4000-8000-000000000002',
  'c2000000-0000-4000-8000-000000000002','c2000000-0000-4000-8000-000000000001',
  'c1000000-0000-4000-8000-000000000005',0,'{}');
insert into cp_private.team_invites(email,operator_id,role,site_id,token_hash,created_by) values
 ('archive-site-invite@example.invalid','TG-990205','agency','c2000000-0000-4000-8000-000000000001',
  sha256(convert_to('test-archive-invite','UTF8')),'c1000000-0000-4000-8000-000000000001');
insert into cp_private.agency_invitations(email,site_id,operator_id) values
 ('archive-site-legacy@example.invalid','c2000000-0000-4000-8000-000000000001','TG-990206');
insert into cp_private.transport_profiles(site_id,first_name,last_name,company,phone,carrier_user_id) values
 ('c2000000-0000-4000-8000-000000000001','Test','Transport','','','c1000000-0000-4000-8000-000000000003');

do $$
declare
 a constant uuid:='c2000000-0000-4000-8000-000000000001';
 aid constant text:='c1000000-0000-4000-8000-000000000001';
 p constant uuid:='c3000000-0000-4000-8000-000000000001';
 before_audit bigint;
 duplicate_id uuid;
 preview jsonb;
begin
 if has_function_privilege('anon','public.cp_admin_set_site_active(uuid,boolean)','execute') then
   raise exception 'anonymous archive allowed';
 end if;
 if has_function_privilege('anon','public.cp_admin_site_retirement_preview(uuid)','execute') then raise exception 'anonymous preview allowed'; end if;
 select count(*) into before_audit from cp_private.admin_audit where resource='sites' and target_id=a;
 perform set_config('request.jwt.claim.sub','c1000000-0000-4000-8000-000000000002',true);
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 begin perform public.cp_admin_site_retirement_preview(a); raise exception 'operator preview allowed'; exception when insufficient_privilege then null; end;
 begin perform public.cp_admin_set_site_active(a,false); raise exception 'operator archive allowed';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',aid,true);
 perform set_config('request.jwt.claims','{"aal":"aal1"}',true);
 begin perform public.cp_admin_site_retirement_preview(a); raise exception 'AAL1 preview allowed'; exception when insufficient_privilege then null; end;
 begin perform public.cp_admin_set_site_active(a,false); raise exception 'AAL1 archive allowed';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{"aal":"aal2"}',true);
 begin perform public.cp_admin_set_site_active(a,false); raise exception 'open parcel not protected';
 exception when sqlstate '55000' then if sqlerrm<>'CP_SITE_HAS_OPEN_PARCELS' then raise; end if; end;

 preview:=public.cp_admin_site_retirement_preview(a);
 if preview->>'active'<>'true' or preview->'parcels'<> '[{"stage":0,"status":"draft","total":1,"departure":0,"arrival":1,"both":0}]'::jsonb
  or preview->>'accounts'<>'2' or preview->>'pending_invites'<>'2' or preview->>'linked_transport'<>'1'
  or preview::text like '%example.invalid%' then raise exception 'bad preview: %',preview; end if;
 update cp_private.parcels set stage=7 where id=p;
 begin perform public.cp_admin_set_site_active(a,false); raise exception 'active actor not protected';
 exception when sqlstate '55000' then if sqlerrm<>'CP_SITE_HAS_ACTIVE_ACCOUNTS' then raise; end if; end;
 update cp_private.actors set active=false where site_id=a;
 begin perform public.cp_admin_set_site_active(a,false); raise exception 'pending team invite not protected';
 exception when sqlstate '55000' then if sqlerrm<>'CP_SITE_HAS_PENDING_INVITES' then raise; end if; end;
 update cp_private.team_invites set expires_at=now()-interval '1 minute' where site_id=a;
 begin perform public.cp_admin_set_site_active(a,false); raise exception 'pending legacy invite not protected';
 exception when sqlstate '55000' then if sqlerrm<>'CP_SITE_HAS_PENDING_INVITES' then raise; end if; end;
 update cp_private.agency_invitations set claimed_by=aid::uuid,claimed_at=now() where site_id=a;
 begin perform public.cp_admin_set_site_active(a,false); raise exception 'linked transport not protected';
 exception when sqlstate '55000' then if sqlerrm<>'CP_SITE_HAS_LINKED_TRANSPORT' then raise; end if; end;
 update cp_private.transport_profiles set carrier_user_id=null where site_id=a;
 if (select count(*) from cp_private.admin_audit where resource='sites' and target_id=a)<>before_audit then raise exception 'blocked archive mutated audit'; end if;

 preview:=public.cp_admin_site_retirement_preview(a);
 if preview <> '{"active":true,"parcels":[],"accounts":0,"pending_invites":0,"linked_transport":0}'::jsonb then raise exception 'dependencies remained'; end if;
 if not public.cp_admin_set_site_active(a,false) then raise exception 'archive did not confirm'; end if;
 if not public.cp_admin_set_site_active(a,false) then raise exception 'archive not idempotent'; end if;
 if exists(select from cp_private.sites where id=a and active) then raise exception 'office still active'; end if;
 if not exists(select from cp_private.parcels where id=p and depot_site_id=a and stage=7) then raise exception 'historical parcel missing'; end if;
 if not exists(select from cp_private.admin_audit where target_id=a and actor_id=aid::uuid
   and details @> '{"active":false,"previous_active":true}') then raise exception 'archive audit missing'; end if;
 if (select count(*) from cp_private.admin_audit where resource='sites' and target_id=a)<>before_audit+1 then raise exception 'archive retried audit'; end if;
 begin update cp_private.parcels set stage=6 where id=p; raise exception 'historical parcel reopened at inactive site';
 exception when sqlstate '55000' then if sqlerrm<>'CP_SITE_UNAVAILABLE' then raise; end if; end;
 begin update cp_private.actors set active=true where operator_id='DP-990204'; raise exception 'reactivated account at inactive site';
 exception when sqlstate '55000' then if sqlerrm<>'CP_SITE_UNAVAILABLE' then raise; end if; end;
 if not exists(select from jsonb_array_elements(public.cp_admin_team()->'sites') s where s->>'id'=a::text and s->>'active'='false') then
   raise exception 'archive not exposed to admin';
 end if;
 duplicate_id:=(public.cp_admin_add_site('Test archive un','depot')->>'id')::uuid;
 begin perform public.cp_admin_set_site_active(a,true); raise exception 'reactivated into same-name conflict';
 exception when unique_violation then if sqlerrm<>'CP_SITE_NAME_CONFLICT' then raise; end if; end;
 perform public.cp_admin_set_site_active(duplicate_id,false);
 if not public.cp_admin_set_site_active(a,true) then raise exception 'reactivation did not confirm'; end if;
 if not exists(select from cp_private.sites where id=a and active) then raise exception 'office was not reactivated'; end if;
 if not exists(select from cp_private.admin_audit where target_id=a and actor_id=aid::uuid
   and details @> '{"active":true,"previous_active":false}') then raise exception 'reactivation audit missing'; end if;
end $$;
rollback;
