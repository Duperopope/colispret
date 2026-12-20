begin;

-- Close the public endpoint even from an old installed or cached web app.
-- Keep internal parcel, label and scan APIs, identifiers and history untouched.
revoke execute on function public.cp_track_public(text) from public,anon,authenticated;

commit;
