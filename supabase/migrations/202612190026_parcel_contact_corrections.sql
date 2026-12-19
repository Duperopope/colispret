begin;
-- Archive only the single replaced contact under the same retention as its parcel.
-- No data is updated during migration and no historical contact is publicly exposed.
create table cp_private.parcel_contact_revisions (
 id bigint generated always as identity primary key,
 parcel_id uuid not null references cp_private.parcels(id) on delete cascade,
 party text not null check(party in ('sender','recipient')),
 previous_contact jsonb not null,
 actor_id uuid not null references cp_private.actors(user_id),
 reason text not null check(length(reason) between 3 and 120 and reason !~ '[[:cntrl:]]'),
 at timestamptz not null default clock_timestamp()
);
alter table cp_private.parcel_contact_revisions enable row level security;
revoke all on cp_private.parcel_contact_revisions from public,anon,authenticated;

create function public.cp_correct_parcel_contact(
 p_parcel_id uuid,p_party text,p_expected_status text,p_expected_contact jsonb,p_contact jsonb,p_reason text
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; clean jsonb; old jsonb; country text;
 reason text:=btrim(p_reason); privileged boolean:=coalesce(cp_private.admin_role() in ('dev_admin','tata_admin') and auth.jwt()->>'aal'='aal2',false);
begin
 if a.role is distinct from 'agency' or (not privileged and not coalesce(cp_private.can_correct_parcel_contacts(a.site_id),false)) then
  raise exception 'Correction non autorisée' using errcode='42501';
 end if;
 if p_party is null or p_party not in ('sender','recipient') or p_expected_contact is null
  or pg_column_size(p_expected_contact)>4000 or p_contact is null or pg_column_size(p_contact)>4000
  or reason is null or length(reason) not between 3 and 120 or reason ~ '[[:cntrl:]]' then
  raise exception 'Correction invalide' using errcode='22023';
 end if;
 select * into p from cp_private.parcels where id=p_parcel_id and origin_site_id=a.site_id for update;
 if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
 a:=cp_private.actor();
 if a.role is distinct from 'agency' or a.site_id is distinct from p.origin_site_id then
  raise exception 'Correction non autorisée' using errcode='42501';
 end if;
 if privileged then perform cp_private.require_tata_admin();
 elsif not coalesce(cp_private.can_correct_parcel_contacts(p.origin_site_id),false) then
  raise exception 'Correction non autorisée' using errcode='42501';
 end if;
 if p.stage>3 or p.deposit_receipt_id is not null or (not privileged and p.stage<>0) then
  raise exception 'CP_CONTACTS_LOCKED' using errcode='55000';
 end if;
 old:=p.data->p_party;
 if cp_private.status(p.stage) is distinct from p_expected_status or old is distinct from p_expected_contact then
  raise exception 'CP_PARCEL_CONTACTS_STALE' using errcode='40001';
 end if;
 clean:=cp_private.clean_address(p_contact);
 country:=cp_private.declaration_country_zone(clean->>'country');
 if country is null or (old ? 'country' and country is distinct from cp_private.declaration_country_zone(old->>'country')) then
  raise exception 'CP_PARCEL_CONTACTS_COUNTRY' using errcode='22023';
 end if;
 if length(clean->>'name')>64 or length(clean->>'address')>64 or length(clean->>'city')>40
  or length(clean->>'postalCode')>16 or length(clean->>'country')>40 or length(clean->>'phone')>32
  or (cp_private.contact_fold(clean->>'country')='france' and coalesce(clean->>'postalCode','') !~ '^[0-9]{5}$') then
  raise exception 'Adresse invalide' using errcode='22023';
 end if;
 if clean is not distinct from old then return cp_private.parcel_view(p,'agency'); end if;
 insert into cp_private.parcel_contact_revisions(parcel_id,party,previous_contact,actor_id,reason)
 values(p.id,p_party,old,a.user_id,reason);
 -- Issued group forms never enter this path. Preserve the tracking ID, custody,
 -- the other contact and the customer's directory record. An updated label
 -- is printed explicitly by the agency; any pending handoff must be rescanned.
 update cp_private.parcels set data=jsonb_set(data,array[p_party],clean) where id=p.id returning * into p;
 update cp_private.pickup_clearances set revoked_at=clock_timestamp()
  where parcel_id=p.id and used_at is null and revoked_at is null;
 return cp_private.parcel_view(p,'agency');
end $$;
revoke all on function public.cp_correct_parcel_contact(uuid,text,text,jsonb,jsonb,text) from public,anon,authenticated;
grant execute on function public.cp_correct_parcel_contact(uuid,text,text,jsonb,jsonb,text) to authenticated;
commit;
