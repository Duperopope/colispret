-- Dedicated test database only. All synthetic fixtures are rolled back.
begin;
insert into auth.users(id) select ('73000000-0000-4000-8000-00000000000'||g)::uuid from generate_series(1,6) g;
insert into cp_private.sites(id,name,kind) values
 ('74000000-0000-4000-8000-000000000001','Test agence A','agency'),
 ('74000000-0000-4000-8000-000000000002','Test agence B','agency'),
 ('74000000-0000-4000-8000-000000000003','Test dépôt A','depot');
insert into cp_private.actors(user_id,operator_id,role,site_id,active) values
 ('73000000-0000-4000-8000-000000000001','TG-8301','agency','74000000-0000-4000-8000-000000000001',true),
 ('73000000-0000-4000-8000-000000000002','TG-8302','agency','74000000-0000-4000-8000-000000000002',true),
 ('73000000-0000-4000-8000-000000000003','TR-8303','carrier','74000000-0000-4000-8000-000000000001',true),
 ('73000000-0000-4000-8000-000000000004','DP-8304','depot','74000000-0000-4000-8000-000000000003',true),
 ('73000000-0000-4000-8000-000000000005','TG-8305','agency','74000000-0000-4000-8000-000000000001',false),
 ('73000000-0000-4000-8000-000000000006','TG-8306','agency','74000000-0000-4000-8000-000000000001',true);
set local role anon;
do $$
begin
 begin perform public.cp_search_contacts('sender'); raise exception 'anonymous RPC allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$
declare address jsonb:='{"name":"Éva Exemple","address":"77 rue Antoine Durafour","city":"Saint-Étienne","postalCode":"42100","country":"France","phone":"06 12 34 56 78","photo":"not present"}'; c jsonb; page jsonb; after uuid; id uuid; n integer;
begin
 perform set_config('request.jwt.claim.sub','73000000-0000-4000-8000-000000000001',true);
 begin perform 1 from cp_private.contacts; raise exception 'direct read allowed'; exception when insufficient_privilege then null; end;
 c:=public.cp_save_contact('sender',address);
 id:=(c->>'id')::uuid;
 if c->'address' ? 'photo' then raise exception 'unexpected private field'; end if;
 perform public.cp_save_contact('sender',address||'{"name":"Éva Deux"}');
 c:=public.cp_save_contact('recipient',address);
 if c->>'id' is distinct from id::text then raise exception 'exact customer duplication'; end if;
 perform set_config('request.jwt.claim.sub','73000000-0000-4000-8000-000000000006',true);
 page:=public.cp_search_contacts('sender','eva saint eti',null,1);
 after:=(page->>'next')::uuid;
 if jsonb_array_length(page->'contacts') <> 1 or after is null then raise exception 'expected indexed pagination with accent-insensitive search: %',page; end if;
 page:=public.cp_search_contacts('sender','EVA',after,1);
 if jsonb_array_length(page->'contacts') <> 1 or page->>'next' is not null or (page#>>'{contacts,0,id}')::uuid=after then
   raise exception 'cursor overlaps';
 end if;
 if jsonb_array_length(public.cp_search_contacts('sender','06 12 34')->'contacts') <> 2 then raise exception 'phone prefix'; end if;
 if jsonb_array_length(public.cp_search_contacts('recipient')->'contacts') <> 2 then raise exception 'unified legacy recipient picker'; end if;
 if jsonb_array_length(public.cp_search_contacts('customer')->'contacts') <> 2 then raise exception 'unified directory missing known customers'; end if;
 c:=public.cp_save_contact('customer',address||'{"phone":"06 12 34 56 79"}');
 if c->>'id' = id::text then raise exception 'different contact merged'; end if;
 if jsonb_array_length(public.cp_search_contacts('customer')->'contacts') <> 3 then raise exception 'different coordinates lost'; end if;
 begin
  perform public.cp_save_contact('customer',address,(c->>'id')::uuid);
  raise exception 'edit merged different entries';
 exception when unique_violation then null; end;
 c:=public.cp_save_contact('sender',address||'{"name":"Mis à jour"}',id);
 if c#>>'{address,name}' <> 'Mis à jour' then raise exception 'edit not saved'; end if;
 perform set_config('request.jwt.claim.sub','73000000-0000-4000-8000-000000000002',true);
 if jsonb_array_length(public.cp_search_contacts('sender')->'contacts') <> 0 then raise exception 'cross-site read'; end if;
 begin perform public.cp_save_contact('sender',address,id); raise exception 'cross-site write'; exception when insufficient_privilege then null; end;
 begin perform public.cp_delete_contact('sender',id); raise exception 'cross-site delete'; exception when insufficient_privilege then null; end;
 for n in 3..5 loop
  perform set_config('request.jwt.claim.sub','73000000-0000-4000-8000-00000000000'||n,true);
  begin perform public.cp_search_contacts('sender'); raise exception 'non-agency or revoked read'; exception when insufficient_privilege then null; end;
  begin perform public.cp_save_contact('sender',address); raise exception 'non-agency or revoked write'; exception when insufficient_privilege then null; end;
 end loop;
 perform set_config('request.jwt.claim.sub','73000000-0000-4000-8000-000000000001',true);
 perform public.cp_delete_contact('sender',id);
 if jsonb_array_length(public.cp_search_contacts('sender','Mis')->'contacts') <> 0 then raise exception 'delete not applied'; end if;
end $$;
rollback;
