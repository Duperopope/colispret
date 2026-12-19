-- Compatibility contract: older clients may not bypass password + TOTP.
-- The replacement flow, old call and parcel custody are tested end to end
-- together in parcel_removal_stepup.sql.
begin;
set local role anon;
do $$ begin
 begin
  perform public.cp_delete_parcel_draft(null,null);
  raise exception 'anonymous deletion allowed';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
do $$ begin
 begin
  perform public.cp_delete_parcel_draft(null,null);
  raise exception 'legacy direct deletion allowed';
 exception when insufficient_privilege then
  if sqlerrm<>'CP_REMOVAL_STEP_UP_REQUIRED' then raise; end if;
 end;
end $$;
rollback;
