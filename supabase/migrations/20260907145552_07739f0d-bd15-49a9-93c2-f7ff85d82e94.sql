
-- ============================================================
-- STAGE 8: PRODUCTION TASK MANAGEMENT
-- ============================================================

-- ---------- attachments table ----------
create table if not exists public.task_attachments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  uploaded_by_membership_id uuid references public.organization_memberships(id) on delete set null,
  file_name text not null,
  storage_path text not null unique,
  mime_type text,
  file_size bigint,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

grant select, insert, update on public.task_attachments to authenticated;
grant all on public.task_attachments to service_role;

alter table public.task_attachments enable row level security;

create policy task_attachments_select_task_viewers on public.task_attachments
  for select to authenticated
  using (deleted_at is null and private.can_view_task(task_id));

create policy task_attachments_insert_collaborators on public.task_attachments
  for insert to authenticated
  with check (
    private.can_collaborate_task(task_id)
    and private.membership_is_self(uploaded_by_membership_id)
    and exists (
      select 1 from public.tasks t
      where t.id = task_id
        and t.organization_id = task_attachments.organization_id
        and t.workspace_id = task_attachments.workspace_id
    )
  );

create policy task_attachments_update_owner_or_manager on public.task_attachments
  for update to authenticated
  using (
    private.membership_is_self(uploaded_by_membership_id)
    or private.has_org_role(organization_id, array['owner','admin'])
  )
  with check (
    private.membership_is_self(uploaded_by_membership_id)
    or private.has_org_role(organization_id, array['owner','admin'])
  );

create index if not exists task_attachments_task_idx on public.task_attachments (task_id) where deleted_at is null;

-- ---------- indexes for scalable task lists ----------
create index if not exists tasks_project_section_position_idx on public.tasks (project_id, section_id, position) where deleted_at is null;
create index if not exists tasks_project_status_idx on public.tasks (project_id, status) where deleted_at is null;
create index if not exists tasks_parent_idx on public.tasks (parent_task_id) where deleted_at is null;
create index if not exists tasks_due_date_idx on public.tasks (workspace_id, due_date) where deleted_at is null;
create index if not exists task_assignees_membership_idx on public.task_assignees (organization_membership_id);
create index if not exists task_comments_task_idx on public.task_comments (task_id) where deleted_at is null;

-- ---------- helpers ----------
create or replace function private.can_manage_task(_task uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select private.can_manage_project((select t.project_id from public.tasks t where t.id = _task))
$$;

create or replace function private.task_audit(_task uuid, _action text, _old jsonb, _new jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare t record;
begin
  select organization_id, workspace_id into t from public.tasks where id = _task;
  insert into public.audit_logs (organization_id, workspace_id, actor_membership_id, entity_type, entity_id, action, old_values, new_values)
  values (t.organization_id, t.workspace_id, private.current_membership_id(t.organization_id), 'task', _task, _action, _old, _new);
end; $$;

-- ---------- task integrity trigger ----------
create or replace function private.enforce_task_integrity()
returns trigger language plpgsql security definer set search_path = public as $$
declare p record; anc uuid; depth int := 0;
begin
  -- project / tenant consistency
  select organization_id, workspace_id into p from public.projects where id = new.project_id;
  if p.organization_id is null then
    raise exception 'Project not found';
  end if;
  new.organization_id := p.organization_id;
  new.workspace_id := p.workspace_id;

  -- section must belong to the same project
  if new.section_id is not null then
    if not exists (
      select 1 from public.project_sections s
      where s.id = new.section_id and s.project_id = new.project_id and s.deleted_at is null
    ) then
      raise exception 'Section does not belong to this project';
    end if;
  end if;

  -- parent rules
  if new.parent_task_id is not null then
    if new.parent_task_id = new.id then
      raise exception 'A task cannot be its own subtask';
    end if;
    if not exists (
      select 1 from public.tasks t
      where t.id = new.parent_task_id and t.project_id = new.project_id and t.deleted_at is null
    ) then
      raise exception 'Parent task must belong to the same project';
    end if;
    anc := new.parent_task_id;
    while anc is not null and depth < 20 loop
      if anc = new.id then
        raise exception 'Circular subtask relationship is not allowed';
      end if;
      select parent_task_id into anc from public.tasks where id = anc;
      depth := depth + 1;
    end loop;
  end if;

  -- dates & estimate
  if new.start_date is not null and new.due_date is not null and new.due_date < new.start_date then
    raise exception 'Due date cannot be earlier than the start date';
  end if;
  if new.estimated_minutes is not null and new.estimated_minutes < 0 then
    raise exception 'Estimate cannot be negative';
  end if;

  -- completion timestamp is server-derived
  if new.status = 'completed' then
    if tg_op = 'INSERT' or old.status is distinct from 'completed' then
      new.completed_at := now();
    end if;
  else
    new.completed_at := null;
  end if;

  -- integration fields stay protected from ordinary users
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.source_type := 'internal';
      new.external_id := null;
      new.external_url := null;
      new.integration_connection_id := null;
    else
      new.source_type := old.source_type;
      new.external_id := old.external_id;
      new.external_url := old.external_url;
      new.integration_connection_id := old.integration_connection_id;
      new.created_by := old.created_by;
    end if;
  end if;

  return new;
end; $$;

drop trigger if exists tasks_enforce_integrity on public.tasks;
create trigger tasks_enforce_integrity
  before insert or update on public.tasks
  for each row execute function private.enforce_task_integrity();

-- ---------- dependency integrity ----------
create or replace function private.enforce_task_dependency_rules()
returns trigger language plpgsql security definer set search_path = public as $$
declare a record; b record; loop_found boolean;
begin
  if new.task_id = new.depends_on_task_id then
    raise exception 'A task cannot depend on itself';
  end if;
  select organization_id, workspace_id into a from public.tasks where id = new.task_id;
  select organization_id, workspace_id into b from public.tasks where id = new.depends_on_task_id;
  if a.organization_id is null or b.organization_id is null then
    raise exception 'Task not found';
  end if;
  if a.organization_id <> b.organization_id or a.workspace_id <> b.workspace_id then
    raise exception 'Dependencies must stay inside the same workspace';
  end if;
  new.organization_id := a.organization_id;

  with recursive chain as (
    select d.depends_on_task_id as node from public.task_dependencies d where d.task_id = new.depends_on_task_id
    union
    select d.depends_on_task_id from public.task_dependencies d join chain c on d.task_id = c.node
  )
  select exists (select 1 from chain where node = new.task_id) into loop_found;
  if loop_found then
    raise exception 'Circular dependency is not allowed';
  end if;
  return new;
end; $$;

drop trigger if exists task_dependencies_rules on public.task_dependencies;
create trigger task_dependencies_rules
  before insert or update on public.task_dependencies
  for each row execute function private.enforce_task_dependency_rules();

create unique index if not exists task_dependencies_unique_idx
  on public.task_dependencies (task_id, depends_on_task_id);
create unique index if not exists task_tags_unique_idx
  on public.task_tags (task_id, tag_id);
create unique index if not exists task_assignees_unique_idx
  on public.task_assignees (task_id, organization_membership_id);

-- ============================================================
-- SECURE TASK RPCS
-- ============================================================

create or replace function public.create_task(
  p_project_id uuid,
  p_title text,
  p_description text default null,
  p_section_id uuid default null,
  p_status task_status default 'todo',
  p_priority task_priority default 'normal',
  p_start_date date default null,
  p_due_date date default null,
  p_estimated_minutes bigint default null,
  p_assignee_ids uuid[] default '{}',
  p_tag_ids uuid[] default '{}',
  p_parent_task_id uuid default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_task uuid; v_section uuid; v_pos numeric; v_org uuid; v_ws uuid; v_m uuid; v_actor uuid;
begin
  if not private.can_collaborate_project(p_project_id) then
    raise exception 'You do not have access to this project';
  end if;
  if coalesce(btrim(p_title), '') = '' then
    raise exception 'Task title is required';
  end if;

  select organization_id, workspace_id into v_org, v_ws from public.projects where id = p_project_id;
  v_actor := private.current_membership_id(v_org);

  v_section := p_section_id;
  if v_section is null and p_parent_task_id is null then
    select id into v_section from public.project_sections
    where project_id = p_project_id and deleted_at is null order by position, created_at limit 1;
  end if;

  select coalesce(max(position), 0) + 1000 into v_pos from public.tasks
  where project_id = p_project_id and section_id is not distinct from v_section and deleted_at is null;

  insert into public.tasks (
    organization_id, workspace_id, project_id, section_id, parent_task_id,
    title, description, status, priority, start_date, due_date, estimated_minutes,
    created_by, source_type, position
  ) values (
    v_org, v_ws, p_project_id, v_section, p_parent_task_id,
    btrim(p_title), nullif(btrim(coalesce(p_description, '')), ''), coalesce(p_status, 'todo'),
    coalesce(p_priority, 'normal'), p_start_date, p_due_date, p_estimated_minutes,
    auth.uid(), 'internal', coalesce(v_pos, 1000)
  ) returning id into v_task;

  foreach v_m in array coalesce(p_assignee_ids, '{}') loop
    if not private.project_member_eligible(p_project_id, v_m) then
      raise exception 'Assignee is not eligible for this project';
    end if;
    insert into public.task_assignees (task_id, organization_membership_id, assigned_by)
    values (v_task, v_m, v_actor) on conflict do nothing;
  end loop;

  foreach v_m in array coalesce(p_tag_ids, '{}') loop
    if not exists (select 1 from public.tags g where g.id = v_m and g.workspace_id = v_ws and g.organization_id = v_org) then
      raise exception 'Tag does not belong to this workspace';
    end if;
    insert into public.task_tags (task_id, tag_id) values (v_task, v_m) on conflict do nothing;
  end loop;

  perform private.task_audit(v_task, case when p_parent_task_id is null then 'task_created' else 'subtask_created' end,
    null, jsonb_build_object('title', btrim(p_title), 'project_id', p_project_id, 'parent_task_id', p_parent_task_id));

  return jsonb_build_object('task_id', v_task);
end; $$;

create or replace function public.update_task(
  p_task_id uuid,
  p_title text,
  p_description text default null,
  p_section_id uuid default null,
  p_status task_status default null,
  p_priority task_priority default null,
  p_start_date date default null,
  p_due_date date default null,
  p_estimated_minutes bigint default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare t record;
begin
  select * into t from public.tasks where id = p_task_id and deleted_at is null;
  if t.id is null then raise exception 'Task not found'; end if;
  if not private.can_collaborate_task(p_task_id) then
    raise exception 'You do not have access to this task';
  end if;
  if coalesce(btrim(p_title), '') = '' then raise exception 'Task title is required'; end if;

  update public.tasks set
    title = btrim(p_title),
    description = nullif(btrim(coalesce(p_description, '')), ''),
    section_id = p_section_id,
    status = coalesce(p_status, t.status),
    priority = coalesce(p_priority, t.priority),
    start_date = p_start_date,
    due_date = p_due_date,
    estimated_minutes = p_estimated_minutes,
    updated_at = now()
  where id = p_task_id;

  perform private.task_audit(p_task_id, 'task_updated',
    to_jsonb(t) - 'description', jsonb_build_object('title', btrim(p_title), 'status', coalesce(p_status, t.status), 'priority', coalesce(p_priority, t.priority)));

  if p_status is not null and p_status is distinct from t.status then
    perform private.task_audit(p_task_id,
      case when p_status = 'completed' then 'task_completed'
           when t.status = 'completed' then 'task_reopened'
           else 'task_status_changed' end,
      jsonb_build_object('status', t.status), jsonb_build_object('status', p_status));
  end if;
  if p_priority is not null and p_priority is distinct from t.priority then
    perform private.task_audit(p_task_id, 'task_priority_changed', jsonb_build_object('priority', t.priority), jsonb_build_object('priority', p_priority));
  end if;
  if p_start_date is distinct from t.start_date or p_due_date is distinct from t.due_date then
    perform private.task_audit(p_task_id, 'task_dates_changed',
      jsonb_build_object('start_date', t.start_date, 'due_date', t.due_date),
      jsonb_build_object('start_date', p_start_date, 'due_date', p_due_date));
  end if;
  if p_estimated_minutes is distinct from t.estimated_minutes then
    perform private.task_audit(p_task_id, 'task_estimate_changed',
      jsonb_build_object('estimated_minutes', t.estimated_minutes), jsonb_build_object('estimated_minutes', p_estimated_minutes));
  end if;
  if p_section_id is distinct from t.section_id then
    perform private.task_audit(p_task_id, 'task_section_changed',
      jsonb_build_object('section_id', t.section_id), jsonb_build_object('section_id', p_section_id));
  end if;

  return jsonb_build_object('task_id', p_task_id);
end; $$;

create or replace function public.set_task_status(p_task_id uuid, p_status task_status)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record;
begin
  select * into t from public.tasks where id = p_task_id and deleted_at is null;
  if t.id is null then raise exception 'Task not found'; end if;
  if not private.can_collaborate_task(p_task_id) then raise exception 'You do not have access to this task'; end if;

  update public.tasks set status = p_status, updated_at = now() where id = p_task_id;
  perform private.task_audit(p_task_id,
    case when p_status = 'completed' then 'task_completed'
         when t.status = 'completed' then 'task_reopened'
         else 'task_status_changed' end,
    jsonb_build_object('status', t.status), jsonb_build_object('status', p_status));
  return jsonb_build_object('task_id', p_task_id, 'status', p_status);
end; $$;

create or replace function public.move_task(p_task_id uuid, p_section_id uuid default null, p_position numeric default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; v_pos numeric;
begin
  select * into t from public.tasks where id = p_task_id and deleted_at is null;
  if t.id is null then raise exception 'Task not found'; end if;
  if not private.can_collaborate_task(p_task_id) then raise exception 'You do not have access to this task'; end if;

  if p_position is null then
    select coalesce(max(position), 0) + 1000 into v_pos from public.tasks
    where project_id = t.project_id and section_id is not distinct from p_section_id and deleted_at is null and id <> p_task_id;
  else
    v_pos := p_position;
  end if;

  update public.tasks set section_id = p_section_id, position = v_pos, updated_at = now() where id = p_task_id;

  if p_section_id is distinct from t.section_id then
    perform private.task_audit(p_task_id, 'task_section_changed',
      jsonb_build_object('section_id', t.section_id), jsonb_build_object('section_id', p_section_id));
  end if;
  return jsonb_build_object('task_id', p_task_id, 'section_id', p_section_id, 'position', v_pos);
end; $$;

create or replace function public.reorder_tasks(p_project_id uuid, p_section_id uuid, p_task_ids uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare i int;
begin
  if not private.can_collaborate_project(p_project_id) then
    raise exception 'You do not have access to this project';
  end if;
  for i in 1 .. coalesce(array_length(p_task_ids, 1), 0) loop
    update public.tasks
      set position = i * 1000, section_id = p_section_id, updated_at = now()
      where id = p_task_ids[i] and project_id = p_project_id and deleted_at is null;
  end loop;
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.delete_task(p_task_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not private.can_manage_task(p_task_id) then
    raise exception 'You cannot delete this task';
  end if;
  perform private.task_audit(p_task_id, 'task_deleted', null, null);
  update public.tasks set deleted_at = now(), updated_at = now()
    where id = p_task_id and deleted_at is null;
  update public.tasks set deleted_at = now(), updated_at = now()
    where parent_task_id = p_task_id and deleted_at is null;
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.set_task_assignees(p_task_id uuid, p_membership_ids uuid[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; v_m uuid; v_actor uuid;
begin
  select * into t from public.tasks where id = p_task_id and deleted_at is null;
  if t.id is null then raise exception 'Task not found'; end if;
  if not private.can_collaborate_task(p_task_id) then raise exception 'You do not have access to this task'; end if;
  v_actor := private.current_membership_id(t.organization_id);

  foreach v_m in array coalesce(p_membership_ids, '{}') loop
    if not private.project_member_eligible(t.project_id, v_m) then
      raise exception 'Assignee is not eligible for this project';
    end if;
  end loop;

  insert into public.task_assignees (task_id, organization_membership_id, assigned_by)
  select p_task_id, m, v_actor from unnest(coalesce(p_membership_ids, '{}')) m
  on conflict do nothing;

  for v_m in
    select organization_membership_id from public.task_assignees
    where task_id = p_task_id and organization_membership_id <> all (coalesce(p_membership_ids, '{}'))
  loop
    delete from public.task_assignees where task_id = p_task_id and organization_membership_id = v_m;
    perform private.task_audit(p_task_id, 'task_assignee_removed', jsonb_build_object('membership_id', v_m), null);
  end loop;

  perform private.task_audit(p_task_id, 'task_assignee_added', null, jsonb_build_object('membership_ids', p_membership_ids));
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.add_task_tag(p_task_id uuid, p_tag_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record;
begin
  select * into t from public.tasks where id = p_task_id and deleted_at is null;
  if t.id is null then raise exception 'Task not found'; end if;
  if not private.can_collaborate_task(p_task_id) then raise exception 'You do not have access to this task'; end if;
  if not exists (select 1 from public.tags g where g.id = p_tag_id and g.workspace_id = t.workspace_id and g.organization_id = t.organization_id) then
    raise exception 'Tag does not belong to this workspace';
  end if;
  insert into public.task_tags (task_id, tag_id) values (p_task_id, p_tag_id) on conflict do nothing;
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.remove_task_tag(p_task_id uuid, p_tag_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not private.can_collaborate_task(p_task_id) then raise exception 'You do not have access to this task'; end if;
  delete from public.task_tags where task_id = p_task_id and tag_id = p_tag_id;
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.create_workspace_tag(p_workspace_id uuid, p_name text, p_color text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_org uuid; v_id uuid;
begin
  if not private.can_access_workspace(p_workspace_id) then raise exception 'No workspace access'; end if;
  select organization_id into v_org from public.workspaces where id = p_workspace_id;
  if private.current_org_role(v_org) = 'guest' then raise exception 'Guests cannot create tags'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'Tag name is required'; end if;

  select id into v_id from public.tags where workspace_id = p_workspace_id and lower(name) = lower(btrim(p_name));
  if v_id is not null then return jsonb_build_object('tag_id', v_id); end if;

  insert into public.tags (organization_id, workspace_id, name, color)
  values (v_org, p_workspace_id, btrim(p_name), p_color)
  returning id into v_id;
  return jsonb_build_object('tag_id', v_id);
end; $$;

create or replace function public.add_task_dependency(p_task_id uuid, p_depends_on_task_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record;
begin
  select * into t from public.tasks where id = p_task_id and deleted_at is null;
  if t.id is null then raise exception 'Task not found'; end if;
  if not private.can_collaborate_task(p_task_id) then raise exception 'You do not have access to this task'; end if;
  if not private.can_view_task(p_depends_on_task_id) then raise exception 'You do not have access to the blocking task'; end if;
  if exists (select 1 from public.task_dependencies where task_id = p_task_id and depends_on_task_id = p_depends_on_task_id) then
    return jsonb_build_object('ok', true);
  end if;
  insert into public.task_dependencies (organization_id, task_id, depends_on_task_id)
  values (t.organization_id, p_task_id, p_depends_on_task_id);
  perform private.task_audit(p_task_id, 'dependency_added', null, jsonb_build_object('depends_on_task_id', p_depends_on_task_id));
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.remove_task_dependency(p_task_id uuid, p_depends_on_task_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not private.can_collaborate_task(p_task_id) then raise exception 'You do not have access to this task'; end if;
  delete from public.task_dependencies where task_id = p_task_id and depends_on_task_id = p_depends_on_task_id;
  perform private.task_audit(p_task_id, 'dependency_removed', jsonb_build_object('depends_on_task_id', p_depends_on_task_id), null);
  return jsonb_build_object('ok', true);
end; $$;

-- ---------- comments ----------
create or replace function public.add_task_comment(p_task_id uuid, p_content text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; v_id uuid; v_actor uuid;
begin
  select * into t from public.tasks where id = p_task_id and deleted_at is null;
  if t.id is null then raise exception 'Task not found'; end if;
  if not private.can_collaborate_task(p_task_id) then raise exception 'You do not have access to this task'; end if;
  if coalesce(btrim(p_content), '') = '' then raise exception 'Comment cannot be empty'; end if;
  v_actor := private.current_membership_id(t.organization_id);

  insert into public.task_comments (organization_id, workspace_id, task_id, author_membership_id, content)
  values (t.organization_id, t.workspace_id, p_task_id, v_actor, btrim(p_content))
  returning id into v_id;

  perform private.task_audit(p_task_id, 'comment_added', null, jsonb_build_object('comment_id', v_id));
  return jsonb_build_object('comment_id', v_id);
end; $$;

create or replace function public.update_task_comment(p_comment_id uuid, p_content text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c record;
begin
  select * into c from public.task_comments where id = p_comment_id and deleted_at is null;
  if c.id is null then raise exception 'Comment not found'; end if;
  if not private.membership_is_self(c.author_membership_id) then
    raise exception 'You can only edit your own comment';
  end if;
  if coalesce(btrim(p_content), '') = '' then raise exception 'Comment cannot be empty'; end if;
  update public.task_comments set content = btrim(p_content), updated_at = now() where id = p_comment_id;
  return jsonb_build_object('ok', true);
end; $$;

create or replace function public.delete_task_comment(p_comment_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c record;
begin
  select * into c from public.task_comments where id = p_comment_id and deleted_at is null;
  if c.id is null then raise exception 'Comment not found'; end if;
  if not (private.membership_is_self(c.author_membership_id)
          or private.has_org_role(c.organization_id, array['owner','admin'])) then
    raise exception 'You cannot remove this comment';
  end if;
  update public.task_comments set deleted_at = now(), updated_at = now() where id = p_comment_id;
  return jsonb_build_object('ok', true);
end; $$;

-- ---------- attachments ----------
create or replace function public.register_task_attachment(
  p_task_id uuid, p_file_name text, p_storage_path text, p_mime_type text default null, p_file_size bigint default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare t record; v_id uuid; v_actor uuid;
begin
  select * into t from public.tasks where id = p_task_id and deleted_at is null;
  if t.id is null then raise exception 'Task not found'; end if;
  if not private.can_collaborate_task(p_task_id) then raise exception 'You do not have access to this task'; end if;
  v_actor := private.current_membership_id(t.organization_id);

  insert into public.task_attachments (organization_id, workspace_id, task_id, uploaded_by_membership_id, file_name, storage_path, mime_type, file_size)
  values (t.organization_id, t.workspace_id, p_task_id, v_actor, p_file_name, p_storage_path, p_mime_type, p_file_size)
  returning id into v_id;

  perform private.task_audit(p_task_id, 'attachment_added', null, jsonb_build_object('attachment_id', v_id, 'file_name', p_file_name));
  return jsonb_build_object('attachment_id', v_id);
end; $$;

create or replace function public.delete_task_attachment(p_attachment_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a record;
begin
  select * into a from public.task_attachments where id = p_attachment_id and deleted_at is null;
  if a.id is null then raise exception 'Attachment not found'; end if;
  if not (private.membership_is_self(a.uploaded_by_membership_id) or private.can_manage_task(a.task_id)) then
    raise exception 'You cannot remove this attachment';
  end if;
  update public.task_attachments set deleted_at = now() where id = p_attachment_id;
  return jsonb_build_object('ok', true);
end; $$;

-- ---------- safe section removal ----------
create or replace function public.delete_project_section(p_section_id uuid, p_move_to_section_id uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record; v_target uuid;
begin
  select * into s from public.project_sections where id = p_section_id and deleted_at is null;
  if s.id is null then raise exception 'Section not found'; end if;
  if not private.can_manage_project(s.project_id) then raise exception 'You cannot manage this project'; end if;

  v_target := p_move_to_section_id;
  if v_target is not null then
    if not exists (select 1 from public.project_sections x where x.id = v_target and x.project_id = s.project_id and x.deleted_at is null and x.id <> p_section_id) then
      raise exception 'Destination section is not valid for this project';
    end if;
  else
    select id into v_target from public.project_sections
    where project_id = s.project_id and deleted_at is null and id <> p_section_id
    order by position, created_at limit 1;
    if v_target is null and exists (select 1 from public.tasks t where t.section_id = p_section_id and t.deleted_at is null) then
      raise exception 'Move the tasks to another section first';
    end if;
  end if;

  update public.tasks set section_id = v_target, updated_at = now()
    where section_id = p_section_id and deleted_at is null;
  update public.project_sections set deleted_at = now(), updated_at = now() where id = p_section_id;

  perform private.project_audit(s.project_id, 'section_deleted', jsonb_build_object('section_id', p_section_id), jsonb_build_object('moved_to', v_target));
  return jsonb_build_object('ok', true);
end; $$;

-- ---------- grants ----------
do $$
declare fn text;
begin
  foreach fn in array array[
    'create_task(uuid,text,text,uuid,task_status,task_priority,date,date,bigint,uuid[],uuid[],uuid)',
    'update_task(uuid,text,text,uuid,task_status,task_priority,date,date,bigint)',
    'set_task_status(uuid,task_status)',
    'move_task(uuid,uuid,numeric)',
    'reorder_tasks(uuid,uuid,uuid[])',
    'delete_task(uuid)',
    'set_task_assignees(uuid,uuid[])',
    'add_task_tag(uuid,uuid)',
    'remove_task_tag(uuid,uuid)',
    'create_workspace_tag(uuid,text,text)',
    'add_task_dependency(uuid,uuid)',
    'remove_task_dependency(uuid,uuid)',
    'add_task_comment(uuid,text)',
    'update_task_comment(uuid,text)',
    'delete_task_comment(uuid)',
    'register_task_attachment(uuid,text,text,text,bigint)',
    'delete_task_attachment(uuid)',
    'delete_project_section(uuid,uuid)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', fn);
    execute format('grant execute on function public.%s to authenticated', fn);
  end loop;
end $$;
