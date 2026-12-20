begin;
do $$
begin
  if has_function_privilege('anon','public.cp_track_public(text)','EXECUTE') or
     has_function_privilege('authenticated','public.cp_track_public(text)','EXECUTE')
    then raise exception 'Public tracking still has an API grant'; end if;
  if not has_function_privilege('authenticated','public.cp_get_parcel(uuid)','EXECUTE') or
     has_function_privilege('anon','public.cp_get_parcel(uuid)','EXECUTE')
    then raise exception 'Internal parcel access unexpectedly changed'; end if;
end $$;
set local role anon;
do $$
begin
  perform public.cp_track_public('TG-FFFF-FFFF-FFFF-FFFF-FFFF');
  raise exception 'Public tracking accessible to anon';
exception when insufficient_privilege then null;
end $$;
set local role authenticated;
do $$
begin
  perform public.cp_track_public('TG-FFFF-FFFF-FFFF-FFFF-FFFF');
  raise exception 'Public tracking accessible to authenticated';
exception when insufficient_privilege then null;
end $$;
rollback;
