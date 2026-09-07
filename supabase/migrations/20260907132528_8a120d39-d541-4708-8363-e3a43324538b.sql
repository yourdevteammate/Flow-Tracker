-- Stage 6: teams, team roles, team leadership

create type public.team_status as enum ('active', 'archived');
create type public.team_role as enum ('lead', 'member');

alter table public.teams
  add column if not exists status public.team_status not null default 'active',
  add column if not exists icon text;

alter table public.team_members
  add column if not exists team_role public.team_role not null default 'member',
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists team_members_team_membership_key
  on public.team_members (team_id, organization_membership_id);

drop trigger if exists team_members_updated_at on public.team_members;
create trigger team_members_updated_at
before update on public.team_members
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------- helpers

create or replace function private.is_team_lead(_team uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.team_members tm
    join public.teams t on t.id = tm.team_id
    join public.organization_memberships m on m.id = tm.organization_membership_id
    where tm.team_id = _team
      and t.id = _team
      and m.user_id = auth.uid()
      and m.status = 'active'
      and m.organization_id = t.organization_id
      and tm.team_role = 'lead'
  );
$$;

create or replace function private.can_manage_team(_team uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.teams t
    where t.id = _team
      and (
        private.has_org_role(t.organization_id, array['owner','admin'])
        or (
          private.has_org_role(t.organization_id, array['manager'])
          and private.can_access_workspace(t.workspace_id)
        )
      )
  )
  or private.is_team_lead(_team);
$$;

-- true only for owner/admin, or manager with workspace access (NOT team leads)
create or replace function private.can_administer_team(_team uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.teams t
    where t.id = _team
      and private.has_org_role(t.organization_id, array['owner','admin','manager'])
      and private.can_access_workspace(t.workspace_id)
  );
$$;

-- membership may join a team: same org, active, active access to the workspace
create or replace function private.team_member_eligible(_team uuid, _membership uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.teams t
    join public.organization_memberships m
      on m.id = _membership and m.organization_id = t.organization_id
    where t.id = _team
      and m.status = 'active'
      and (
        m.role in ('owner','admin')
        or exists (
          select 1 from public.workspace_memberships wm
          where wm.organization_membership_id = m.id
            and wm.workspace_id = t.workspace_id
            and wm.status = 'active'
        )
      )
  );
$$;

-- ---------------------------------------------------------------- RLS

drop policy if exists teams_select_workspace_access on public.teams;
create policy teams_select_workspace_access on public.teams
for select to authenticated
using (
  deleted_at is null
  and private.can_access_workspace(workspace_id)
  and private.current_org_role(organization_id) <> 'guest'
);

drop policy if exists team_members_select_workspace_access on public.team_members;
create policy team_members_select_workspace_access on public.team_members
for select to authenticated
using (
  exists (
    select 1 from public.teams t
    where t.id = team_members.team_id
      and private.can_access_workspace(t.workspace_id)
      and private.current_org_role(t.organization_id) <> 'guest'
  )
);

-- ---------------------------------------------------------------- RPCs

create or replace function public.create_team(
  p_workspace_id uuid,
  p_name text,
  p_description text default null,
  p_color text default null,
  p_icon text default null,
  p_lead_ids uuid[] default '{}',
  p_member_ids uuid[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_ws public.workspaces%rowtype;
  v_actor public.organization_memberships%rowtype;
  v_name text;
  v_team_id uuid;
  v_id uuid;
begin
  if uid is null then raise exception 'Not authenticated' using errcode = '42501'; end if;

  select * into v_ws from public.workspaces where id = p_workspace_id and deleted_at is null;
  if not found then raise exception 'Workspace not found' using errcode = '42501'; end if;

  select * into v_actor from public.organization_memberships
  where organization_id = v_ws.organization_id and user_id = uid and status = 'active';
  if not found or v_actor.role not in ('owner','admin','manager') then
    raise exception 'You do not have permission to create teams' using errcode = '42501';
  end if;

  if v_actor.role = 'manager' and not exists (
    select 1 from public.workspace_memberships wm
    where wm.organization_membership_id = v_actor.id
      and wm.workspace_id = p_workspace_id and wm.status = 'active'
  ) then
    raise exception 'You do not have access to this workspace' using errcode = '42501';
  end if;

  v_name := trim(coalesce(p_name, ''));
  if length(v_name) < 2 or length(v_name) > 120 then
    raise exception 'Team name must be between 2 and 120 characters';
  end if;

  if exists (
    select 1 from public.teams t
    where t.workspace_id = p_workspace_id and t.deleted_at is null
      and lower(t.name) = lower(v_name)
  ) then
    raise exception 'A team with this name already exists in this workspace';
  end if;

  insert into public.teams (organization_id, workspace_id, name, description, color, icon, status, created_by)
  values (
    v_ws.organization_id, p_workspace_id, v_name,
    nullif(trim(coalesce(p_description, '')), ''),
    nullif(trim(coalesce(p_color, '')), ''),
    nullif(trim(coalesce(p_icon, '')), ''),
    'active', uid
  )
  returning id into v_team_id;

  foreach v_id in array coalesce(p_member_ids, '{}') loop
    if private.team_member_eligible(v_team_id, v_id) then
      insert into public.team_members (team_id, organization_membership_id, team_role)
      values (v_team_id, v_id, 'member')
      on conflict (team_id, organization_membership_id) do nothing;
    end if;
  end loop;

  foreach v_id in array coalesce(p_lead_ids, '{}') loop
    if private.team_member_eligible(v_team_id, v_id) then
      insert into public.team_members (team_id, organization_membership_id, team_role)
      values (v_team_id, v_id, 'lead')
      on conflict (team_id, organization_membership_id)
      do update set team_role = 'lead';
    end if;
  end loop;

  insert into public.audit_logs (organization_id, workspace_id, actor_membership_id, entity_type, entity_id, action, new_values)
  values (v_ws.organization_id, p_workspace_id, v_actor.id, 'team', v_team_id, 'team_created',
          jsonb_build_object('name', v_name));

  return jsonb_build_object('team_id', v_team_id);
end;
$$;

create or replace function public.update_team(
  p_team_id uuid,
  p_name text default null,
  p_description text default null,
  p_color text default null,
  p_icon text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team public.teams%rowtype;
  v_actor public.organization_memberships%rowtype;
  v_name text;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  select * into v_team from public.teams where id = p_team_id and deleted_at is null;
  if not found then raise exception 'Team not found' using errcode = '42501'; end if;
  if not private.can_manage_team(p_team_id) then
    raise exception 'You do not have permission to manage this team' using errcode = '42501';
  end if;

  select * into v_actor from public.organization_memberships
  where organization_id = v_team.organization_id and user_id = auth.uid() and status = 'active';

  v_name := coalesce(nullif(trim(coalesce(p_name, '')), ''), v_team.name);
  if length(v_name) < 2 or length(v_name) > 120 then
    raise exception 'Team name must be between 2 and 120 characters';
  end if;

  update public.teams
  set name = v_name,
      description = nullif(trim(coalesce(p_description, description, '')), ''),
      color = nullif(trim(coalesce(p_color, color, '')), ''),
      icon = nullif(trim(coalesce(p_icon, icon, '')), '')
  where id = p_team_id;

  insert into public.audit_logs (organization_id, workspace_id, actor_membership_id, entity_type, entity_id, action, old_values, new_values)
  values (v_team.organization_id, v_team.workspace_id, v_actor.id, 'team', p_team_id, 'team_updated',
          jsonb_build_object('name', v_team.name, 'description', v_team.description),
          jsonb_build_object('name', v_name, 'description', p_description));

  return jsonb_build_object('team_id', p_team_id);
end;
$$;

create or replace function public.set_team_status(p_team_id uuid, p_status public.team_status)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team public.teams%rowtype;
  v_actor public.organization_memberships%rowtype;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  select * into v_team from public.teams where id = p_team_id and deleted_at is null;
  if not found then raise exception 'Team not found' using errcode = '42501'; end if;
  if not private.can_administer_team(p_team_id) then
    raise exception 'Only owners, admins and workspace managers can archive or restore a team' using errcode = '42501';
  end if;

  select * into v_actor from public.organization_memberships
  where organization_id = v_team.organization_id and user_id = auth.uid() and status = 'active';

  update public.teams set status = p_status where id = p_team_id;

  insert into public.audit_logs (organization_id, workspace_id, actor_membership_id, entity_type, entity_id, action, old_values, new_values)
  values (v_team.organization_id, v_team.workspace_id, v_actor.id, 'team', p_team_id,
          case when p_status = 'archived' then 'team_archived' else 'team_restored' end,
          jsonb_build_object('status', v_team.status), jsonb_build_object('status', p_status));

  return jsonb_build_object('team_id', p_team_id, 'status', p_status);
end;
$$;

create or replace function public.add_team_members(
  p_team_id uuid,
  p_membership_ids uuid[],
  p_team_role public.team_role default 'member'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team public.teams%rowtype;
  v_actor public.organization_memberships%rowtype;
  v_id uuid;
  v_added int := 0;
  v_skipped uuid[] := '{}';
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  select * into v_team from public.teams where id = p_team_id and deleted_at is null;
  if not found then raise exception 'Team not found' using errcode = '42501'; end if;
  if not private.can_manage_team(p_team_id) then
    raise exception 'You do not have permission to manage this team' using errcode = '42501';
  end if;
  if p_team_role = 'lead' and not private.can_administer_team(p_team_id) then
    raise exception 'Only owners, admins and workspace managers can assign team leads' using errcode = '42501';
  end if;

  select * into v_actor from public.organization_memberships
  where organization_id = v_team.organization_id and user_id = auth.uid() and status = 'active';

  foreach v_id in array coalesce(p_membership_ids, '{}') loop
    if not private.team_member_eligible(p_team_id, v_id) then
      v_skipped := v_skipped || v_id;
      continue;
    end if;

    insert into public.team_members (team_id, organization_membership_id, team_role)
    values (p_team_id, v_id, p_team_role)
    on conflict (team_id, organization_membership_id) do nothing;

    if found then
      v_added := v_added + 1;
      insert into public.audit_logs (organization_id, workspace_id, actor_membership_id, entity_type, entity_id, action, new_values)
      values (v_team.organization_id, v_team.workspace_id, v_actor.id, 'team', p_team_id,
              case when p_team_role = 'lead' then 'team_lead_assigned' else 'team_member_added' end,
              jsonb_build_object('organization_membership_id', v_id, 'team_role', p_team_role));
    end if;
  end loop;

  return jsonb_build_object('added', v_added, 'skipped', to_jsonb(v_skipped));
end;
$$;

create or replace function public.remove_team_member(p_team_id uuid, p_membership_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team public.teams%rowtype;
  v_actor public.organization_memberships%rowtype;
  v_row public.team_members%rowtype;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  select * into v_team from public.teams where id = p_team_id and deleted_at is null;
  if not found then raise exception 'Team not found' using errcode = '42501'; end if;
  if not private.can_manage_team(p_team_id) then
    raise exception 'You do not have permission to manage this team' using errcode = '42501';
  end if;

  select * into v_row from public.team_members
  where team_id = p_team_id and organization_membership_id = p_membership_id;
  if not found then
    return jsonb_build_object('team_id', p_team_id, 'removed', false);
  end if;

  if v_row.team_role = 'lead' and not private.can_administer_team(p_team_id) then
    raise exception 'Only owners, admins and workspace managers can remove a team lead' using errcode = '42501';
  end if;

  select * into v_actor from public.organization_memberships
  where organization_id = v_team.organization_id and user_id = auth.uid() and status = 'active';

  delete from public.team_members
  where team_id = p_team_id and organization_membership_id = p_membership_id;

  insert into public.audit_logs (organization_id, workspace_id, actor_membership_id, entity_type, entity_id, action, old_values)
  values (v_team.organization_id, v_team.workspace_id, v_actor.id, 'team', p_team_id,
          case when v_row.team_role = 'lead' then 'team_lead_removed' else 'team_member_removed' end,
          jsonb_build_object('organization_membership_id', p_membership_id, 'team_role', v_row.team_role));

  return jsonb_build_object('team_id', p_team_id, 'removed', true);
end;
$$;

create or replace function public.change_team_role(
  p_team_id uuid,
  p_membership_id uuid,
  p_team_role public.team_role
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_team public.teams%rowtype;
  v_actor public.organization_memberships%rowtype;
  v_row public.team_members%rowtype;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  select * into v_team from public.teams where id = p_team_id and deleted_at is null;
  if not found then raise exception 'Team not found' using errcode = '42501'; end if;
  if not private.can_administer_team(p_team_id) then
    raise exception 'Only owners, admins and workspace managers can change team roles' using errcode = '42501';
  end if;

  select * into v_row from public.team_members
  where team_id = p_team_id and organization_membership_id = p_membership_id;
  if not found then raise exception 'This person is not a member of this team' using errcode = '42501'; end if;

  select * into v_actor from public.organization_memberships
  where organization_id = v_team.organization_id and user_id = auth.uid() and status = 'active';

  update public.team_members set team_role = p_team_role
  where team_id = p_team_id and organization_membership_id = p_membership_id;

  insert into public.audit_logs (organization_id, workspace_id, actor_membership_id, entity_type, entity_id, action, old_values, new_values)
  values (v_team.organization_id, v_team.workspace_id, v_actor.id, 'team', p_team_id,
          case when p_team_role = 'lead' then 'team_lead_assigned' else 'team_lead_removed' end,
          jsonb_build_object('organization_membership_id', p_membership_id, 'team_role', v_row.team_role),
          jsonb_build_object('organization_membership_id', p_membership_id, 'team_role', p_team_role));

  return jsonb_build_object('team_id', p_team_id, 'team_role', p_team_role);
end;
$$;

-- assign a project to a primary team (same workspace only)
create or replace function public.set_project_team(p_project_id uuid, p_team_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_project public.projects%rowtype;
  v_team public.teams%rowtype;
  v_actor public.organization_memberships%rowtype;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  select * into v_project from public.projects where id = p_project_id and deleted_at is null;
  if not found then raise exception 'Project not found' using errcode = '42501'; end if;
  if not private.can_manage_project(p_project_id) then
    raise exception 'You do not have permission to manage this project' using errcode = '42501';
  end if;

  if p_team_id is not null then
    select * into v_team from public.teams where id = p_team_id and deleted_at is null;
    if not found then raise exception 'Team not found' using errcode = '42501'; end if;
    if v_team.workspace_id <> v_project.workspace_id or v_team.organization_id <> v_project.organization_id then
      raise exception 'The team must belong to the same workspace as the project' using errcode = '42501';
    end if;
    if v_team.status <> 'active' then
      raise exception 'Archived teams cannot be assigned to a project';
    end if;
  end if;

  select * into v_actor from public.organization_memberships
  where organization_id = v_project.organization_id and user_id = auth.uid() and status = 'active';

  update public.projects set team_id = p_team_id where id = p_project_id;

  insert into public.audit_logs (organization_id, workspace_id, actor_membership_id, entity_type, entity_id, action, old_values, new_values)
  values (v_project.organization_id, v_project.workspace_id, v_actor.id, 'project', p_project_id,
          'project_assigned_to_team',
          jsonb_build_object('team_id', v_project.team_id),
          jsonb_build_object('team_id', p_team_id));

  return jsonb_build_object('project_id', p_project_id, 'team_id', p_team_id);
end;
$$;

-- keep team links valid when workspace access is revoked
create or replace function public.set_member_workspace_access(p_membership_id uuid, p_workspace_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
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

  -- team membership cannot outlive workspace access
  delete from public.team_members tm
  using public.teams t
  where tm.team_id = t.id
    and tm.organization_membership_id = p_membership_id
    and t.organization_id = v_target.organization_id
    and not (t.workspace_id = any(coalesce(p_workspace_ids, '{}')));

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