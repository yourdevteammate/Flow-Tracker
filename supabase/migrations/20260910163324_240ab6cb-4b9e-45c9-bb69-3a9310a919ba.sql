-- 1. Templates table ---------------------------------------------------------
create table public.project_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid references public.organizations(id) on delete cascade,
  name text not null,
  description text,
  structure jsonb not null default '{"sections": []}'::jsonb,
  is_system boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint project_templates_scope_check
    check ((is_system and organization_id is null) or (not is_system and organization_id is not null))
);

grant select, insert, update, delete on public.project_templates to authenticated;
grant all on public.project_templates to service_role;

alter table public.project_templates enable row level security;

create policy "Templates readable by system flag or organization"
  on public.project_templates for select to authenticated
  using (
    deleted_at is null
    and (
      is_system
      or organization_id in (
        select m.organization_id from public.organization_memberships m
        where m.user_id = auth.uid() and m.status = 'active'
      )
    )
  );

create policy "Owners and admins update their own templates"
  on public.project_templates for update to authenticated
  using (
    not is_system
    and organization_id in (
      select m.organization_id from public.organization_memberships m
      where m.user_id = auth.uid() and m.status = 'active' and m.role in ('owner','admin')
    )
  )
  with check (
    not is_system
    and organization_id in (
      select m.organization_id from public.organization_memberships m
      where m.user_id = auth.uid() and m.status = 'active' and m.role in ('owner','admin')
    )
  );

create policy "Owners and admins delete their own templates"
  on public.project_templates for delete to authenticated
  using (
    not is_system
    and organization_id in (
      select m.organization_id from public.organization_memberships m
      where m.user_id = auth.uid() and m.status = 'active' and m.role in ('owner','admin')
    )
  );

create index project_templates_org_idx on public.project_templates (organization_id) where deleted_at is null;

create trigger set_project_templates_updated_at
  before update on public.project_templates
  for each row execute function public.set_updated_at();

-- 2. Built-in templates -------------------------------------------------------
insert into public.project_templates (organization_id, name, description, is_system, structure)
values
  (null, 'Blank', 'An empty project with a single section.', true,
   '{"sections": [{"name": "To Do"}]}'::jsonb),
  (null, 'Project Management', 'A five-stage delivery board with a few starter tasks.', true,
   '{"sections": [
      {"name": "Backlog", "tasks": [
        {"title": "Collect requirements", "priority": "normal"},
        {"title": "Draft project brief", "priority": "high"}
      ]},
      {"name": "To Do", "tasks": [
        {"title": "Kick-off meeting", "priority": "high"},
        {"title": "Set milestones and dates", "priority": "normal"}
      ]},
      {"name": "In Progress"},
      {"name": "Review", "tasks": [
        {"title": "Stakeholder review", "priority": "normal"}
      ]},
      {"name": "Done"}
    ]}'::jsonb);

-- 3. Create a project from a template ----------------------------------------
create or replace function public.create_project_from_template(
  p_workspace_id uuid,
  p_name text,
  p_template_id uuid default null,
  p_description text default null,
  p_team_id uuid default null,
  p_client_id uuid default null,
  p_owner_membership_id uuid default null,
  p_member_ids uuid[] default '{}',
  p_visibility project_visibility default 'workspace',
  p_start_date date default null,
  p_due_date date default null,
  p_color text default null,
  p_estimated_minutes bigint default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_result jsonb;
  v_project uuid;
  v_org uuid;
  v_template record;
  v_section jsonb;
  v_task jsonb;
  v_section_id uuid;
  v_sections_applied int := 0;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '42501'; end if;

  v_result := public.create_project(
    p_workspace_id, p_name, p_description, p_team_id, p_client_id, p_owner_membership_id,
    coalesce(p_member_ids, '{}'), p_visibility, 'active'::project_status,
    p_start_date, p_due_date, p_color, null, p_estimated_minutes
  );
  v_project := (v_result ->> 'project_id')::uuid;

  if p_template_id is null then
    return jsonb_build_object('project_id', v_project, 'template_applied', false);
  end if;

  select organization_id into v_org from public.projects where id = v_project;

  select * into v_template from public.project_templates
   where id = p_template_id and deleted_at is null
     and (is_system or organization_id = v_org);
  if v_template.id is null then
    -- Unknown or foreign template: keep the project, skip the structure.
    return jsonb_build_object('project_id', v_project, 'template_applied', false);
  end if;

  -- Replace the default sections with the template's own. The project was just
  -- created, so there is nothing to move.
  delete from public.project_sections where project_id = v_project;

  for v_section in
    select value from jsonb_array_elements(coalesce(v_template.structure -> 'sections', '[]'::jsonb))
  loop
    if coalesce(btrim(v_section ->> 'name'), '') = '' then continue; end if;
    if v_sections_applied >= 25 then exit; end if;
    v_section_id := (public.create_project_section(v_project, btrim(v_section ->> 'name')) ->> 'section_id')::uuid;
    v_sections_applied := v_sections_applied + 1;

    for v_task in
      select value from jsonb_array_elements(coalesce(v_section -> 'tasks', '[]'::jsonb))
    loop
      if coalesce(btrim(v_task ->> 'title'), '') = '' then continue; end if;
      begin
        perform public.create_task(
          v_project,
          btrim(v_task ->> 'title'),
          nullif(btrim(coalesce(v_task ->> 'description', '')), ''),
          v_section_id,
          'todo'::task_status,
          coalesce(nullif(v_task ->> 'priority', ''), 'normal')::task_priority,
          null, null, null, '{}'::uuid[], '{}'::uuid[], null
        );
      exception when others then
        -- Degrade gracefully: a bad template row never fails project creation.
        null;
      end;
    end loop;
  end loop;

  if v_sections_applied = 0 then
    perform public.create_project_section(v_project, 'To Do');
  end if;

  return jsonb_build_object('project_id', v_project, 'template_applied', true);
end;
$$;

revoke all on function public.create_project_from_template(uuid, text, uuid, text, uuid, uuid, uuid, uuid[], project_visibility, date, date, text, bigint) from public, anon;
grant execute on function public.create_project_from_template(uuid, text, uuid, text, uuid, uuid, uuid, uuid[], project_visibility, date, date, text, bigint) to authenticated;

-- 4. Save an existing project as a custom template ----------------------------
create or replace function public.create_project_template_from_project(
  p_project_id uuid,
  p_name text,
  p_description text default null,
  p_include_tasks boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  p record;
  v_structure jsonb;
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  select * into p from public.projects where id = p_project_id and deleted_at is null;
  if p.id is null then raise exception 'Project not found' using errcode = '22023'; end if;
  if not private.can_create_project(p.organization_id, p.workspace_id) then
    raise exception 'You do not have permission to create templates' using errcode = '42501';
  end if;
  if not private.can_collaborate_project(p_project_id) then
    raise exception 'You do not have access to this project' using errcode = '42501';
  end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'Template name is required' using errcode = '22023'; end if;

  select jsonb_build_object('sections', coalesce(jsonb_agg(section_row order by position), '[]'::jsonb))
    into v_structure
  from (
    select s.position,
           jsonb_strip_nulls(jsonb_build_object(
             'name', s.name,
             'tasks', case when p_include_tasks then (
               select coalesce(jsonb_agg(jsonb_build_object('title', t.title, 'priority', t.priority::text)
                                         order by t.position), '[]'::jsonb)
               from public.tasks t
               where t.project_id = p_project_id and t.section_id = s.id
                 and t.deleted_at is null and t.parent_task_id is null
                 and t.status <> 'cancelled'
               limit 1
             ) else null end
           )) as section_row
    from public.project_sections s
    where s.project_id = p_project_id and s.deleted_at is null
    order by s.position
  ) rows;

  insert into public.project_templates (organization_id, name, description, structure, is_system, created_by)
  values (p.organization_id, btrim(p_name), nullif(btrim(coalesce(p_description, '')), ''),
          coalesce(v_structure, '{"sections": []}'::jsonb), false, auth.uid())
  returning id into v_id;

  return jsonb_build_object('template_id', v_id);
end;
$$;

revoke all on function public.create_project_template_from_project(uuid, text, text, boolean) from public, anon;
grant execute on function public.create_project_template_from_project(uuid, text, text, boolean) to authenticated;

-- 5. Push-create job logging ---------------------------------------------------
alter table public.sync_jobs drop constraint sync_jobs_trigger_check;
alter table public.sync_jobs add constraint sync_jobs_trigger_check
  check (trigger = any (array['manual','scheduled','webhook','push_create']));

create or replace function public.service_log_push_create_job(
  p_connection_id uuid,
  p_status text,
  p_items_processed integer default 0,
  p_items_failed integer default 0,
  p_error_message text default null,
  p_membership_id uuid default null,
  p_target_ids text[] default '{}'
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare c record; v_id uuid;
begin
  select id, organization_id, workspace_id into c
  from public.integration_connections where id = p_connection_id;
  if c.id is null then raise exception 'Integration connection not found'; end if;
  if p_status not in ('succeeded','failed','partial') then
    raise exception 'Invalid push job status';
  end if;

  insert into public.sync_jobs (
    organization_id, workspace_id, integration_connection_id, direction, status, trigger,
    started_at, completed_at, items_processed, items_failed, error_message,
    triggered_by_membership_id, target_external_ids, next_attempt_at
  ) values (
    c.organization_id, c.workspace_id, p_connection_id, 'push', p_status, 'push_create',
    now(), now(), coalesce(p_items_processed, 0), coalesce(p_items_failed, 0), p_error_message,
    p_membership_id, coalesce(p_target_ids, '{}'), now()
  ) returning id into v_id;

  return jsonb_build_object('id', v_id);
end;
$$;

revoke all on function public.service_log_push_create_job(uuid, text, integer, integer, text, uuid, text[]) from public, anon, authenticated;
grant execute on function public.service_log_push_create_job(uuid, text, integer, integer, text, uuid, text[]) to service_role;