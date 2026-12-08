create or replace function private.project_has_running_timer(_project_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.active_timers at
    left join public.tasks t on t.id = at.task_id
    where at.project_id = _project_id or t.project_id = _project_id
  );
$$;

revoke all on function private.project_has_running_timer(uuid) from public, anon;
grant execute on function private.project_has_running_timer(uuid) to authenticated, service_role;

create or replace function private.task_has_running_timer(_task_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.active_timers at
    join public.tasks t on t.id = at.task_id
    where at.task_id = _task_id or t.parent_task_id = _task_id
  );
$$;

revoke all on function private.task_has_running_timer(uuid) from public, anon;
grant execute on function private.task_has_running_timer(uuid) to authenticated, service_role;

create or replace function public.delete_project(p_project_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  p record;
  v_task_count integer;
  v_section_count integer;
begin
  select * into p
  from public.projects
  where id = p_project_id and deleted_at is null
  for update;

  if p.id is null then
    raise exception 'Project not found' using errcode = '22023';
  end if;
  if not private.can_administer_project(p_project_id) then
    raise exception 'You do not have permission to delete this project' using errcode = '42501';
  end if;
  if private.project_has_running_timer(p_project_id) then
    raise exception 'Stop all running timers on this project before deleting it' using errcode = '23503';
  end if;

  select count(*) into v_task_count
  from public.tasks
  where project_id = p_project_id and deleted_at is null;
  select count(*) into v_section_count
  from public.project_sections
  where project_id = p_project_id and deleted_at is null;

  update public.tasks
  set deleted_at = now(), updated_at = now()
  where project_id = p_project_id and deleted_at is null;

  update public.project_sections
  set deleted_at = now(), updated_at = now()
  where project_id = p_project_id and deleted_at is null;

  update public.projects
  set deleted_at = now(), updated_at = now()
  where id = p_project_id and deleted_at is null;

  perform private.project_audit(
    p_project_id,
    'project_deleted',
    jsonb_build_object('status', p.status),
    jsonb_build_object('deleted_at', now(), 'tracked_time_preserved', true)
  );

  return jsonb_build_object(
    'project_id', p_project_id,
    'deleted_tasks', v_task_count,
    'deleted_sections', v_section_count,
    'tracked_time_preserved', true
  );
end;
$$;

revoke all on function public.delete_project(uuid) from public, anon;
grant execute on function public.delete_project(uuid) to authenticated, service_role;

create or replace function public.delete_project_section(
  p_section_id uuid,
  p_move_to_section_id uuid default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  s record;
  v_moved_count integer;
begin
  select * into s
  from public.project_sections
  where id = p_section_id and deleted_at is null
  for update;

  if s.id is null then
    raise exception 'Section not found' using errcode = '22023';
  end if;
  if not private.can_manage_project(s.project_id) then
    raise exception 'You cannot manage this project' using errcode = '42501';
  end if;

  if p_move_to_section_id is not null and not exists (
    select 1
    from public.project_sections target
    where target.id = p_move_to_section_id
      and target.project_id = s.project_id
      and target.deleted_at is null
      and target.id <> p_section_id
  ) then
    raise exception 'Destination section is not valid for this project' using errcode = '22023';
  end if;

  update public.tasks
  set section_id = p_move_to_section_id, updated_at = now()
  where section_id = p_section_id and deleted_at is null;
  get diagnostics v_moved_count = row_count;

  update public.project_sections
  set deleted_at = now(), updated_at = now()
  where id = p_section_id and deleted_at is null;

  perform private.project_audit(
    s.project_id,
    'section_deleted',
    jsonb_build_object('section_id', p_section_id),
    jsonb_build_object('moved_to', p_move_to_section_id, 'moved_tasks', v_moved_count)
  );

  return jsonb_build_object(
    'section_id', p_section_id,
    'moved_to_section_id', p_move_to_section_id,
    'moved_tasks', v_moved_count
  );
end;
$$;

revoke all on function public.delete_project_section(uuid, uuid) from public, anon;
grant execute on function public.delete_project_section(uuid, uuid) to authenticated, service_role;

create or replace function public.delete_task(p_task_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  t record;
  v_deleted_count integer;
begin
  select * into t
  from public.tasks
  where id = p_task_id and deleted_at is null
  for update;

  if t.id is null then
    raise exception 'Task not found' using errcode = '22023';
  end if;
  if not private.can_manage_task(p_task_id) then
    raise exception 'You cannot delete this task' using errcode = '42501';
  end if;
  if private.task_has_running_timer(p_task_id) then
    raise exception 'Stop the running timer on this task or its subtasks before deleting it' using errcode = '23503';
  end if;

  perform private.task_audit(p_task_id, 'task_deleted', null, null);

  update public.tasks
  set deleted_at = now(), updated_at = now()
  where (id = p_task_id or parent_task_id = p_task_id) and deleted_at is null;
  get diagnostics v_deleted_count = row_count;

  return jsonb_build_object('task_id', p_task_id, 'deleted_tasks', v_deleted_count);
end;
$$;

revoke all on function public.delete_task(uuid) from public, anon;
grant execute on function public.delete_task(uuid) to authenticated, service_role;