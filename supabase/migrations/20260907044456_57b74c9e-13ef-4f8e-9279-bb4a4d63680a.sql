create extension if not exists pgcrypto with schema extensions;

-- 1. profile email ---------------------------------------------------------
alter table public.profiles add column if not exists email text;

update public.profiles p
set email = lower(u.email)
from auth.users u
where u.id = p.id and p.email is distinct from lower(u.email) and u.email is not null;

create unique index if not exists profiles_email_lower_key on public.profiles (lower(email)) where email is not null;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  insert into public.profiles (id, full_name, display_name, timezone, locale, email)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      split_part(coalesce(new.email, 'member@unknown'), '@', 1)
    ),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'timezone', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'locale', '')), ''),
    lower(nullif(trim(coalesce(new.email, '')), ''))
  )
  on conflict (id) do update set email = coalesce(public.profiles.email, excluded.email);
  return new;
end;
$$;

-- 2. invitation schema -----------------------------------------------------
alter table public.organization_invitations add column if not exists job_title text;

create unique index if not exists organization_invitations_pending_email_key
  on public.organization_invitations (organization_id, lower(email))
  where status = 'pending';

create table if not exists public.organization_invitation_workspaces (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.organization_invitations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (invitation_id, workspace_id)
);

create table if not exists public.organization_invitation_teams (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid not null references public.organization_invitations(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (invitation_id, team_id)
);

grant select, insert, update, delete on public.organization_invitation_workspaces to authenticated;
grant all on public.organization_invitation_workspaces to service_role;
grant select, insert, update, delete on public.organization_invitation_teams to authenticated;
grant all on public.organization_invitation_teams to service_role;

alter table public.organization_invitation_workspaces enable row level security;
alter table public.organization_invitation_teams enable row level security;

drop policy if exists invitation_workspaces_manage_owner_admin on public.organization_invitation_workspaces;
create policy invitation_workspaces_manage_owner_admin
on public.organization_invitation_workspaces
for all to authenticated
using (
  exists (
    select 1 from public.organization_invitations i
    where i.id = invitation_id
      and private.has_org_role(i.organization_id, array['owner','admin'])
  )
)
with check (
  exists (
    select 1 from public.organization_invitations i
    where i.id = invitation_id
      and private.has_org_role(i.organization_id, array['owner','admin'])
  )
);

drop policy if exists invitation_teams_manage_owner_admin on public.organization_invitation_teams;
create policy invitation_teams_manage_owner_admin
on public.organization_invitation_teams
for all to authenticated
using (
  exists (
    select 1 from public.organization_invitations i
    where i.id = invitation_id
      and private.has_org_role(i.organization_id, array['owner','admin'])
  )
)
with check (
  exists (
    select 1 from public.organization_invitations i
    where i.id = invitation_id
      and private.has_org_role(i.organization_id, array['owner','admin'])
  )
);

-- 3. token helper ----------------------------------------------------------
create or replace function private.invitation_token_hash(_token text)
returns text
language sql
immutable
set search_path to ''
as $$
  select encode(extensions.digest(convert_to(coalesce(_token, ''), 'UTF8'), 'sha256'), 'hex');
$$;

-- 4. create invitation -----------------------------------------------------
create or replace function public.create_organization_invitation(
  p_organization_id uuid,
  p_email text,
  p_role org_role,
  p_employment_type employment_type default 'employee',
  p_job_title text default null,
  p_workspace_ids uuid[] default '{}',
  p_team_ids uuid[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  v_actor public.organization_memberships%rowtype;
  v_email text;
  v_token text;
  v_hash text;
  v_expires timestamptz := now() + interval '7 days';
  v_invitation_id uuid;
  v_ws uuid;
  v_team uuid;
begin
  if uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  select * into v_actor
  from public.organization_memberships
  where organization_id = p_organization_id and user_id = uid and status = 'active';
  if not found or v_actor.role not in ('owner','admin') then
    raise exception 'You do not have permission to invite members' using errcode = '42501';
  end if;

  if p_role = 'owner' then
    raise exception 'You cannot invite another owner' using errcode = '42501';
  end if;
  if v_actor.role = 'admin' and p_role = 'admin' then
    raise exception 'Admins cannot invite other admins' using errcode = '42501';
  end if;

  v_email := lower(trim(coalesce(p_email, '')));
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Enter a valid email address';
  end if;

  if exists (
    select 1 from public.organization_memberships m
    join public.profiles pr on pr.id = m.user_id
    where m.organization_id = p_organization_id
      and m.status in ('active','invited','suspended')
      and lower(pr.email) = v_email
  ) then
    raise exception 'This person is already a member of this organization';
  end if;

  if p_workspace_ids is not null and array_length(p_workspace_ids, 1) is not null then
    if exists (
      select 1 from unnest(p_workspace_ids) w(id)
      where not exists (
        select 1 from public.workspaces ws
        where ws.id = w.id and ws.organization_id = p_organization_id and ws.deleted_at is null
      )
    ) then
      raise exception 'Selected workspace does not belong to this organization' using errcode = '42501';
    end if;
  end if;

  if p_team_ids is not null and array_length(p_team_ids, 1) is not null then
    if exists (
      select 1 from unnest(p_team_ids) t(id)
      where not exists (
        select 1 from public.teams tm
        where tm.id = t.id and tm.organization_id = p_organization_id and tm.deleted_at is null
          and (
            p_workspace_ids is null
            or array_length(p_workspace_ids, 1) is null
            or tm.workspace_id = any(p_workspace_ids)
          )
      )
    ) then
      raise exception 'Selected team is not available for this organization or workspace' using errcode = '42501';
    end if;
  end if;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_hash := private.invitation_token_hash(v_token);

  select id into v_invitation_id
  from public.organization_invitations
  where organization_id = p_organization_id and lower(email) = v_email and status = 'pending'
  limit 1;

  if v_invitation_id is null then
    insert into public.organization_invitations (
      organization_id, workspace_id, email, role, employment_type, job_title,
      invited_by_membership_id, token_hash, status, expires_at
    )
    values (
      p_organization_id,
      (select w.id from unnest(coalesce(p_workspace_ids, '{}')) w(id) limit 1),
      v_email, p_role, coalesce(p_employment_type, 'employee'), nullif(trim(coalesce(p_job_title, '')), ''),
      v_actor.id, v_hash, 'pending', v_expires
    )
    returning id into v_invitation_id;
  else
    update public.organization_invitations
    set role = p_role,
        employment_type = coalesce(p_employment_type, 'employee'),
        job_title = nullif(trim(coalesce(p_job_title, '')), ''),
        invited_by_membership_id = v_actor.id,
        token_hash = v_hash,
        expires_at = v_expires,
        workspace_id = (select w.id from unnest(coalesce(p_workspace_ids, '{}')) w(id) limit 1)
    where id = v_invitation_id;

    delete from public.organization_invitation_workspaces where invitation_id = v_invitation_id;
    delete from public.organization_invitation_teams where invitation_id = v_invitation_id;
  end if;

  foreach v_ws in array coalesce(p_workspace_ids, '{}') loop
    insert into public.organization_invitation_workspaces (invitation_id, workspace_id)
    values (v_invitation_id, v_ws) on conflict do nothing;
  end loop;

  foreach v_team in array coalesce(p_team_ids, '{}') loop
    insert into public.organization_invitation_teams (invitation_id, team_id)
    values (v_invitation_id, v_team) on conflict do nothing;
  end loop;

  insert into public.audit_logs (organization_id, actor_membership_id, entity_type, entity_id, action, new_values, metadata)
  values (p_organization_id, v_actor.id, 'organization_invitation', v_invitation_id, 'member_invited',
          jsonb_build_object('email', v_email, 'role', p_role, 'employment_type', coalesce(p_employment_type,'employee')),
          jsonb_build_object('workspaces', coalesce(p_workspace_ids, '{}'), 'teams', coalesce(p_team_ids, '{}')));

  return jsonb_build_object('invitation_id', v_invitation_id, 'token', v_token, 'expires_at', v_expires, 'email', v_email);
end;
$$;

-- 5. resend / revoke -------------------------------------------------------
create or replace function public.resend_organization_invitation(p_invitation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  v_inv public.organization_invitations%rowtype;
  v_actor public.organization_memberships%rowtype;
  v_token text;
  v_expires timestamptz := now() + interval '7 days';
begin
  if uid is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  select * into v_inv from public.organization_invitations where id = p_invitation_id;
  if not found then raise exception 'Invitation not found' using errcode = '42501'; end if;

  select * into v_actor from public.organization_memberships
  where organization_id = v_inv.organization_id and user_id = uid and status = 'active';
  if not found or v_actor.role not in ('owner','admin') then
    raise exception 'You do not have permission to manage invitations' using errcode = '42501';
  end if;
  if v_inv.status <> 'pending' then
    raise exception 'Only pending invitations can be resent';
  end if;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  update public.organization_invitations
  set token_hash = private.invitation_token_hash(v_token), expires_at = v_expires
  where id = p_invitation_id;

  insert into public.audit_logs (organization_id, actor_membership_id, entity_type, entity_id, action, new_values)
  values (v_inv.organization_id, v_actor.id, 'organization_invitation', p_invitation_id, 'invitation_resent',
          jsonb_build_object('expires_at', v_expires));

  return jsonb_build_object('invitation_id', p_invitation_id, 'token', v_token, 'expires_at', v_expires, 'email', v_inv.email);
end;
$$;

create or replace function public.revoke_organization_invitation(p_invitation_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  v_inv public.organization_invitations%rowtype;
  v_actor public.organization_memberships%rowtype;
begin
  if uid is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  select * into v_inv from public.organization_invitations where id = p_invitation_id;
  if not found then raise exception 'Invitation not found' using errcode = '42501'; end if;

  select * into v_actor from public.organization_memberships
  where organization_id = v_inv.organization_id and user_id = uid and status = 'active';
  if not found or v_actor.role not in ('owner','admin') then
    raise exception 'You do not have permission to manage invitations' using errcode = '42501';
  end if;
  if v_inv.status <> 'pending' then
    raise exception 'Only pending invitations can be revoked';
  end if;

  update public.organization_invitations
  set status = 'revoked', token_hash = null
  where id = p_invitation_id;

  insert into public.audit_logs (organization_id, actor_membership_id, entity_type, entity_id, action, old_values)
  values (v_inv.organization_id, v_actor.id, 'organization_invitation', p_invitation_id, 'invitation_revoked',
          jsonb_build_object('status', 'pending'));

  return jsonb_build_object('invitation_id', p_invitation_id, 'status', 'revoked');
end;
$$;

-- 6. public preview --------------------------------------------------------
create or replace function public.get_invitation_preview(p_token text)
returns jsonb
language plpgsql
security definer
stable
set search_path to ''
as $$
declare
  v_inv public.organization_invitations%rowtype;
  v_org public.organizations%rowtype;
  v_inviter text;
begin
  if coalesce(trim(p_token), '') = '' then
    return jsonb_build_object('status', 'invalid');
  end if;

  select * into v_inv from public.organization_invitations
  where token_hash = private.invitation_token_hash(p_token)
  limit 1;

  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;

  if v_inv.status = 'revoked' then return jsonb_build_object('status', 'revoked'); end if;
  if v_inv.status = 'accepted' then return jsonb_build_object('status', 'accepted'); end if;
  if v_inv.status <> 'pending' or v_inv.expires_at is null or v_inv.expires_at <= now() then
    return jsonb_build_object('status', 'expired');
  end if;

  select * into v_org from public.organizations where id = v_inv.organization_id;
  if v_org.status <> 'active' or v_org.deleted_at is not null then
    return jsonb_build_object('status', 'unavailable');
  end if;

  select coalesce(pr.display_name, pr.full_name) into v_inviter
  from public.organization_memberships m
  join public.profiles pr on pr.id = m.user_id
  where m.id = v_inv.invited_by_membership_id;

  return jsonb_build_object(
    'status', 'pending',
    'organization_name', v_org.name,
    'organization_logo_url', v_org.logo_url,
    'email', v_inv.email,
    'role', v_inv.role,
    'employment_type', v_inv.employment_type,
    'inviter_name', v_inviter,
    'expires_at', v_inv.expires_at
  );
end;
$$;

-- 7. accept ----------------------------------------------------------------
create or replace function public.accept_organization_invitation(p_token text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  v_email text;
  v_inv public.organization_invitations%rowtype;
  v_membership public.organization_memberships%rowtype;
  v_membership_id uuid;
  v_ws uuid;
  v_team uuid;
  v_workspace_ids uuid[];
begin
  if uid is null then raise exception 'Not authenticated' using errcode = '42501'; end if;

  select lower(u.email) into v_email from auth.users u where u.id = uid;
  if v_email is null then raise exception 'Your account has no email address' using errcode = '42501'; end if;

  select * into v_inv from public.organization_invitations
  where token_hash = private.invitation_token_hash(p_token)
  for update;

  if not found then
    raise exception 'This invitation link is not valid' using errcode = '42501';
  end if;

  if lower(v_inv.email) <> v_email then
    raise exception 'This invitation was sent to a different email address' using errcode = '42501';
  end if;

  if v_inv.status = 'accepted' then
    select * into v_membership from public.organization_memberships
    where organization_id = v_inv.organization_id and user_id = uid;
    return jsonb_build_object('result', 'already_accepted', 'organization_id', v_inv.organization_id,
                              'organization_membership_id', v_membership.id);
  end if;
  if v_inv.status = 'revoked' then raise exception 'This invitation is no longer available' using errcode = '42501'; end if;
  if v_inv.status <> 'pending' or v_inv.expires_at is null or v_inv.expires_at <= now() then
    raise exception 'This invitation has expired' using errcode = '42501';
  end if;

  insert into public.profiles (id, full_name, email)
  select uid,
         coalesce(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(v_email, '@', 1)),
         v_email
  from auth.users u where u.id = uid
  on conflict (id) do update set email = coalesce(public.profiles.email, excluded.email);

  select * into v_membership from public.organization_memberships
  where organization_id = v_inv.organization_id and user_id = uid;

  perform set_config('app.membership_role_change', 'on', true);

  if v_membership.id is null then
    insert into public.organization_memberships (
      organization_id, user_id, role, employment_type, status, job_title, joined_at
    ) values (
      v_inv.organization_id, uid, v_inv.role, v_inv.employment_type, 'active', v_inv.job_title, now()
    ) returning id into v_membership_id;
  else
    v_membership_id := v_membership.id;
    if v_membership.role <> 'owner' then
      update public.organization_memberships
      set role = v_inv.role,
          employment_type = v_inv.employment_type,
          job_title = coalesce(v_inv.job_title, job_title),
          status = 'active',
          joined_at = coalesce(joined_at, now())
      where id = v_membership_id;
    end if;
  end if;

  perform set_config('app.membership_role_change', 'off', true);

  select array_agg(workspace_id) into v_workspace_ids
  from public.organization_invitation_workspaces where invitation_id = v_inv.id;

  foreach v_ws in array coalesce(v_workspace_ids, '{}') loop
    insert into public.workspace_memberships (workspace_id, organization_membership_id, status)
    values (v_ws, v_membership_id, 'active')
    on conflict (workspace_id, organization_membership_id)
    do update set status = 'active';
  end loop;

  for v_team in select team_id from public.organization_invitation_teams where invitation_id = v_inv.id loop
    insert into public.team_members (team_id, organization_membership_id)
    values (v_team, v_membership_id)
    on conflict (team_id, organization_membership_id) do nothing;
  end loop;

  insert into public.member_work_settings (organization_membership_id, weekly_capacity_minutes, timezone)
  select v_membership_id,
         coalesce((select s.default_weekly_capacity_minutes from public.organization_settings s
                   where s.organization_id = v_inv.organization_id), 2400),
         (select o.default_timezone from public.organizations o where o.id = v_inv.organization_id)
  on conflict (organization_membership_id) do nothing;

  update public.organization_invitations
  set status = 'accepted', accepted_at = now(), token_hash = null
  where id = v_inv.id;

  insert into public.audit_logs (organization_id, actor_membership_id, entity_type, entity_id, action, new_values)
  values (v_inv.organization_id, v_membership_id, 'organization_invitation', v_inv.id, 'invitation_accepted',
          jsonb_build_object('role', v_inv.role, 'email', v_email));

  return jsonb_build_object(
    'result', 'accepted',
    'organization_id', v_inv.organization_id,
    'organization_membership_id', v_membership_id,
    'workspace_ids', coalesce(v_workspace_ids, '{}')
  );
end;
$$;

-- 8. member management -----------------------------------------------------
create or replace function private.assert_member_manageable(_membership_id uuid)
returns public.organization_memberships
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  v_target public.organization_memberships%rowtype;
  v_actor public.organization_memberships%rowtype;
begin
  if uid is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  select * into v_target from public.organization_memberships where id = _membership_id;
  if not found then raise exception 'Member not found' using errcode = '42501'; end if;

  select * into v_actor from public.organization_memberships
  where organization_id = v_target.organization_id and user_id = uid and status = 'active';
  if not found or v_actor.role not in ('owner','admin') then
    raise exception 'You do not have permission to manage members' using errcode = '42501';
  end if;
  if v_target.role = 'owner' then
    raise exception 'The organization owner cannot be modified here' using errcode = '42501';
  end if;
  if v_actor.role = 'admin' and v_target.role = 'admin' then
    raise exception 'Admins cannot manage other admins' using errcode = '42501';
  end if;
  if v_actor.id = v_target.id then
    raise exception 'You cannot perform this action on your own membership' using errcode = '42501';
  end if;
  return v_actor;
end;
$$;

create or replace function public.update_member_details(
  p_membership_id uuid,
  p_employment_type employment_type default null,
  p_job_title text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor public.organization_memberships%rowtype;
  v_target public.organization_memberships%rowtype;
begin
  v_actor := private.assert_member_manageable(p_membership_id);
  select * into v_target from public.organization_memberships where id = p_membership_id;

  update public.organization_memberships
  set employment_type = coalesce(p_employment_type, employment_type),
      job_title = nullif(trim(coalesce(p_job_title, job_title, '')), '')
  where id = p_membership_id;

  insert into public.audit_logs (organization_id, actor_membership_id, entity_type, entity_id, action, old_values, new_values)
  values (v_target.organization_id, v_actor.id, 'organization_membership', p_membership_id, 'member_updated',
          jsonb_build_object('employment_type', v_target.employment_type, 'job_title', v_target.job_title),
          jsonb_build_object('employment_type', coalesce(p_employment_type, v_target.employment_type), 'job_title', p_job_title));

  return jsonb_build_object('membership_id', p_membership_id);
end;
$$;

create or replace function public.set_member_status(p_membership_id uuid, p_status membership_status)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor public.organization_memberships%rowtype;
  v_target public.organization_memberships%rowtype;
  v_timer public.active_timers%rowtype;
  v_action text;
begin
  if p_status not in ('active','suspended','removed') then
    raise exception 'Unsupported membership status';
  end if;
  v_actor := private.assert_member_manageable(p_membership_id);
  select * into v_target from public.organization_memberships where id = p_membership_id;

  if p_status in ('suspended','removed') then
    for v_timer in select * from public.active_timers where organization_membership_id = p_membership_id loop
      insert into public.time_entries (
        organization_id, workspace_id, organization_membership_id, project_id, task_id,
        entry_date, started_at, ended_at, duration_seconds, description, note, source, billable
      ) values (
        v_timer.organization_id, v_timer.workspace_id, p_membership_id, v_timer.project_id, v_timer.task_id,
        (v_timer.started_at at time zone 'UTC')::date, v_timer.started_at, now(),
        greatest(0, extract(epoch from (now() - v_timer.started_at))::bigint),
        v_timer.description, v_timer.note, 'admin_adjustment', true
      );
      delete from public.active_timers where id = v_timer.id;
      insert into public.audit_logs (organization_id, workspace_id, actor_membership_id, entity_type, entity_id, action, metadata)
      values (v_timer.organization_id, v_timer.workspace_id, v_actor.id, 'active_timer', v_timer.id, 'timer_stopped_administratively',
              jsonb_build_object('reason', p_status::text));
    end loop;

    update public.workspace_memberships set status = 'inactive' where organization_membership_id = p_membership_id;
    if p_status = 'removed' then
      delete from public.team_members where organization_membership_id = p_membership_id;
      delete from public.project_members where organization_membership_id = p_membership_id;
    end if;
  end if;

  update public.organization_memberships set status = p_status where id = p_membership_id;

  v_action := case p_status when 'suspended' then 'member_suspended'
                            when 'removed' then 'member_removed'
                            else 'member_reactivated' end;

  insert into public.audit_logs (organization_id, actor_membership_id, entity_type, entity_id, action, old_values, new_values)
  values (v_target.organization_id, v_actor.id, 'organization_membership', p_membership_id, v_action,
          jsonb_build_object('status', v_target.status), jsonb_build_object('status', p_status));

  return jsonb_build_object('membership_id', p_membership_id, 'status', p_status);
end;
$$;

create or replace function public.set_member_workspace_access(p_membership_id uuid, p_workspace_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor public.organization_memberships%rowtype;
  v_target public.organization_memberships%rowtype;
  v_ws uuid;
begin
  v_actor := private.assert_member_manageable(p_membership_id);
  select * into v_target from public.organization_memberships where id = p_membership_id;

  if exists (
    select 1 from unnest(coalesce(p_workspace_ids, '{}')) w(id)
    where not exists (
      select 1 from public.workspaces ws where ws.id = w.id and ws.organization_id = v_target.organization_id
    )
  ) then
    raise exception 'Selected workspace does not belong to this organization' using errcode = '42501';
  end if;

  update public.workspace_memberships
  set status = 'inactive'
  where organization_membership_id = p_membership_id
    and not (workspace_id = any(coalesce(p_workspace_ids, '{}')));

  foreach v_ws in array coalesce(p_workspace_ids, '{}') loop
    insert into public.workspace_memberships (workspace_id, organization_membership_id, status)
    values (v_ws, p_membership_id, 'active')
    on conflict (workspace_id, organization_membership_id) do update set status = 'active';
  end loop;

  insert into public.audit_logs (organization_id, actor_membership_id, entity_type, entity_id, action, new_values)
  values (v_target.organization_id, v_actor.id, 'organization_membership', p_membership_id, 'workspace_access_updated',
          jsonb_build_object('workspaces', coalesce(p_workspace_ids, '{}')));

  return jsonb_build_object('membership_id', p_membership_id);
end;
$$;

create or replace function public.set_member_teams(p_membership_id uuid, p_team_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor public.organization_memberships%rowtype;
  v_target public.organization_memberships%rowtype;
  v_team uuid;
begin
  v_actor := private.assert_member_manageable(p_membership_id);
  select * into v_target from public.organization_memberships where id = p_membership_id;

  if exists (
    select 1 from unnest(coalesce(p_team_ids, '{}')) t(id)
    where not exists (
      select 1 from public.teams tm where tm.id = t.id and tm.organization_id = v_target.organization_id
    )
  ) then
    raise exception 'Selected team does not belong to this organization' using errcode = '42501';
  end if;

  delete from public.team_members tmm
  using public.teams tt
  where tmm.team_id = tt.id
    and tmm.organization_membership_id = p_membership_id
    and tt.organization_id = v_target.organization_id
    and not (tmm.team_id = any(coalesce(p_team_ids, '{}')));

  foreach v_team in array coalesce(p_team_ids, '{}') loop
    insert into public.team_members (team_id, organization_membership_id)
    values (v_team, p_membership_id) on conflict do nothing;
  end loop;

  insert into public.audit_logs (organization_id, actor_membership_id, entity_type, entity_id, action, new_values)
  values (v_target.organization_id, v_actor.id, 'organization_membership', p_membership_id, 'team_membership_updated',
          jsonb_build_object('teams', coalesce(p_team_ids, '{}')));

  return jsonb_build_object('membership_id', p_membership_id);
end;
$$;

create or replace function public.active_member_count(p_organization_id uuid)
returns integer
language sql
stable
security definer
set search_path to ''
as $$
  select count(*)::int
  from public.organization_memberships m
  where m.organization_id = p_organization_id
    and m.status = 'active'
    and private.is_org_member(p_organization_id);
$$;

-- 9. grants ----------------------------------------------------------------
revoke all on function public.create_organization_invitation(uuid, text, org_role, employment_type, text, uuid[], uuid[]) from public, anon;
revoke all on function public.resend_organization_invitation(uuid) from public, anon;
revoke all on function public.revoke_organization_invitation(uuid) from public, anon;
revoke all on function public.accept_organization_invitation(text) from public, anon;
revoke all on function public.update_member_details(uuid, employment_type, text) from public, anon;
revoke all on function public.set_member_status(uuid, membership_status) from public, anon;
revoke all on function public.set_member_workspace_access(uuid, uuid[]) from public, anon;
revoke all on function public.set_member_teams(uuid, uuid[]) from public, anon;
revoke all on function public.active_member_count(uuid) from public, anon;
revoke all on function private.assert_member_manageable(uuid) from public, anon, authenticated;
revoke all on function private.invitation_token_hash(text) from public, anon, authenticated;
revoke all on function public.get_invitation_preview(text) from public;

grant execute on function public.create_organization_invitation(uuid, text, org_role, employment_type, text, uuid[], uuid[]) to authenticated;
grant execute on function public.resend_organization_invitation(uuid) to authenticated;
grant execute on function public.revoke_organization_invitation(uuid) to authenticated;
grant execute on function public.accept_organization_invitation(text) to authenticated;
grant execute on function public.update_member_details(uuid, employment_type, text) to authenticated;
grant execute on function public.set_member_status(uuid, membership_status) to authenticated;
grant execute on function public.set_member_workspace_access(uuid, uuid[]) to authenticated;
grant execute on function public.set_member_teams(uuid, uuid[]) to authenticated;
grant execute on function public.active_member_count(uuid) to authenticated;
grant execute on function public.get_invitation_preview(text) to anon, authenticated;