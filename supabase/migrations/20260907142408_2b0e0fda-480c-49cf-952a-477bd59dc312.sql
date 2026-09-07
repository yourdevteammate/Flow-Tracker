-- ============ Stage 7: enums & columns ============
do $$ begin
  create type public.billing_method as enum ('non_billable','project_rate','member_rate','fixed_fee');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.budget_type as enum ('none','hours','money');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.budget_reset as enum ('never','daily','weekly','monthly','quarterly','yearly');
exception when duplicate_object then null; end $$;

alter table public.projects
  add column if not exists billing_method public.billing_method not null default 'non_billable',
  add column if not exists project_rate numeric,
  add column if not exists fixed_fee numeric,
  add column if not exists budget_type public.budget_type not null default 'none',
  add column if not exists budget_limit numeric,
  add column if not exists budget_reset public.budget_reset not null default 'never',
  add column if not exists budget_includes_expenses boolean not null default false,
  add column if not exists budget_visible_to_members boolean not null default false,
  add column if not exists budget_prevent_tracking boolean not null default false,
  add column if not exists budget_thresholds integer[] not null default '{}';

alter table public.project_members
  add column if not exists billable_rate numeric;

-- ============ personal favorites ============
create table if not exists public.project_favorites (
  id uuid primary key default gen_random_uuid(),
  organization_membership_id uuid not null references public.organization_memberships(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (organization_membership_id, project_id)
);

grant select, insert, delete on public.project_favorites to authenticated;
grant all on public.project_favorites to service_role;

alter table public.project_favorites enable row level security;

drop policy if exists "own favorites are readable" on public.project_favorites;
create policy "own favorites are readable" on public.project_favorites
for select to authenticated
using (private.membership_is_self(organization_membership_id) and private.can_view_project(project_id));

drop policy if exists "own favorites are insertable" on public.project_favorites;
create policy "own favorites are insertable" on public.project_favorites
for insert to authenticated
with check (private.membership_is_self(organization_membership_id) and private.can_view_project(project_id));

drop policy if exists "own favorites are removable" on public.project_favorites;
create policy "own favorites are removable" on public.project_favorites
for delete to authenticated
using (private.membership_is_self(organization_membership_id));

create index if not exists project_favorites_project_idx on public.project_favorites (project_id);

-- ============ helpers ============
create or replace function private.can_create_project(_org uuid, _workspace uuid)
returns boolean language plpgsql stable security definer set search_path to '' as $$
declare r public.org_role;
begin
  r := private.current_org_role(_org);
  if r is null or r = 'guest' then return false; end if;
  if r in ('owner','admin') then return true; end if;
  if not private.can_access_workspace(_workspace) then return false; end if;
  if r = 'manager' then return true; end if;
  return private.member_project_creation_allowed(_org);
end; $$;

create or replace function private.can_administer_project(_project uuid)
returns boolean language plpgsql stable security definer set search_path to '' as $$
declare p record; r public.org_role;
begin
  select id, organization_id, workspace_id into p from public.projects where id = _project;
  if p.id is null then return false; end if;
  r := private.current_org_role(p.organization_id);
  if r is null then return false; end if;
  if r in ('owner','admin') then return true; end if;
  if r = 'manager' and private.can_access_workspace(p.workspace_id) then return true; end if;
  return private.project_member_role(p.id) = 'owner';
end; $$;

create or replace function private.project_audit(
  _project uuid, _action text, _old jsonb, _new jsonb
) returns void language plpgsql security definer set search_path to '' as $$
declare p record;
begin
  select organization_id, workspace_id into p from public.projects where id = _project;
  insert into public.audit_logs (organization_id, workspace_id, actor_membership_id, entity_type, entity_id, action, old_values, new_values)
  values (p.organization_id, p.workspace_id, private.current_membership_id(p.organization_id), 'project', _project, _action, _old, _new);
end; $$;

create or replace function private.project_member_eligible(_project uuid, _membership uuid)
returns boolean language plpgsql stable security definer set search_path to '' as $$
declare p record; m record;
begin
  select organization_id, workspace_id into p from public.projects where id = _project;
  if p.organization_id is null then return false; end if;
  select id, organization_id, status, role into m from public.organization_memberships where id = _membership;
  if m.id is null or m.organization_id <> p.organization_id or m.status <> 'active' then return false; end if;
  if m.role in ('owner','admin') then return true; end if;
  return exists (
    select 1 from public.workspace_memberships wm
    where wm.workspace_id = p.workspace_id
      and wm.organization_membership_id = m.id
      and wm.status = 'active'
  );
end; $$;

-- ============ create project ============
create or replace function public.create_project(
  p_workspace_id uuid,
  p_name text,
  p_description text default null,
  p_team_id uuid default null,
  p_client_id uuid default null,
  p_owner_membership_id uuid default null,
  p_member_ids uuid[] default '{}',
  p_visibility public.project_visibility default 'workspace',
  p_status public.project_status default 'active',
  p_start_date date default null,
  p_due_date date default null,
  p_color text default null,
  p_icon text default null,
  p_estimated_minutes bigint default null
) returns jsonb language plpgsql security definer set search_path to '' as $$
declare
  v_org uuid; v_actor uuid; v_owner uuid; v_project uuid; v_member uuid;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  select organization_id into v_org from public.workspaces where id = p_workspace_id and deleted_at is null;
  if v_org is null then raise exception 'Workspace not found' using errcode = '22023'; end if;

  v_actor := private.current_membership_id(v_org);
  if v_actor is null then raise exception 'Not a member of this organization' using errcode = '42501'; end if;
  if not private.can_create_project(v_org, p_workspace_id) then
    raise exception 'You do not have permission to create projects here' using errcode = '42501';
  end if;

  if coalesce(p_name, '') = '' then raise exception 'Project name is required' using errcode = '22023'; end if;
  if p_status = 'archived' then raise exception 'Projects cannot be created archived' using errcode = '22023'; end if;
  if p_start_date is not null and p_due_date is not null and p_due_date < p_start_date then
    raise exception 'Due date cannot be before the start date' using errcode = '22023';
  end if;

  if p_team_id is not null and not exists (
    select 1 from public.teams t where t.id = p_team_id and t.workspace_id = p_workspace_id
      and t.organization_id = v_org and t.deleted_at is null and t.status = 'active'
  ) then raise exception 'Team does not belong to this workspace' using errcode = '22023'; end if;

  if p_client_id is not null and not exists (
    select 1 from public.clients c where c.id = p_client_id and c.workspace_id = p_workspace_id
      and c.organization_id = v_org and c.deleted_at is null
  ) then raise exception 'Client does not belong to this workspace' using errcode = '22023'; end if;

  v_owner := coalesce(p_owner_membership_id, v_actor);

  insert into public.projects (
    organization_id, workspace_id, client_id, team_id, name, description, status, visibility,
    start_date, due_date, project_owner_membership_id, color, icon, estimated_minutes,
    source_type, created_by
  ) values (
    v_org, p_workspace_id, p_client_id, p_team_id, p_name, nullif(p_description, ''), p_status, p_visibility,
    p_start_date, p_due_date, v_owner, p_color, p_icon, p_estimated_minutes,
    'internal', auth.uid()
  ) returning id into v_project;

  if not private.project_member_eligible(v_project, v_owner) then
    raise exception 'Project owner must be an active member with access to this workspace' using errcode = '22023';
  end if;

  insert into public.project_members (project_id, organization_membership_id, project_role)
  values (v_project, v_owner, 'owner');

  foreach v_member in array coalesce(p_member_ids, '{}') loop
    if v_member <> v_owner then
      if not private.project_member_eligible(v_project, v_member) then
        raise exception 'A selected member does not have access to this workspace' using errcode = '22023';
      end if;
      insert into public.project_members (project_id, organization_membership_id, project_role)
      values (v_project, v_member, 'member')
      on conflict do nothing;
    end if;
  end loop;

  insert into public.project_sections (organization_id, workspace_id, project_id, name, position)
  values (v_org, p_workspace_id, v_project, 'To Do', 0),
         (v_org, p_workspace_id, v_project, 'In Progress', 1),
         (v_org, p_workspace_id, v_project, 'Completed', 2);

  perform private.project_audit(v_project, 'project_created', null, jsonb_build_object('name', p_name, 'status', p_status, 'visibility', p_visibility));

  return jsonb_build_object('project_id', v_project);
end; $$;

-- ============ update project ============
create or replace function public.update_project(
  p_project_id uuid,
  p_name text,
  p_description text default null,
  p_status public.project_status default null,
  p_visibility public.project_visibility default null,
  p_team_id uuid default null,
  p_client_id uuid default null,
  p_start_date date default null,
  p_due_date date default null,
  p_estimated_minutes bigint default null,
  p_color text default null,
  p_icon text default null,
  p_billing_method public.billing_method default null,
  p_project_rate numeric default null,
  p_fixed_fee numeric default null,
  p_budget_type public.budget_type default null,
  p_budget_limit numeric default null,
  p_budget_reset public.budget_reset default null,
  p_budget_includes_expenses boolean default null,
  p_budget_visible_to_members boolean default null,
  p_budget_prevent_tracking boolean default null,
  p_budget_thresholds integer[] default null
) returns jsonb language plpgsql security definer set search_path to '' as $$
declare p record; v_status public.project_status; v_visibility public.project_visibility;
begin
  select * into p from public.projects where id = p_project_id;
  if p.id is null then raise exception 'Project not found' using errcode = '22023'; end if;
  if not private.can_manage_project(p_project_id) then
    raise exception 'You do not have permission to edit this project' using errcode = '42501';
  end if;
  if coalesce(p_name, '') = '' then raise exception 'Project name is required' using errcode = '22023'; end if;

  v_status := coalesce(p_status, p.status);
  v_visibility := coalesce(p_visibility, p.visibility);
  if v_status = 'archived' and p.status <> 'archived' then
    raise exception 'Use archive to archive a project' using errcode = '22023';
  end if;
  if p_start_date is not null and p_due_date is not null and p_due_date < p_start_date then
    raise exception 'Due date cannot be before the start date' using errcode = '22023';
  end if;

  if p_team_id is not null and not exists (
    select 1 from public.teams t where t.id = p_team_id and t.workspace_id = p.workspace_id
      and t.organization_id = p.organization_id and t.deleted_at is null and t.status = 'active'
  ) then raise exception 'Team does not belong to this workspace' using errcode = '22023'; end if;

  if p_client_id is not null and not exists (
    select 1 from public.clients c where c.id = p_client_id and c.workspace_id = p.workspace_id
      and c.organization_id = p.organization_id and c.deleted_at is null
  ) then raise exception 'Client does not belong to this workspace' using errcode = '22023'; end if;

  if v_visibility <> p.visibility and not private.can_administer_project(p_project_id) then
    raise exception 'You do not have permission to change project visibility' using errcode = '42501';
  end if;

  update public.projects set
    name = p_name,
    description = nullif(p_description, ''),
    status = v_status,
    visibility = v_visibility,
    team_id = p_team_id,
    client_id = p_client_id,
    start_date = p_start_date,
    due_date = p_due_date,
    estimated_minutes = p_estimated_minutes,
    color = coalesce(p_color, color),
    icon = coalesce(p_icon, icon),
    billing_method = coalesce(p_billing_method, billing_method),
    project_rate = p_project_rate,
    fixed_fee = p_fixed_fee,
    budget_type = coalesce(p_budget_type, budget_type),
    budget_limit = p_budget_limit,
    budget_reset = coalesce(p_budget_reset, budget_reset),
    budget_includes_expenses = coalesce(p_budget_includes_expenses, budget_includes_expenses),
    budget_visible_to_members = coalesce(p_budget_visible_to_members, budget_visible_to_members),
    budget_prevent_tracking = coalesce(p_budget_prevent_tracking, budget_prevent_tracking),
    budget_thresholds = coalesce(p_budget_thresholds, budget_thresholds),
    updated_at = now()
  where id = p_project_id;

  perform private.project_audit(p_project_id, 'project_updated', jsonb_build_object('name', p.name), jsonb_build_object('name', p_name));
  if v_status is distinct from p.status then
    perform private.project_audit(p_project_id, 'project_status_changed', jsonb_build_object('status', p.status), jsonb_build_object('status', v_status));
  end if;
  if v_visibility is distinct from p.visibility then
    perform private.project_audit(p_project_id, 'project_visibility_changed', jsonb_build_object('visibility', p.visibility), jsonb_build_object('visibility', v_visibility));
  end if;
  if p_team_id is distinct from p.team_id then
    perform private.project_audit(p_project_id, 'project_team_changed', jsonb_build_object('team_id', p.team_id), jsonb_build_object('team_id', p_team_id));
  end if;
  if p_client_id is distinct from p.client_id then
    perform private.project_audit(p_project_id, 'project_client_changed', jsonb_build_object('client_id', p.client_id), jsonb_build_object('client_id', p_client_id));
  end if;

  return jsonb_build_object('project_id', p_project_id);
end; $$;

-- ============ archive / restore ============
create or replace function public.set_project_archived(p_project_id uuid, p_archived boolean)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare p record;
begin
  select * into p from public.projects where id = p_project_id;
  if p.id is null then raise exception 'Project not found' using errcode = '22023'; end if;
  if not private.can_administer_project(p_project_id) then
    raise exception 'You do not have permission to archive this project' using errcode = '42501';
  end if;
  if p_archived then
    update public.projects set status = 'archived', updated_at = now() where id = p_project_id;
    perform private.project_audit(p_project_id, 'project_archived', jsonb_build_object('status', p.status), jsonb_build_object('status', 'archived'));
  else
    update public.projects set status = 'active', updated_at = now() where id = p_project_id;
    perform private.project_audit(p_project_id, 'project_restored', jsonb_build_object('status', p.status), jsonb_build_object('status', 'active'));
  end if;
  return jsonb_build_object('project_id', p_project_id, 'archived', p_archived);
end; $$;

-- ============ members ============
create or replace function public.add_project_members(
  p_project_id uuid, p_membership_ids uuid[], p_project_role public.project_member_role default 'member'
) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_member uuid; v_added int := 0;
begin
  if not private.can_manage_project(p_project_id) then
    raise exception 'You do not have permission to manage this project' using errcode = '42501';
  end if;
  if p_project_role = 'owner' then
    raise exception 'Use change_project_owner to set the project owner' using errcode = '22023';
  end if;
  if p_project_role = 'manager' and not private.can_administer_project(p_project_id) then
    raise exception 'Only the project owner or an administrator can add project managers' using errcode = '42501';
  end if;
  foreach v_member in array coalesce(p_membership_ids, '{}') loop
    if not private.project_member_eligible(p_project_id, v_member) then
      raise exception 'That person does not have access to this workspace' using errcode = '22023';
    end if;
    insert into public.project_members (project_id, organization_membership_id, project_role)
    values (p_project_id, v_member, p_project_role)
    on conflict (project_id, organization_membership_id) do nothing;
    if found then
      v_added := v_added + 1;
      perform private.project_audit(p_project_id, 'project_member_added', null, jsonb_build_object('membership_id', v_member, 'project_role', p_project_role));
    end if;
  end loop;
  return jsonb_build_object('added', v_added);
end; $$;

create or replace function public.remove_project_member(p_project_id uuid, p_membership_id uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_role public.project_member_role;
begin
  if not private.can_manage_project(p_project_id) then
    raise exception 'You do not have permission to manage this project' using errcode = '42501';
  end if;
  select project_role into v_role from public.project_members
   where project_id = p_project_id and organization_membership_id = p_membership_id;
  if v_role is null then return jsonb_build_object('removed', false); end if;
  if v_role = 'owner' then
    raise exception 'Change the project owner before removing them' using errcode = '22023';
  end if;
  if v_role = 'manager' and not private.can_administer_project(p_project_id) then
    raise exception 'Only the project owner or an administrator can remove project managers' using errcode = '42501';
  end if;
  delete from public.project_members
   where project_id = p_project_id and organization_membership_id = p_membership_id;
  perform private.project_audit(p_project_id, 'project_member_removed', jsonb_build_object('membership_id', p_membership_id), null);
  return jsonb_build_object('removed', true);
end; $$;

create or replace function public.change_project_member_role(
  p_project_id uuid, p_membership_id uuid, p_project_role public.project_member_role
) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_role public.project_member_role;
begin
  if not private.can_administer_project(p_project_id) then
    raise exception 'You do not have permission to change project roles' using errcode = '42501';
  end if;
  if p_project_role = 'owner' then
    raise exception 'Use change_project_owner to set the project owner' using errcode = '22023';
  end if;
  select project_role into v_role from public.project_members
   where project_id = p_project_id and organization_membership_id = p_membership_id;
  if v_role is null then raise exception 'That person is not a project member' using errcode = '22023'; end if;
  if v_role = 'owner' then raise exception 'Change the project owner instead' using errcode = '22023'; end if;
  update public.project_members set project_role = p_project_role
   where project_id = p_project_id and organization_membership_id = p_membership_id;
  perform private.project_audit(p_project_id, 'project_member_role_changed',
    jsonb_build_object('membership_id', p_membership_id, 'project_role', v_role),
    jsonb_build_object('membership_id', p_membership_id, 'project_role', p_project_role));
  return jsonb_build_object('project_role', p_project_role);
end; $$;

-- ============ owner change ============
create or replace function public.change_project_owner(p_project_id uuid, p_membership_id uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare p record;
begin
  select * into p from public.projects where id = p_project_id;
  if p.id is null then raise exception 'Project not found' using errcode = '22023'; end if;
  if not private.can_administer_project(p_project_id) then
    raise exception 'You do not have permission to change the project owner' using errcode = '42501';
  end if;
  if not private.project_member_eligible(p_project_id, p_membership_id) then
    raise exception 'The new owner must be an active member with access to this workspace' using errcode = '22023';
  end if;

  if p.project_owner_membership_id is not null and p.project_owner_membership_id <> p_membership_id then
    update public.project_members set project_role = 'manager'
     where project_id = p_project_id and organization_membership_id = p.project_owner_membership_id;
  end if;

  insert into public.project_members (project_id, organization_membership_id, project_role)
  values (p_project_id, p_membership_id, 'owner')
  on conflict (project_id, organization_membership_id) do update set project_role = 'owner';

  update public.projects set project_owner_membership_id = p_membership_id, updated_at = now()
   where id = p_project_id;

  perform private.project_audit(p_project_id, 'project_owner_changed',
    jsonb_build_object('membership_id', p.project_owner_membership_id),
    jsonb_build_object('membership_id', p_membership_id));
  return jsonb_build_object('project_owner_membership_id', p_membership_id);
end; $$;

-- ============ sections ============
create or replace function public.create_project_section(p_project_id uuid, p_name text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare p record; v_id uuid; v_pos int;
begin
  select * into p from public.projects where id = p_project_id;
  if p.id is null then raise exception 'Project not found' using errcode = '22023'; end if;
  if not private.can_manage_project(p_project_id) then
    raise exception 'You do not have permission to manage sections' using errcode = '42501';
  end if;
  if coalesce(p_name,'') = '' then raise exception 'Section name is required' using errcode = '22023'; end if;
  select coalesce(max(position), -1) + 1 into v_pos from public.project_sections
   where project_id = p_project_id and deleted_at is null;
  insert into public.project_sections (organization_id, workspace_id, project_id, name, position)
  values (p.organization_id, p.workspace_id, p_project_id, p_name, v_pos) returning id into v_id;
  perform private.project_audit(p_project_id, 'section_created', null, jsonb_build_object('section_id', v_id, 'name', p_name));
  return jsonb_build_object('section_id', v_id);
end; $$;

create or replace function public.update_project_section(p_section_id uuid, p_name text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare s record;
begin
  select * into s from public.project_sections where id = p_section_id;
  if s.id is null then raise exception 'Section not found' using errcode = '22023'; end if;
  if not private.can_manage_project(s.project_id) then
    raise exception 'You do not have permission to manage sections' using errcode = '42501';
  end if;
  if coalesce(p_name,'') = '' then raise exception 'Section name is required' using errcode = '22023'; end if;
  update public.project_sections set name = p_name, updated_at = now() where id = p_section_id;
  perform private.project_audit(s.project_id, 'section_updated', jsonb_build_object('name', s.name), jsonb_build_object('name', p_name));
  return jsonb_build_object('section_id', p_section_id);
end; $$;

create or replace function public.reorder_project_sections(p_project_id uuid, p_section_ids uuid[])
returns jsonb language plpgsql security definer set search_path to '' as $$
declare i int;
begin
  if not private.can_manage_project(p_project_id) then
    raise exception 'You do not have permission to manage sections' using errcode = '42501';
  end if;
  for i in 1 .. coalesce(array_length(p_section_ids, 1), 0) loop
    update public.project_sections set position = i - 1, updated_at = now()
     where id = p_section_ids[i] and project_id = p_project_id;
  end loop;
  perform private.project_audit(p_project_id, 'section_reordered', null, jsonb_build_object('order', to_jsonb(p_section_ids)));
  return jsonb_build_object('ok', true);
end; $$;

-- ============ favorites ============
create or replace function public.toggle_project_favorite(p_project_id uuid, p_favorite boolean)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare p record; v_membership uuid;
begin
  select organization_id into p from public.projects where id = p_project_id;
  if p.organization_id is null then raise exception 'Project not found' using errcode = '22023'; end if;
  if not private.can_view_project(p_project_id) then
    raise exception 'Project not found' using errcode = '42501';
  end if;
  v_membership := private.current_membership_id(p.organization_id);
  if v_membership is null then raise exception 'Not a member of this organization' using errcode = '42501'; end if;
  if p_favorite then
    insert into public.project_favorites (organization_membership_id, project_id)
    values (v_membership, p_project_id) on conflict do nothing;
  else
    delete from public.project_favorites
     where organization_membership_id = v_membership and project_id = p_project_id;
  end if;
  return jsonb_build_object('favorite', p_favorite);
end; $$;

-- ============ grants ============
do $$
declare fn text;
begin
  foreach fn in array array[
    'public.create_project(uuid,text,text,uuid,uuid,uuid,uuid[],public.project_visibility,public.project_status,date,date,text,text,bigint)',
    'public.update_project(uuid,text,text,public.project_status,public.project_visibility,uuid,uuid,date,date,bigint,text,text,public.billing_method,numeric,numeric,public.budget_type,numeric,public.budget_reset,boolean,boolean,boolean,integer[])',
    'public.set_project_archived(uuid,boolean)',
    'public.add_project_members(uuid,uuid[],public.project_member_role)',
    'public.remove_project_member(uuid,uuid)',
    'public.change_project_member_role(uuid,uuid,public.project_member_role)',
    'public.change_project_owner(uuid,uuid)',
    'public.create_project_section(uuid,text)',
    'public.update_project_section(uuid,text)',
    'public.reorder_project_sections(uuid,uuid[])',
    'public.toggle_project_favorite(uuid,boolean)'
  ] loop
    execute format('revoke all on function %s from public, anon', fn);
    execute format('grant execute on function %s to authenticated, service_role', fn);
  end loop;
end $$;