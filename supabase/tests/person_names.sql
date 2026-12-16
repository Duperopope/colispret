-- Synthetic only; check historical snapshots and canonical labels for matching and printing.
begin;
do $$
declare legacy jsonb:='{"name":"Société Belle Vue","address":"9 rue Nord","city":"Lyon"}';
 person jsonb:='{"firstName":" Éva Louise ","lastName":"de la Tour","name":"wrong","address":"4 rue Sud","city":"Fès"}';
 parcel jsonb; invalid jsonb;
begin
 parcel:=cp_private.clean_parcel(jsonb_build_object('sender',legacy,'recipient',person));
 if parcel->'sender' is distinct from legacy
   or parcel#>>'{recipient,name}' is distinct from 'Éva Louise de la Tour'
   or parcel#>>'{recipient,firstName}' is distinct from 'Éva Louise'
   or parcel#>>'{recipient,lastName}' is distinct from 'de la Tour'
   then raise exception 'Unexpected names: %',parcel; end if;
 foreach invalid in array array[person-'firstName',person-'lastName',person||'{"firstName":null}',person||'{"lastName":" "}',person||jsonb_build_object('lastName',repeat('x',62))] loop
   begin perform cp_private.clean_address(invalid); raise exception 'Invalid name accepted';
   exception when invalid_parameter_value then null; end;
 end loop;
end $$;
rollback;
