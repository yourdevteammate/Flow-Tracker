CREATE OR REPLACE FUNCTION private.enforce_task_integrity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p record; anc uuid; depth int := 0;
begin
  select organization_id, workspace_id into p from public.projects where id = new.project_id;
  if p.organization_id is null then
    raise exception 'Project not found';
  end if;
  new.organization_id := p.organization_id;
  new.workspace_id := p.workspace_id;

  -- section must belong to the same project (only when it is being set or changed)
  if new.section_id is not null
     and (tg_op = 'INSERT' or new.section_id is distinct from old.section_id
          or new.project_id is distinct from old.project_id) then
    if not exists (
      select 1 from public.project_sections s
      where s.id = new.section_id and s.project_id = new.project_id and s.deleted_at is null
    ) then
      raise exception 'Section does not belong to this project';
    end if;
  end if;

  -- parent rules (only when the parent link is being set or changed)
  if new.parent_task_id is not null
     and (tg_op = 'INSERT' or new.parent_task_id is distinct from old.parent_task_id
          or new.project_id is distinct from old.project_id) then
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

  if new.start_date is not null and new.due_date is not null and new.due_date < new.start_date then
    raise exception 'Due date cannot be earlier than the start date';
  end if;
  if new.estimated_minutes is not null and new.estimated_minutes < 0 then
    raise exception 'Estimate cannot be negative';
  end if;

  if new.status = 'completed' then
    if tg_op = 'INSERT' or old.status is distinct from 'completed' then
      new.completed_at := now();
    end if;
  else
    new.completed_at := null;
  end if;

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
end; $function$;