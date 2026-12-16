-- Optional paired columns preserve all historical accounts and outstanding codes.
-- cp_admin_team already serialises these rows within existing AAL2/owner scopes.
begin;
alter table cp_private.team_invites add column first_name text, add column last_name text;
alter table cp_private.actors add column first_name text, add column last_name text;
alter table cp_private.admin_invites add column first_name text, add column last_name text;
alter table cp_private.team_admins add column first_name text, add column last_name text;

create function cp_private.validate_team_name(given text,family text) returns void
language plpgsql immutable set search_path='' as $$
begin
 if given is null or family is null or char_length(btrim(given)) not between 1 and 64
   or char_length(btrim(family)) not between 1 and 64
   or given ~ '[[:cntrl:]]' or family ~ '[[:cntrl:]]' then
   raise exception 'Nom et prénom requis (64 caractères chacun maximum).' using errcode='22023';
 end if;
end $$;

-- Existing RPCs validate authorization, mailbox, uniqueness, MFA and protected
-- accounts. No partial invitation or reassignment if the subsequent write fails.
create function public.cp_admin_invite_named(p_email text,p_operator_id text,p_role text,p_site_id uuid,p_first_name text,p_last_name text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare invitation jsonb;
begin
 perform cp_private.require_tata_admin();
 perform cp_private.validate_team_name(p_first_name,p_last_name);
 invitation:=public.cp_admin_invite(p_email,p_operator_id,p_role,p_site_id);
 update cp_private.team_invites set first_name=btrim(p_first_name),last_name=btrim(p_last_name)
 where id=(invitation->>'id')::uuid;
 if not found then raise exception 'Invitation introuvable'; end if;
 return invitation;
end $$;

create function public.cp_admin_invite_owner_named(p_email text,p_first_name text,p_last_name text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare invitation jsonb;
begin
 perform cp_private.require_dev_admin();
 perform cp_private.validate_team_name(p_first_name,p_last_name);
 invitation:=public.cp_admin_invite_owner(p_email);
 update cp_private.admin_invites set first_name=btrim(p_first_name),last_name=btrim(p_last_name)
 where id=(invitation->>'id')::uuid;
 if not found then raise exception 'Invitation introuvable'; end if;
 return invitation;
end $$;

create function public.cp_admin_update_operator_named(p_user_id uuid,p_operator_id text,p_role text,p_site_id uuid,p_active boolean,p_first_name text,p_last_name text)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 perform cp_private.require_tata_admin();
 perform cp_private.validate_team_name(p_first_name,p_last_name);
 if not public.cp_admin_update_operator(p_user_id,p_operator_id,p_role,p_site_id,p_active) then return false; end if;
 update cp_private.actors set first_name=btrim(p_first_name),last_name=btrim(p_last_name) where user_id=p_user_id;
 if not found then raise exception 'Compte introuvable'; end if;
 return true;
end $$;

-- Only the existing confirmation routines can claim a code. Do not copy
-- the token, change access, or derive names from email or transport records.
create function cp_private.apply_invitation_name() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.first_name is null and new.last_name is null then return new; end if;
 perform cp_private.validate_team_name(new.first_name,new.last_name);
 if tg_table_name='team_invites' then
   update cp_private.actors set first_name=new.first_name,last_name=new.last_name
   where user_id=new.claimed_by and operator_id=new.operator_id;
 else
   update cp_private.team_admins set first_name=new.first_name,last_name=new.last_name
   where user_id=new.claimed_by and role='tata_admin';
 end if;
 if not found then raise exception 'Compte introuvable'; end if;
 return new;
end $$;
create trigger cp_operator_name after update of claimed_at on cp_private.team_invites
 for each row when (old.claimed_at is null and new.claimed_at is not null) execute function cp_private.apply_invitation_name();
create trigger cp_admin_name after update of claimed_at on cp_private.admin_invites
 for each row when (old.claimed_at is null and new.claimed_at is not null) execute function cp_private.apply_invitation_name();

revoke all on function cp_private.validate_team_name(text,text),cp_private.apply_invitation_name() from public,anon,authenticated;
revoke all on function public.cp_admin_invite_named(text,text,text,uuid,text,text),
 public.cp_admin_invite_owner_named(text,text,text),public.cp_admin_update_operator_named(uuid,text,text,uuid,boolean,text,text) from public,anon,authenticated;
grant execute on function public.cp_admin_invite_named(text,text,text,uuid,text,text),
 public.cp_admin_invite_owner_named(text,text,text),public.cp_admin_update_operator_named(uuid,text,text,uuid,boolean,text,text) to authenticated;
commit;
