begin;
-- Keep the five-argument RPC intact for installed clients. The selected
-- destination is a sixth required argument, never a free-order stage setter.
create or replace function cp_private.parcel_status_options(p cp_private.parcels,a cp_private.actors,admin boolean,t timestamptz)
returns jsonb language sql stable set search_path='' as $$
 with latest as (
  select e.user_id,e.at from cp_private.current_parcel_events(p.id) e where e.stage=p.stage
 ), decision as (
  select case
   when p.stage>=4 then 'stage_locked'
   when p.stage not in (2,3) then 'no_reversible_stage'
   when p.operational_hold then 'hold_active'
   when not exists(select 1 from latest) then 'event_missing'
   when not admin and not exists(select 1 from latest l where l.user_id=a.user_id and t>=l.at and t<l.at+interval '5 minutes') then 'not_own_recent'
   else null end as blocked
 ), history as (
  select c.revision,c.stage,c.operator_id,c.at,c.reason,
   coalesce(f.at,r.at) original_at,coalesce(f.operator_id,r.operator_id) original_operator,
   coalesce(f.location,r.location) original_location
  from cp_private.parcel_status_corrections c
  left join cp_private.events f on f.parcel_id=c.parcel_id and f.stage=c.stage and c.event_generation=0
  left join cp_private.parcel_event_replays r on r.parcel_id=c.parcel_id and r.stage=c.stage and r.generation=c.event_generation
  where c.parcel_id=p.id and (admin or c.actor_id=a.user_id)
  order by c.revision desc limit 20
 )
 select jsonb_build_object('status',cp_private.status(p.stage),'revision',p.status_revision,
  'eligible',d.blocked is null,'blocked',d.blocked,
  'target',case when d.blocked is null then cp_private.status(p.stage-1) end,
  'targets',case when d.blocked is not null then '[]'::jsonb
    when admin and p.stage=3 and exists(select from cp_private.current_parcel_events(p.id) e where e.stage=2)
    then jsonb_build_array(cp_private.status(2),cp_private.status(1))
    else jsonb_build_array(cp_private.status(p.stage-1)) end,
  'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.revision desc) from history h),'[]'::jsonb))
 from decision d
$$;

create function public.cp_correct_parcel_status(
 p_parcel_id uuid,p_expected_status text,p_expected_revision integer,p_reason text,p_confirmed_in_office boolean,p_target_status text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare a cp_private.actors:=cp_private.actor(); p cp_private.parcels; decision jsonb; entry record; target integer; revision integer;
 admin boolean; t timestamptz; reason text:=btrim(p_reason);
begin
 if a.user_id is null or a.role<>'agency' then raise exception 'Bureau requis' using errcode='42501'; end if;
 select * into p from cp_private.parcels x where x.id=p_parcel_id and x.origin_site_id=a.site_id for update;
 if not found then raise exception 'Colis inaccessible' using errcode='42501'; end if;
 a:=cp_private.actor();
 if a.user_id is null or a.role<>'agency' or a.site_id is distinct from p.origin_site_id
 then raise exception 'Bureau requis' using errcode='42501'; end if;
 admin:=coalesce(cp_private.admin_role() in ('dev_admin','tata_admin') and auth.jwt()->>'aal'='aal2',false);
 if p.status_revision is distinct from p_expected_revision or cp_private.status(p.stage) is distinct from p_expected_status
 then raise exception 'parcel_status_stale' using errcode='40001'; end if;
 if p_confirmed_in_office is distinct from true or reason is null or char_length(reason) not between 3 and 120 or reason ~ '[[:cntrl:]]'
 then raise exception 'Motif et présence du colis requis' using errcode='22023'; end if;
 if exists(select from cp_private.events x where x.parcel_id=p.id and x.stage>=4)
 then raise exception 'Remise déjà enregistrée' using errcode='55000'; end if;
 t:=clock_timestamp();
 decision:=cp_private.parcel_status_options(p,a,admin,t);
 if (decision->>'eligible')::boolean is distinct from true
 then raise exception 'Correction non autorisée' using errcode='42501'; end if;
 if p_target_status is null or not coalesce(decision->'targets' ? p_target_status,false)
 then raise exception 'Étape de retour non autorisée' using errcode='42501'; end if;
 target:=case p_target_status when 'received' then 1 when 'labelled' then 2 end;
 if target is null or target>=p.stage then raise exception 'Étape de retour non autorisée' using errcode='42501'; end if;
 revision:=p.status_revision;
 -- Insert one row per invalidated step. The final state changes once, so a
 -- parallel scan cannot observe a partial correction or replay a prior request.
 for entry in select e.stage,e.generation,e.at from cp_private.current_parcel_events(p.id) e
   where e.stage>target and e.stage<=p.stage order by e.stage desc loop
  revision:=revision+1;
  t:=greatest(t,entry.at);
  insert into cp_private.parcel_status_corrections(parcel_id,revision,stage,event_generation,actor_id,operator_id,at,reason)
  values(p.id,revision,entry.stage,entry.generation,a.user_id,a.operator_id,t,reason);
 end loop;
 if revision-p.status_revision<>p.stage-target
 then raise exception 'parcel_status_stale' using errcode='40001'; end if;
 update cp_private.pickup_clearances c set revoked_at=t
 where c.parcel_id=p.id and c.used_at is null and c.revoked_at is null;
 update cp_private.parcels x set stage=target,status_revision=revision where x.id=p.id returning * into p;
 return cp_private.parcel_view(p,a.role);
end $$;

revoke all on function public.cp_correct_parcel_status(uuid,text,integer,text,boolean,text) from public,anon,authenticated;
grant execute on function public.cp_correct_parcel_status(uuid,text,integer,text,boolean,text) to authenticated;
commit;
