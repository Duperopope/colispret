begin;
-- Opt-in from the updated UI. In-flight requests from an older client keep
-- their existing document edition. Historical deposit events are untouched.
create or replace function cp_private.advance_parcel_status(p_id uuid,p_expected_status text,p_expected_revision integer,
  p_location text,p_receipt_given boolean,p_scanned_id uuid,p_proof jsonb,p_receipt_terms text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; n integer;
  loc text:=''; x jsonb:='{}'::jsonb; k text; t timestamptz;
begin
  if a.user_id is null then raise exception 'Compte opérateur requis' using errcode='42501'; end if;
  select * into p from cp_private.parcels where id=p_id for update;
  if not found or not cp_private.visible(a,p) then raise exception 'Colis inaccessible' using errcode='42501'; end if;
  if p.status_revision is distinct from coalesce(p_expected_revision,0) then
    raise exception 'parcel_status_stale' using errcode='40001';
  end if;
  n:=p.stage+1;
  if p_receipt_terms is not null and (n<>1 or p_receipt_terms<>'TG-DEPOT-02-CONSIGNES') then
    raise exception 'Édition du bon de dépôt inconnue pour cette étape' using errcode='22023';
  end if;
  if not (
     (n between 1 and 3 and a.role='agency' and p.origin_site_id=a.site_id) or
     (n between 4 and 5 and a.role='carrier' and p.carrier_user_id=a.user_id and p.origin_site_id=a.site_id) or
     (n between 6 and 7 and a.role='depot' and p.depot_site_id=a.site_id)
  ) then raise exception 'Étape non autorisée' using errcode='42501'; end if;
  if cp_private.status(p.stage) is distinct from p_expected_status then
    raise exception 'Colis modifié depuis votre lecture. Rechargez la liste.' using errcode='40001';
  end if;
  if n in (3,6) then
    if p_location is null or char_length(btrim(p_location)) not between 1 and 80 or p_location ~ '[[:cntrl:]]' then
      raise exception 'Lieu invalide' using errcode='22023';
    end if;
    loc:=btrim(p_location);
  end if;
  if n=1 then
    if p_receipt_given is distinct from true then raise exception 'Confirmez la remise du bon' using errcode='22023'; end if;
    x:=jsonb_build_object('receiptGiven',true,'termsVersion',coalesce(p_receipt_terms,'TG-DEPOT-01-PROJET'));
  elsif n in (3,4,6) then
    if p_scanned_id is distinct from p.id then raise exception 'QR du colis requis' using errcode='22023'; end if;
    x:=jsonb_build_object('scannedId',p_scanned_id);
  elsif n=7 then
    if p_scanned_id is distinct from p.id then
      raise exception 'CP_WITHDRAWAL_QR_REQUIRED' using errcode='22023';
    end if;
    if jsonb_typeof(p_proof) is distinct from 'object' or pg_column_size(p_proof)>1024 then
      raise exception 'Preuve de remise invalide' using errcode='22023';
    end if;
    if p_proof->>'shipmentId' is distinct from p.id::text or p_proof->'identityChecked' is distinct from 'true'::jsonb
       or (select count(*) from jsonb_object_keys(p_proof))<>5 then
      raise exception 'Preuve de remise invalide' using errcode='22023';
    end if;
    foreach k in array array['photoSha256','signatureSha256','archiveSha256'] loop
       if jsonb_typeof(p_proof->k) is distinct from 'string' or (p_proof->>k) !~ '^[a-f0-9]{64}$' then
         raise exception 'Preuve de remise invalide' using errcode='22023';
       end if;
    end loop;
    if (select count(distinct value) from jsonb_each_text(p_proof) where key in ('photoSha256','signatureSha256','archiveSha256'))<>3 then
      raise exception 'Preuve de remise invalide' using errcode='22023';
    end if;
    x:=jsonb_build_object('proof',p_proof,'scannedId',p_scanned_id);
  end if;
  select greatest(clock_timestamp(),p.created_at,max(e.at),
   (select max(c.at) from cp_private.parcel_status_corrections c where c.parcel_id=p.id)) into t
  from cp_private.current_parcel_events(p.id) e;
  if n in (2,3) and exists(select from cp_private.events e where e.parcel_id=p.id and e.stage=n) then
    insert into cp_private.parcel_event_replays(parcel_id,stage,generation,at,user_id,operator_id,role,site_id,location,extra)
      values(p.id,n,p.status_revision,t,a.user_id,a.operator_id,a.role,a.site_id,loc,x);
  else
    insert into cp_private.events(parcel_id,stage,at,user_id,operator_id,role,site_id,location,extra)
      values(p.id,n,t,a.user_id,a.operator_id,a.role,a.site_id,loc,x);
  end if;
  update cp_private.parcels set stage=n where id=p.id returning * into p;
  return cp_private.parcel_view(p,a.role);
end $$;

create or replace function cp_private.advance_parcel_status(p_id uuid,p_expected_status text,p_expected_revision integer,
 p_location text,p_receipt_given boolean,p_scanned_id uuid,p_proof jsonb)
returns jsonb language sql security definer set search_path='' as $$
 select cp_private.advance_parcel_status(p_id,p_expected_status,p_expected_revision,p_location,p_receipt_given,p_scanned_id,p_proof,null)
$$;
create function public.cp_advance_parcel(p_id uuid,p_expected_status text,p_expected_revision integer,
 p_receipt_given boolean,p_receipt_terms text)
returns jsonb language sql security definer set search_path='' as $$
 select cp_private.advance_parcel_status(p_id,p_expected_status,p_expected_revision,null,p_receipt_given,null,null,p_receipt_terms)
$$;
revoke all on function cp_private.advance_parcel_status(uuid,text,integer,text,boolean,uuid,jsonb,text),
 public.cp_advance_parcel(uuid,text,integer,boolean,text) from public,anon,authenticated;
grant execute on function public.cp_advance_parcel(uuid,text,integer,boolean,text) to authenticated;
commit;
