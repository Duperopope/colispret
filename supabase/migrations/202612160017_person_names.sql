-- Les anciens instantanés ne sont ni décomposés, ni réécrits.
-- Le serveur produit le même libellé pour la recherche et les documents.
begin;
create or replace function cp_private.clean_address(a jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb; out_address jsonb := '{}'::jsonb; display_name text;
begin
  if jsonb_typeof(a) is distinct from 'object' then raise exception 'Adresse invalide' using errcode='22023'; end if;
  if a ?| array['firstName','lastName'] then
    foreach k in array array['firstName','lastName'] loop
      v:=a->k;
      if jsonb_typeof(v) is distinct from 'string' or char_length(btrim(v#>>'{}')) not between 1 and 62
        or (v#>>'{}') ~ '[[:cntrl:]]' then raise exception 'Nom et prénom requis' using errcode='22023'; end if;
      out_address:=out_address||jsonb_build_object(k,btrim(v#>>'{}'));
    end loop;
    display_name:=(out_address->>'firstName')||' '||(out_address->>'lastName');
    if char_length(display_name)>64 then raise exception 'Nom et prénom trop longs' using errcode='22023'; end if;
    a:=a||jsonb_build_object('name',display_name);
  end if;
  foreach k in array array['name','address','city','postalCode','country','phone'] loop
    v:=a->k;
    if v is null and k=any(array['postalCode','country','phone']) then continue; end if;
    if jsonb_typeof(v) is distinct from 'string' or char_length(btrim(v#>>'{}')) not between 1 and 100
       or (v#>>'{}') ~ '[[:cntrl:]]' then raise exception 'Adresse invalide' using errcode='22023'; end if;
    out_address:=out_address||jsonb_build_object(k,btrim(v#>>'{}'));
  end loop;
  return out_address;
end $$;
commit;
