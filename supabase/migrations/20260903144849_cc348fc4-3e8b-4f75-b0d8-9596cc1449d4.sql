-- ============================================================
-- production_rls_and_tenant_security
-- ============================================================

create schema if not exists private;
revoke all on schema private from anon, authenticated;
grant usage on schema private to authenticated;

-- ---------- helper functions ----------

create or replace function private.current_membership_id(_org uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select m.id from public.organization_memberships m
  where m.organization_id = _org and m.user_id = auth.uid() and m.status = 'active'
  limit 1
$$;

create or replace function private.membership_is_self(_membership uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.id = _membership and m.user_id = auth.uid() and m.status = 'active'
  )
$$;

create or replace function private.is_org_member(_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = _org and m.user_id = auth.uid() and m.status = 'active'
  )
$$;

create or replace function private.current_org_role(_org uuid)
returns public.org_role language sql stable security definer set search_path = '' as $$
  select m.role from public.organization_memberships m
  where m.organization_id = _org and m.user_id = auth.uid() and m.status = 'active'
  limit 1
$$;

create or replace function private.has_org_role(_org uuid, _roles text[])
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = _org and m.user_id = auth.uid()
      and m.status = 'active' and m.role::text = any(_roles)
  )
$$;

create or replace function private.shares_org_with(_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.organization_memberships me
    join public.organization_memberships them
      on them.organization_id = me.organization_id
    where me.user_id = auth.uid() and me.status = 'active'
      and them.user_id = _user and them.status = 'active'
  )
$$;

create or replace function private.workspace_in_org(_workspace uuid, _org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.workspaces w
    where w.id = _workspace and w.organization_id = _org
  )
$$;

create or replace function private.can_access_workspace(_workspace uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.workspaces w
    join public.organization_memberships m
      on m.organization_id = w.organization_id
     and m.user_id = auth.uid()
     and m.status = 'active'
    where w.id = _workspace
      and (
        m.role in ('owner','admin')
        or exists (
          select 1 from public.workspace_memberships wm
          where wm.workspace_id = w.id
            and wm.organization_membership_id = m.id
            and wm.status = 'active'
        )
      )
  )
$$;

create or replace function private.is_project_member(_project uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.project_members pm
    join public.organization_memberships m on m.id = pm.organization_membership_id
    where pm.project_id = _project and m.user_id = auth.uid() and m.status = 'active'
  )
$$;

create or replace function private.project_member_role(_project uuid)
returns public.project_member_role language sql stable security definer set search_path = '' as $$
  select pm.project_role
  from public.project_members pm
  join public.organization_memberships m on m.id = pm.organization_membership_id
  where pm.project_id = _project and m.user_id = auth.uid() and m.status = 'active'
  limit 1
$$;

create or replace function private.can_view_project(_project uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare p record; r public.org_role;
begin
  select id, organization_id, workspace_id, visibility, deleted_at
    into p from public.projects where id = _project;
  if p.id is null then return false; end if;
  r := private.current_org_role(p.organization_id);
  if r is null then return false; end if;
  if r in ('owner','admin') then return true; end if;
  if private.is_project_member(p.id) then return true; end if;
  if r = 'guest' then return false; end if;
  if not private.can_access_workspace(p.workspace_id) then return false; end if;
  if r = 'manager' then return true; end if;
  return p.visibility = 'workspace';
end;
$$;

create or replace function private.can_manage_project(_project uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare p record; r public.org_role;
begin
  select id, organization_id, workspace_id into p from public.projects where id = _project;
  if p.id is null then return false; end if;
  r := private.current_org_role(p.organization_id);
  if r is null then return false; end if;
  if r in ('owner','admin') then return true; end if;
  if r = 'manager' and private.can_access_workspace(p.workspace_id) then return true; end if;
  return private.project_member_role(p.id) in ('owner','manager');
end;
$$;

-- collaboration: may create/edit tasks, comments, sections inside the project
create or replace function private.can_collaborate_project(_project uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare p record; r public.org_role;
begin
  select id, organization_id, workspace_id, visibility into p from public.projects where id = _project;
  if p.id is null then return false; end if;
  r := private.current_org_role(p.organization_id);
  if r is null then return false; end if;
  if r in ('owner','admin') then return true; end if;
  if private.is_project_member(p.id) then return true; end if;
  if r = 'guest' then return false; end if;
  if not private.can_access_workspace(p.workspace_id) then return false; end if;
  return r = 'manager' or p.visibility = 'workspace';
end;
$$;

create or replace function private.can_view_task(_task uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_view_project((select t.project_id from public.tasks t where t.id = _task))
$$;

create or replace function private.can_collaborate_task(_task uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_collaborate_project((select t.project_id from public.tasks t where t.id = _task))
$$;

create or replace function private.can_view_member_time(_org uuid, _workspace uuid, _target_membership uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare r public.org_role;
begin
  if private.membership_is_self(_target_membership) then return true; end if;
  r := private.current_org_role(_org);
  if r is null then return false; end if;
  if r in ('owner','admin') then return true; end if;
  if r = 'manager' and _workspace is not null and private.can_access_workspace(_workspace) then
    return true;
  end if;
  return false;
end;
$$;

create or replace function private.member_time_editing_allowed(_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select s.allow_member_time_editing from public.organization_settings s
    where s.organization_id = _org
  ), true)
$$;

create or replace function private.member_project_creation_allowed(_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select s.allow_member_project_creation from public.organization_settings s
    where s.organization_id = _org
  ), false)
$$;

create or replace function private.task_in_project(_task uuid, _project uuid, _workspace uuid, _org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select _task is null or exists (
    select 1 from public.tasks t
    where t.id = _task
      and (_project is null or t.project_id = _project)
      and (_workspace is null or t.workspace_id = _workspace)
      and (_org is null or t.organization_id = _org)
  )
$$;

create or replace function private.project_matches(_project uuid, _workspace uuid, _org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select _project is null or exists (
    select 1 from public.projects p
    where p.id = _project
      and (_workspace is null or p.workspace_id = _workspace)
      and (_org is null or p.organization_id = _org)
  )
$$;

grant execute on all functions in schema private to authenticated;

-- ---------- grants ----------
revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;

do $$
declare t text;
begin
  foreach t in array array[
    'profiles','organizations','organization_memberships','workspaces','workspace_memberships',
    'teams','team_members','clients','projects','project_members','project_sections','tasks',
    'task_assignees','tags','task_tags','task_dependencies','task_comments','active_timers',
    'time_entries','organization_settings','member_work_settings','organization_invitations',
    'audit_logs','integration_connections','external_entity_mappings','organization_subscriptions'
  ] loop
    execute format('grant select, insert, update on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- no client-side writes at all for these
revoke insert, update on public.audit_logs from authenticated;
revoke insert, update on public.organization_subscriptions from authenticated;

-- hard delete only where it is a normal, safe operation
grant delete on public.active_timers, public.project_members, public.team_members,
  public.task_assignees, public.task_tags, public.task_dependencies to authenticated;

-- ============================================================
-- POLICIES
-- ============================================================

-- profiles
create policy profiles_select_self_or_shared_org on public.profiles
  for select to authenticated
  using (id = auth.uid() or private.shares_org_with(id));
create policy profiles_insert_self on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy profiles_update_self on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- organizations
create policy organizations_select_member on public.organizations
  for select to authenticated
  using (deleted_at is null and private.is_org_member(id));
create policy organizations_update_owner_admin on public.organizations
  for update to authenticated
  using (private.has_org_role(id, array['owner','admin']))
  with check (private.has_org_role(id, array['owner','admin']));

-- organization_memberships
create policy organization_memberships_select_same_org on public.organization_memberships
  for select to authenticated
  using (private.is_org_member(organization_id));
create policy organization_memberships_insert_owner_admin on public.organization_memberships
  for insert to authenticated
  with check (private.has_org_role(organization_id, array['owner','admin']));
create policy organization_memberships_update_owner_admin on public.organization_memberships
  for update to authenticated
  using (private.has_org_role(organization_id, array['owner','admin']) and user_id <> auth.uid())
  with check (private.has_org_role(organization_id, array['owner','admin']) and user_id <> auth.uid());

-- workspaces
create policy workspaces_select_accessible on public.workspaces
  for select to authenticated
  using (deleted_at is null and private.can_access_workspace(id));
create policy workspaces_insert_owner_admin on public.workspaces
  for insert to authenticated
  with check (private.has_org_role(organization_id, array['owner','admin']));
create policy workspaces_update_owner_admin on public.workspaces
  for update to authenticated
  using (private.has_org_role(organization_id, array['owner','admin']))
  with check (private.has_org_role(organization_id, array['owner','admin']));

-- workspace_memberships
create policy workspace_memberships_select_accessible on public.workspace_memberships
  for select to authenticated
  using (private.can_access_workspace(workspace_id));
create policy workspace_memberships_insert_owner_admin on public.workspace_memberships
  for insert to authenticated
  with check (exists (
    select 1 from public.workspaces w
    join public.organization_memberships m on m.id = workspace_memberships.organization_membership_id
    where w.id = workspace_memberships.workspace_id
      and m.organization_id = w.organization_id
      and private.has_org_role(w.organization_id, array['owner','admin'])
  ));
create policy workspace_memberships_update_owner_admin on public.workspace_memberships
  for update to authenticated
  using (exists (
    select 1 from public.workspaces w where w.id = workspace_memberships.workspace_id
      and private.has_org_role(w.organization_id, array['owner','admin'])))
  with check (exists (
    select 1 from public.workspaces w
    join public.organization_memberships m on m.id = workspace_memberships.organization_membership_id
    where w.id = workspace_memberships.workspace_id
      and m.organization_id = w.organization_id
      and private.has_org_role(w.organization_id, array['owner','admin'])));

-- teams
create policy teams_select_workspace_access on public.teams
  for select to authenticated
  using (deleted_at is null and private.can_access_workspace(workspace_id));
create policy teams_insert_management on public.teams
  for insert to authenticated
  with check (private.has_org_role(organization_id, array['owner','admin','manager'])
    and private.workspace_in_org(workspace_id, organization_id)
    and private.can_access_workspace(workspace_id));
create policy teams_update_management on public.teams
  for update to authenticated
  using (private.has_org_role(organization_id, array['owner','admin','manager'])
    and private.can_access_workspace(workspace_id))
  with check (private.has_org_role(organization_id, array['owner','admin','manager'])
    and private.workspace_in_org(workspace_id, organization_id));

-- team_members
create policy team_members_select_workspace_access on public.team_members
  for select to authenticated
  using (exists (select 1 from public.teams t where t.id = team_members.team_id
    and private.can_access_workspace(t.workspace_id)));
create policy team_members_insert_management on public.team_members
  for insert to authenticated
  with check (exists (
    select 1 from public.teams t
    join public.organization_memberships m on m.id = team_members.organization_membership_id
    where t.id = team_members.team_id and m.organization_id = t.organization_id
      and private.has_org_role(t.organization_id, array['owner','admin','manager'])));
create policy team_members_update_management on public.team_members
  for update to authenticated
  using (exists (select 1 from public.teams t where t.id = team_members.team_id
    and private.has_org_role(t.organization_id, array['owner','admin','manager'])))
  with check (exists (
    select 1 from public.teams t
    join public.organization_memberships m on m.id = team_members.organization_membership_id
    where t.id = team_members.team_id and m.organization_id = t.organization_id
      and private.has_org_role(t.organization_id, array['owner','admin','manager'])));
create policy team_members_delete_management on public.team_members
  for delete to authenticated
  using (exists (select 1 from public.teams t where t.id = team_members.team_id
    and private.has_org_role(t.organization_id, array['owner','admin','manager'])));

-- clients
create policy clients_select_workspace_access on public.clients
  for select to authenticated
  using (deleted_at is null
    and private.can_access_workspace(workspace_id)
    and private.current_org_role(organization_id) <> 'guest');
create policy clients_insert_management on public.clients
  for insert to authenticated
  with check (private.has_org_role(organization_id, array['owner','admin','manager'])
    and private.workspace_in_org(workspace_id, organization_id)
    and private.can_access_workspace(workspace_id));
create policy clients_update_management on public.clients
  for update to authenticated
  using (private.has_org_role(organization_id, array['owner','admin','manager'])
    and private.can_access_workspace(workspace_id))
  with check (private.has_org_role(organization_id, array['owner','admin','manager'])
    and private.workspace_in_org(workspace_id, organization_id));

-- projects
create policy projects_select_visible_projects on public.projects
  for select to authenticated
  using (deleted_at is null and private.can_view_project(id));
create policy projects_insert_authorized_members on public.projects
  for insert to authenticated
  with check (
    private.workspace_in_org(workspace_id, organization_id)
    and private.can_access_workspace(workspace_id)
    and (
      private.has_org_role(organization_id, array['owner','admin','manager'])
      or (private.has_org_role(organization_id, array['member'])
          and private.member_project_creation_allowed(organization_id))
    )
  );
create policy projects_update_project_management on public.projects
  for update to authenticated
  using (private.can_manage_project(id))
  with check (private.can_manage_project(id)
    and private.workspace_in_org(workspace_id, organization_id));

-- project_members
create policy project_members_select_project_viewers on public.project_members
  for select to authenticated
  using (private.can_view_project(project_id));
create policy project_members_insert_project_management on public.project_members
  for insert to authenticated
  with check (private.can_manage_project(project_id) and exists (
    select 1 from public.projects p
    join public.organization_memberships m on m.id = project_members.organization_membership_id
    where p.id = project_members.project_id and m.organization_id = p.organization_id));
create policy project_members_update_project_management on public.project_members
  for update to authenticated
  using (private.can_manage_project(project_id))
  with check (private.can_manage_project(project_id) and exists (
    select 1 from public.projects p
    join public.organization_memberships m on m.id = project_members.organization_membership_id
    where p.id = project_members.project_id and m.organization_id = p.organization_id));
create policy project_members_delete_project_management on public.project_members
  for delete to authenticated
  using (private.can_manage_project(project_id));

-- project_sections
create policy project_sections_select_project_viewers on public.project_sections
  for select to authenticated
  using (deleted_at is null and private.can_view_project(project_id));
create policy project_sections_insert_collaborators on public.project_sections
  for insert to authenticated
  with check (private.can_collaborate_project(project_id)
    and private.project_matches(project_id, workspace_id, organization_id));
create policy project_sections_update_collaborators on public.project_sections
  for update to authenticated
  using (private.can_collaborate_project(project_id))
  with check (private.can_collaborate_project(project_id)
    and private.project_matches(project_id, workspace_id, organization_id));

-- tasks
create policy tasks_select_visible_projects on public.tasks
  for select to authenticated
  using (deleted_at is null and private.can_view_project(project_id));
create policy tasks_insert_collaborators on public.tasks
  for insert to authenticated
  with check (
    private.can_collaborate_project(project_id)
    and private.project_matches(project_id, workspace_id, organization_id)
    and (section_id is null or exists (
      select 1 from public.project_sections s where s.id = tasks.section_id and s.project_id = tasks.project_id))
    and private.task_in_project(parent_task_id, project_id, workspace_id, organization_id)
  );
create policy tasks_update_collaborators on public.tasks
  for update to authenticated
  using (private.can_collaborate_project(project_id))
  with check (
    private.can_collaborate_project(project_id)
    and private.project_matches(project_id, workspace_id, organization_id)
    and (section_id is null or exists (
      select 1 from public.project_sections s where s.id = tasks.section_id and s.project_id = tasks.project_id))
    and private.task_in_project(parent_task_id, project_id, workspace_id, organization_id)
  );

-- task_assignees
create policy task_assignees_select_task_viewers on public.task_assignees
  for select to authenticated
  using (private.can_view_task(task_id));
create policy task_assignees_insert_collaborators on public.task_assignees
  for insert to authenticated
  with check (private.can_collaborate_task(task_id) and exists (
    select 1 from public.tasks t
    join public.organization_memberships m on m.id = task_assignees.organization_membership_id
    where t.id = task_assignees.task_id and m.organization_id = t.organization_id and m.status = 'active'));
create policy task_assignees_update_collaborators on public.task_assignees
  for update to authenticated
  using (private.can_collaborate_task(task_id))
  with check (private.can_collaborate_task(task_id));
create policy task_assignees_delete_collaborators on public.task_assignees
  for delete to authenticated
  using (private.can_collaborate_task(task_id));

-- tags
create policy tags_select_workspace_access on public.tags
  for select to authenticated
  using (private.can_access_workspace(workspace_id));
create policy tags_insert_workspace_members on public.tags
  for insert to authenticated
  with check (private.can_access_workspace(workspace_id)
    and private.workspace_in_org(workspace_id, organization_id)
    and private.current_org_role(organization_id) <> 'guest');
create policy tags_update_management on public.tags
  for update to authenticated
  using (private.has_org_role(organization_id, array['owner','admin','manager'])
    and private.can_access_workspace(workspace_id))
  with check (private.has_org_role(organization_id, array['owner','admin','manager'])
    and private.workspace_in_org(workspace_id, organization_id));

-- task_tags
create policy task_tags_select_task_viewers on public.task_tags
  for select to authenticated
  using (private.can_view_task(task_id));
create policy task_tags_insert_collaborators on public.task_tags
  for insert to authenticated
  with check (private.can_collaborate_task(task_id) and exists (
    select 1 from public.tasks t join public.tags g on g.id = task_tags.tag_id
    where t.id = task_tags.task_id and g.workspace_id = t.workspace_id
      and g.organization_id = t.organization_id));
create policy task_tags_delete_collaborators on public.task_tags
  for delete to authenticated
  using (private.can_collaborate_task(task_id));

-- task_dependencies
create policy task_dependencies_select_task_viewers on public.task_dependencies
  for select to authenticated
  using (private.can_view_task(task_id) and private.can_view_task(depends_on_task_id));
create policy task_dependencies_insert_collaborators on public.task_dependencies
  for insert to authenticated
  with check (private.can_collaborate_task(task_id) and private.can_view_task(depends_on_task_id));
create policy task_dependencies_delete_collaborators on public.task_dependencies
  for delete to authenticated
  using (private.can_collaborate_task(task_id));

create or replace function public.enforce_task_dependency_consistency()
returns trigger language plpgsql set search_path = '' as $$
declare a record; b record;
begin
  if new.task_id = new.depends_on_task_id then
    raise exception 'A task cannot depend on itself';
  end if;
  select organization_id, workspace_id into a from public.tasks where id = new.task_id;
  select organization_id, workspace_id into b from public.tasks where id = new.depends_on_task_id;
  if a.organization_id is distinct from b.organization_id
     or a.workspace_id is distinct from b.workspace_id
     or a.organization_id is distinct from new.organization_id then
    raise exception 'Task dependencies must stay inside the same organization and workspace';
  end if;
  return new;
end;
$$;

drop trigger if exists task_dependencies_consistency on public.task_dependencies;
create trigger task_dependencies_consistency
  before insert or update on public.task_dependencies
  for each row execute function public.enforce_task_dependency_consistency();

-- task_comments
create policy task_comments_select_task_viewers on public.task_comments
  for select to authenticated
  using (deleted_at is null and private.can_view_task(task_id));
create policy task_comments_insert_own_authorship on public.task_comments
  for insert to authenticated
  with check (private.can_collaborate_task(task_id)
    and private.membership_is_self(author_membership_id)
    and exists (select 1 from public.tasks t where t.id = task_comments.task_id
      and t.organization_id = task_comments.organization_id
      and t.workspace_id = task_comments.workspace_id));
create policy task_comments_update_author_or_admin on public.task_comments
  for update to authenticated
  using (private.membership_is_self(author_membership_id)
    or private.has_org_role(organization_id, array['owner','admin']))
  with check (private.membership_is_self(author_membership_id)
    or private.has_org_role(organization_id, array['owner','admin']));

-- active_timers
create policy active_timers_select_self_or_management on public.active_timers
  for select to authenticated
  using (private.can_view_member_time(organization_id, workspace_id, organization_membership_id));
create policy active_timers_insert_own_timer on public.active_timers
  for insert to authenticated
  with check (private.membership_is_self(organization_membership_id)
    and private.workspace_in_org(workspace_id, organization_id)
    and private.can_access_workspace(workspace_id)
    and private.project_matches(project_id, workspace_id, organization_id)
    and private.task_in_project(task_id, project_id, workspace_id, organization_id));
create policy active_timers_update_self_or_admin on public.active_timers
  for update to authenticated
  using (private.membership_is_self(organization_membership_id)
    or private.has_org_role(organization_id, array['owner','admin']))
  with check ((private.membership_is_self(organization_membership_id)
      or private.has_org_role(organization_id, array['owner','admin']))
    and private.workspace_in_org(workspace_id, organization_id)
    and private.project_matches(project_id, workspace_id, organization_id)
    and private.task_in_project(task_id, project_id, workspace_id, organization_id));
create policy active_timers_delete_self_or_admin on public.active_timers
  for delete to authenticated
  using (private.membership_is_self(organization_membership_id)
    or private.has_org_role(organization_id, array['owner','admin']));

-- time_entries
create policy time_entries_select_self_or_manager on public.time_entries
  for select to authenticated
  using (deleted_at is null
    and private.can_view_member_time(organization_id, workspace_id, organization_membership_id));
create policy time_entries_insert_own_time on public.time_entries
  for insert to authenticated
  with check (
    private.membership_is_self(organization_membership_id)
    and private.workspace_in_org(workspace_id, organization_id)
    and private.can_access_workspace(workspace_id)
    and private.project_matches(project_id, workspace_id, organization_id)
    and private.task_in_project(task_id, project_id, workspace_id, organization_id)
    and source <> 'admin_adjustment'
  );
create policy time_entries_insert_admin_adjustment on public.time_entries
  for insert to authenticated
  with check (
    private.has_org_role(organization_id, array['owner','admin'])
    and private.workspace_in_org(workspace_id, organization_id)
    and private.project_matches(project_id, workspace_id, organization_id)
    and private.task_in_project(task_id, project_id, workspace_id, organization_id)
    and exists (select 1 from public.organization_memberships m
      where m.id = time_entries.organization_membership_id
        and m.organization_id = time_entries.organization_id)
  );
create policy time_entries_update_own_unlocked_time on public.time_entries
  for update to authenticated
  using (
    private.membership_is_self(organization_membership_id)
    and deleted_at is null
    and locked_at is null
    and approval_status in ('draft','rejected')
    and private.member_time_editing_allowed(organization_id)
  )
  with check (
    private.membership_is_self(organization_membership_id)
    and locked_at is null
    and private.workspace_in_org(workspace_id, organization_id)
    and private.project_matches(project_id, workspace_id, organization_id)
    and private.task_in_project(task_id, project_id, workspace_id, organization_id)
  );
create policy time_entries_update_owner_admin on public.time_entries
  for update to authenticated
  using (private.has_org_role(organization_id, array['owner','admin']))
  with check (private.has_org_role(organization_id, array['owner','admin'])
    and private.workspace_in_org(workspace_id, organization_id)
    and private.project_matches(project_id, workspace_id, organization_id)
    and private.task_in_project(task_id, project_id, workspace_id, organization_id));

-- organization_settings
create policy organization_settings_select_members on public.organization_settings
  for select to authenticated
  using (private.is_org_member(organization_id));
create policy organization_settings_insert_owner_admin on public.organization_settings
  for insert to authenticated
  with check (private.has_org_role(organization_id, array['owner','admin']));
create policy organization_settings_update_owner_admin on public.organization_settings
  for update to authenticated
  using (private.has_org_role(organization_id, array['owner','admin']))
  with check (private.has_org_role(organization_id, array['owner','admin']));

-- member_work_settings
create policy member_work_settings_select_self_or_admin on public.member_work_settings
  for select to authenticated
  using (private.membership_is_self(organization_membership_id) or exists (
    select 1 from public.organization_memberships m
    where m.id = member_work_settings.organization_membership_id
      and private.has_org_role(m.organization_id, array['owner','admin'])));
create policy member_work_settings_insert_owner_admin on public.member_work_settings
  for insert to authenticated
  with check (exists (
    select 1 from public.organization_memberships m
    where m.id = member_work_settings.organization_membership_id
      and private.has_org_role(m.organization_id, array['owner','admin'])));
create policy member_work_settings_update_owner_admin on public.member_work_settings
  for update to authenticated
  using (exists (
    select 1 from public.organization_memberships m
    where m.id = member_work_settings.organization_membership_id
      and private.has_org_role(m.organization_id, array['owner','admin'])))
  with check (exists (
    select 1 from public.organization_memberships m
    where m.id = member_work_settings.organization_membership_id
      and private.has_org_role(m.organization_id, array['owner','admin'])));

-- organization_invitations
create policy organization_invitations_select_owner_admin on public.organization_invitations
  for select to authenticated
  using (private.has_org_role(organization_id, array['owner','admin']));
create policy organization_invitations_insert_owner_admin on public.organization_invitations
  for insert to authenticated
  with check (private.has_org_role(organization_id, array['owner','admin'])
    and (workspace_id is null or private.workspace_in_org(workspace_id, organization_id)));
create policy organization_invitations_update_owner_admin on public.organization_invitations
  for update to authenticated
  using (private.has_org_role(organization_id, array['owner','admin']))
  with check (private.has_org_role(organization_id, array['owner','admin']));

-- audit_logs (read-only for management, written server-side only)
create policy audit_logs_select_management on public.audit_logs
  for select to authenticated
  using (private.has_org_role(organization_id, array['owner','admin','manager']));

-- integration_connections
create policy integration_connections_select_owner_admin on public.integration_connections
  for select to authenticated
  using (private.has_org_role(organization_id, array['owner','admin']));
create policy integration_connections_insert_owner_admin on public.integration_connections
  for insert to authenticated
  with check (private.has_org_role(organization_id, array['owner','admin'])
    and (workspace_id is null or private.workspace_in_org(workspace_id, organization_id)));
create policy integration_connections_update_owner_admin on public.integration_connections
  for update to authenticated
  using (private.has_org_role(organization_id, array['owner','admin']))
  with check (private.has_org_role(organization_id, array['owner','admin']));

-- external_entity_mappings
create policy external_entity_mappings_select_management on public.external_entity_mappings
  for select to authenticated
  using (private.has_org_role(organization_id, array['owner','admin','manager']));
create policy external_entity_mappings_insert_owner_admin on public.external_entity_mappings
  for insert to authenticated
  with check (private.has_org_role(organization_id, array['owner','admin']));
create policy external_entity_mappings_update_owner_admin on public.external_entity_mappings
  for update to authenticated
  using (private.has_org_role(organization_id, array['owner','admin']))
  with check (private.has_org_role(organization_id, array['owner','admin']));

-- organization_subscriptions (read-only for owner/admin, service role writes)
create policy organization_subscriptions_select_owner_admin on public.organization_subscriptions
  for select to authenticated
  using (private.has_org_role(organization_id, array['owner','admin']));
