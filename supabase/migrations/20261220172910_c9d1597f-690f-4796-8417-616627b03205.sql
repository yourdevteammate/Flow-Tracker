-- ============ tables ============
create table public.project_sync_settings (
  project_id uuid primary key references public.projects(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  enabled boolean not null default true,
  enabled_by_membership_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index project_sync_settings_workspace_idx on public.project_sync_settings (workspace_id) where enabled;
create index project_sync_settings_org_idx on public.project_sync_settings (organization_id);
grant select on public.project_sync_settings to authenticated;
grant all on public.project_sync_settings to service_role;
alter table public.project_sync_settings enable row level security;
create policy project_sync_settings_select on public.project_sync_settings
  for select to authenticated using (private.can_view_project(project_id));
create trigger project_sync_settings_updated_at before update on public.project_sync_settings
  for each row execute function public.set_updated_at();

create table public.sync_outbox (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  connection_id uuid not null references public.integration_connections(id) on delete cascade,
  project_id uuid not null,
  entity_type text not null check (entity_type in ('project','task')),
  entity_id uuid not null,
  event text not null check (event in ('project.created','project.updated','project.deleted','task.created','task.updated','task.deleted')),
  status text not null default 'pending' check (status in ('pending','sending','delivered','failed','superseded')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  claimed_at timestamptz,
  delivered_at timestamptz,
  response_status integer,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index sync_outbox_pending_uniq on public.sync_outbox (connection_id, entity_type, entity_id) where status = 'pending';
create index sync_outbox_due_idx on public.sync_outbox (next_attempt_at, seq) where status = 'pending';
create index sync_outbox_org_idx on public.sync_outbox (organization_id, seq desc);
create index sync_outbox_connection_idx on public.sync_outbox (connection_id, seq desc);
create index sync_outbox_project_idx on public.sync_outbox (project_id);
create index sync_outbox_workspace_idx on public.sync_outbox (workspace_id);
grant select on public.sync_outbox to authenticated;
grant all on public.sync_outbox to service_role;
alter table public.sync_outbox enable row level security;
create policy sync_outbox_select_owner_admin on public.sync_outbox
  for select to authenticated using (private.has_org_role(organization_id, array['owner','admin']));

-- ============ helpers ============
create or replace function private.inhouse_connection(_workspace uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select id from public.integration_connections
   where workspace_id = _workspace and provider = 'inhouse' and status = 'connected' and deleted_at is null
   order by created_at desc limit 1
$$;

create or replace function private.sync_enqueue(_project uuid, _entity_type text, _entity_id uuid, _event text)
returns void language plpgsql security definer set search_path = '' as $$
declare s record; v_conn uuid;
begin
  -- Changes applied from the in-house platform are never echoed back to it.
  if coalesce(current_setting('flowtracker.sync_origin', true), '') = 'inhouse' then return; end if;
  select organization_id, workspace_id into s from public.project_sync_settings where project_id = _project and enabled;
  if not found then return; end if;
  v_conn := private.inhouse_connection(s.workspace_id);
  if v_conn is null then return; end if;
  insert into public.sync_outbox as o (organization_id, workspace_id, connection_id, project_id, entity_type, entity_id, event)
  values (s.organization_id, s.workspace_id, v_conn, _project, _entity_type, _entity_id, _event)
  on conflict (connection_id, entity_type, entity_id) where status = 'pending'
  do update set event = case when excluded.event like '%.deleted' then excluded.event else o.event end, updated_at = now();
end $$;

create or replace function private.sync_set_mapping(_conn uuid, _org uuid, _type text, _internal uuid, _external text, _remote_ts timestamptz)
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.external_entity_mappings
   where integration_connection_id = _conn and entity_type = _type and external_id = _external and internal_entity_id <> _internal;
  insert into public.external_entity_mappings as m (organization_id, integration_connection_id, entity_type, internal_entity_id, external_id, sync_metadata, last_synced_at)
  values (_org, _conn, _type, _internal, _external,
          case when _remote_ts is null then null else jsonb_build_object('remote_ts', _remote_ts) end, now())
  on conflict (integration_connection_id, entity_type, internal_entity_id)
  do update set external_id = excluded.external_id,
                sync_metadata = coalesce(excluded.sync_metadata, m.sync_metadata),
                last_synced_at = now(), updated_at = now();
end $$;

-- ============ change tracking ============
create or replace function private.sync_task_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.deleted_at is null then perform private.sync_enqueue(new.project_id, 'task', new.id, 'task.created'); end if;
  elsif new.deleted_at is not null and old.deleted_at is null then
    perform private.sync_enqueue(new.project_id, 'task', new.id, 'task.deleted');
  elsif new.deleted_at is null and (
       new.title is distinct from old.title or new.description is distinct from old.description
    or new.section_id is distinct from old.section_id or new.status is distinct from old.status
    or new.priority is distinct from old.priority or new.start_date is distinct from old.start_date
    or new.due_date is distinct from old.due_date or new.estimated_minutes is distinct from old.estimated_minutes
    or new.parent_task_id is distinct from old.parent_task_id or old.deleted_at is not null) then
    perform private.sync_enqueue(new.project_id, 'task', new.id, 'task.updated');
  end if;
  return null;
end $$;
create trigger tasks_sync_outbox after insert or update on public.tasks
  for each row execute function private.sync_task_changed();

create or replace function private.sync_project_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.deleted_at is not null and old.deleted_at is null then
    perform private.sync_enqueue(new.id, 'project', new.id, 'project.deleted');
  elsif new.deleted_at is null and (
       new.name is distinct from old.name or new.description is distinct from old.description
    or new.status is distinct from old.status or new.start_date is distinct from old.start_date
    or new.due_date is distinct from old.due_date) then
    perform private.sync_enqueue(new.id, 'project', new.id, 'project.updated');
  end if;
  return null;
end $$;
create trigger projects_sync_outbox after update on public.projects
  for each row execute function private.sync_project_changed();

create or replace function private.sync_assignee_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_task uuid; v_project uuid;
begin
  if tg_op = 'DELETE' then v_task := old.task_id; else v_task := new.task_id; end if;
  select project_id into v_project from public.tasks where id = v_task and deleted_at is null;
  if v_project is not null then perform private.sync_enqueue(v_project, 'task', v_task, 'task.updated'); end if;
  return null;
end $$;
create trigger task_assignees_sync_outbox after insert or delete on public.task_assignees
  for each row execute function private.sync_assignee_changed();

create or replace function private.sync_section_renamed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.name is distinct from old.name and new.deleted_at is null then
    perform private.sync_enqueue(new.project_id, 'task', t.id, 'task.updated')
       from public.tasks t where t.section_id = new.id and t.deleted_at is null;
  end if;
  return null;
end $$;
create trigger project_sections_sync_outbox after update on public.project_sections
  for each row execute function private.sync_section_renamed();

-- ============ outgoing payload ============
create or replace function private.sync_payload(_conn uuid, _entity_type text, _entity_id uuid, _event text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p record; t record; v_pid uuid; v_task jsonb := null;
begin
  if _entity_type = 'task' then
    select * into t from public.tasks where id = _entity_id;
    if not found then return null; end if;
    v_pid := t.project_id;
    v_task := jsonb_build_object(
      'flowtracker_id', t.id,
      'external_id', (select m.external_id from public.external_entity_mappings m
                       where m.integration_connection_id = _conn and m.entity_type = 'task' and m.internal_entity_id = t.id),
      'title', t.title,
      'description', t.description,
      'status', (select s.name from public.project_sections s where s.id = t.section_id),
      'state', t.status,
      'is_completed', t.status = 'completed',
      'completed_at', t.completed_at,
      'priority', t.priority,
      'start_date', t.start_date,
      'due_date', t.due_date,
      'estimated_minutes', t.estimated_minutes,
      'assignee_emails', coalesce((
        select jsonb_agg(pr.email order by a.assigned_at)
          from public.task_assignees a
          join public.organization_memberships om on om.id = a.organization_membership_id
          join public.profiles pr on pr.id = om.user_id
         where a.task_id = t.id and pr.email is not null), '[]'::jsonb),
      'parent', case when t.parent_task_id is null then null else jsonb_build_object(
        'flowtracker_id', t.parent_task_id,
        'external_id', (select m.external_id from public.external_entity_mappings m
                         where m.integration_connection_id = _conn and m.entity_type = 'task' and m.internal_entity_id = t.parent_task_id)) end,
      'updated_at', t.updated_at);
    v_task := v_task || jsonb_build_object('assignee_email', v_task->'assignee_emails'->0);
  else
    v_pid := _entity_id;
  end if;
  select * into p from public.projects where id = v_pid;
  if not found then return null; end if;
  return jsonb_build_object(
    'event', _event,
    'source', 'flowtracker',
    'timestamp', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'project', jsonb_build_object(
      'flowtracker_id', p.id,
      'external_id', (select m.external_id from public.external_entity_mappings m
                       where m.integration_connection_id = _conn and m.entity_type = 'project' and m.internal_entity_id = p.id),
      'name', p.name, 'description', p.description, 'status', p.status,
      'start_date', p.start_date, 'due_date', p.due_date),
    'task', v_task);
end $$;

-- ============ delivery queue (server only) ============
create or replace function public.service_claim_sync_outbox(p_limit integer default 10, p_organization_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  -- Recover deliveries abandoned mid-send.
  update public.sync_outbox o set status = 'superseded', updated_at = now()
   where o.status = 'sending' and o.claimed_at < now() - interval '5 minutes'
     and exists (select 1 from public.sync_outbox x where x.connection_id = o.connection_id
                  and x.entity_type = o.entity_type and x.entity_id = o.entity_id and x.status = 'pending');
  update public.sync_outbox set status = 'pending', updated_at = now()
   where status = 'sending' and claimed_at < now() - interval '5 minutes';

  with c as (
    select id from public.sync_outbox
     where status = 'pending' and next_attempt_at <= now()
       and (p_organization_id is null or organization_id = p_organization_id)
     order by seq limit least(greatest(coalesce(p_limit, 10), 1), 25)
     for update skip locked
  ), u as (
    update public.sync_outbox o set status = 'sending', attempts = o.attempts + 1, claimed_at = now(), updated_at = now()
      from c where o.id = c.id returning o.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', u.id, 'connection_id', u.connection_id, 'attempts', u.attempts, 'event', u.event,
      'webhook_url', ic.config->>'webhook_url',
      'connected', (ic.status = 'connected' and ic.deleted_at is null),
      'payload', private.sync_payload(u.connection_id, u.entity_type, u.entity_id, u.event)) order by u.seq), '[]'::jsonb)
    into v
    from u join public.integration_connections ic on ic.id = u.connection_id;
  return v;
end $$;

create or replace function public.service_finish_sync_outbox(
  p_id uuid, p_ok boolean, p_status integer default null, p_error text default null,
  p_external_id text default null, p_retry_seconds integer default null)
returns void language plpgsql security definer set search_path = '' as $$
declare o record;
begin
  select * into o from public.sync_outbox where id = p_id for update;
  if not found then return; end if;
  if p_ok then
    update public.sync_outbox set status = 'delivered', delivered_at = now(), response_status = p_status,
           last_error = null, updated_at = now() where id = p_id;
    if nullif(btrim(coalesce(p_external_id, '')), '') is not null and o.event not like '%.deleted' then
      perform private.sync_set_mapping(o.connection_id, o.organization_id, o.entity_type, o.entity_id, left(btrim(p_external_id), 200), null);
    end if;
    update public.integration_connections set last_synced_at = now() where id = o.connection_id;
  elsif p_retry_seconds is null then
    update public.sync_outbox set status = 'failed', response_status = p_status, last_error = left(p_error, 500), updated_at = now() where id = p_id;
  elsif exists (select 1 from public.sync_outbox x where x.connection_id = o.connection_id
                 and x.entity_type = o.entity_type and x.entity_id = o.entity_id and x.status = 'pending') then
    update public.sync_outbox set status = 'superseded', response_status = p_status, last_error = left(p_error, 500), updated_at = now() where id = p_id;
  else
    update public.sync_outbox set status = 'pending', response_status = p_status, last_error = left(p_error, 500),
           next_attempt_at = now() + make_interval(secs => greatest(p_retry_seconds, 1)), updated_at = now() where id = p_id;
  end if;
end $$;

-- ============ incoming events (server only) ============
create or replace function private.apply_inhouse_event(_org uuid, _ws uuid, _p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_conn public.integration_connections; v_event text; v_ts timestamptz; v_remote timestamptz;
  pj jsonb; tk jsonb; v_pid uuid; v_tid uuid; v_ext text; v_enabled boolean; v_owner uuid;
  v_section uuid; v_status public.task_status; v_priority public.task_priority; v_parent uuid; v_pos numeric;
  v_emails text[]; v_has_assignees boolean := false; v_mids uuid[]; v_matched text[]; v_unmatched text[] := '{}';
  t public.tasks%rowtype;
begin
  select * into v_conn from public.integration_connections where id = private.inhouse_connection(_ws);
  if v_conn.id is null then return jsonb_build_object('code', 409, 'status', 'not_connected'); end if;

  perform set_config('flowtracker.sync_origin', 'inhouse', true);
  v_event := _p->>'event';
  v_ts := coalesce((_p->>'timestamp')::timestamptz, now());
  pj := coalesce(_p->'project', '{}'::jsonb);
  tk := _p->'task';

  -- ---- project ----
  v_ext := nullif(btrim(coalesce(pj->>'external_id', '')), '');
  if nullif(pj->>'flowtracker_id', '') is not null then
    select id into v_pid from public.projects
     where id = (pj->>'flowtracker_id')::uuid and workspace_id = _ws and deleted_at is null;
    if v_pid is null then return jsonb_build_object('code', 404, 'status', 'project_not_found'); end if;
  elsif v_ext is not null then
    select pr.id into v_pid from public.external_entity_mappings m
      join public.projects pr on pr.id = m.internal_entity_id
     where m.integration_connection_id = v_conn.id and m.entity_type = 'project' and m.external_id = v_ext
       and pr.workspace_id = _ws and pr.deleted_at is null;
  else
    return jsonb_build_object('code', 400, 'status', 'project_reference_required');
  end if;

  if v_pid is not null then
    select enabled into v_enabled from public.project_sync_settings where project_id = v_pid;
    if not coalesce(v_enabled, false) then
      return jsonb_build_object('code', 409, 'status', 'project_not_synced', 'flowtracker_id', v_pid);
    end if;
  end if;

  if v_event like 'project.%' then
    if v_event = 'project.deleted' then
      if v_pid is null then return jsonb_build_object('code', 200, 'status', 'ignored'); end if;
      -- Tracked time lives here, so a remote delete only stops the sync.
      update public.project_sync_settings set enabled = false where project_id = v_pid;
      delete from public.sync_outbox where project_id = v_pid and status = 'pending';
      insert into public.audit_logs (organization_id, workspace_id, entity_type, entity_id, action, metadata)
      values (_org, _ws, 'project', v_pid, 'sync_unlinked', jsonb_build_object('source', 'inhouse_sync'));
      return jsonb_build_object('code', 200, 'status', 'unlinked', 'flowtracker_id', v_pid);
    end if;

    if v_pid is null then
      if nullif(btrim(coalesce(pj->>'name', '')), '') is null then
        return jsonb_build_object('code', 422, 'status', 'project_name_required');
      end if;
      select id into v_owner from public.organization_memberships
       where id = v_conn.connected_by_membership_id and status = 'active';
      if v_owner is null then
        select id into v_owner from public.organization_memberships
         where organization_id = _org and role = 'owner' and status = 'active' order by created_at limit 1;
      end if;
      if v_owner is null then return jsonb_build_object('code', 409, 'status', 'no_project_owner'); end if;

      insert into public.projects (organization_id, workspace_id, name, description, status, visibility,
        start_date, due_date, project_owner_membership_id, source_type, project_type)
      values (_org, _ws, left(btrim(pj->>'name'), 200), nullif(btrim(coalesce(pj->>'description', '')), ''),
        coalesce(nullif(pj->>'status', '')::public.project_status, 'active'), 'workspace',
        (pj->>'start_date')::date, (pj->>'due_date')::date, v_owner, 'internal', 'internal')
      returning id into v_pid;
      insert into public.project_members (project_id, organization_membership_id, project_role) values (v_pid, v_owner, 'owner');
      insert into public.project_sections (organization_id, workspace_id, project_id, name, position)
      values (_org, _ws, v_pid, 'To Do', 0), (_org, _ws, v_pid, 'In Progress', 1), (_org, _ws, v_pid, 'Completed', 2);
      insert into public.project_sync_settings (project_id, organization_id, workspace_id, enabled, enabled_by_membership_id)
      values (v_pid, _org, _ws, true, v_owner);
      if v_ext is not null then perform private.sync_set_mapping(v_conn.id, _org, 'project', v_pid, v_ext, v_ts); end if;
      insert into public.audit_logs (organization_id, workspace_id, entity_type, entity_id, action, new_values, metadata)
      values (_org, _ws, 'project', v_pid, 'project_created', jsonb_build_object('name', pj->>'name'), jsonb_build_object('source', 'inhouse_sync'));
      return jsonb_build_object('code', 201, 'status', 'created', 'flowtracker_id', v_pid);
    end if;

    update public.projects set
      name = case when nullif(btrim(coalesce(pj->>'name', '')), '') is not null then left(btrim(pj->>'name'), 200) else name end,
      description = case when pj ? 'description' then nullif(btrim(coalesce(pj->>'description', '')), '') else description end,
      status = case when nullif(pj->>'status', '') is not null then (pj->>'status')::public.project_status else status end,
      start_date = case when pj ? 'start_date' then (pj->>'start_date')::date else start_date end,
      due_date = case when pj ? 'due_date' then (pj->>'due_date')::date else due_date end,
      updated_at = now()
    where id = v_pid;
    if v_ext is not null then perform private.sync_set_mapping(v_conn.id, _org, 'project', v_pid, v_ext, v_ts); end if;
    return jsonb_build_object('code', 200, 'status', 'updated', 'flowtracker_id', v_pid);
  end if;

  -- ---- task ----
  if v_event not like 'task.%' then return jsonb_build_object('code', 400, 'status', 'unknown_event'); end if;
  if tk is null or jsonb_typeof(tk) <> 'object' then return jsonb_build_object('code', 400, 'status', 'task_required'); end if;
  if v_pid is null then return jsonb_build_object('code', 404, 'status', 'project_not_found'); end if;

  v_ext := nullif(btrim(coalesce(tk->>'external_id', '')), '');
  if nullif(tk->>'flowtracker_id', '') is not null then
    select * into t from public.tasks where id = (tk->>'flowtracker_id')::uuid and project_id = v_pid;
    if not found then return jsonb_build_object('code', 404, 'status', 'task_not_found'); end if;
  elsif v_ext is not null then
    select tt.* into t from public.external_entity_mappings m
      join public.tasks tt on tt.id = m.internal_entity_id
     where m.integration_connection_id = v_conn.id and m.entity_type = 'task' and m.external_id = v_ext
       and tt.project_id = v_pid;
  else
    return jsonb_build_object('code', 400, 'status', 'task_reference_required');
  end if;
  v_tid := t.id;

  if v_tid is not null and _p ? 'timestamp' then
    select (m.sync_metadata->>'remote_ts')::timestamptz into v_remote from public.external_entity_mappings m
     where m.integration_connection_id = v_conn.id and m.entity_type = 'task' and m.internal_entity_id = v_tid;
    if v_remote is not null and v_ts < v_remote then
      return jsonb_build_object('code', 200, 'status', 'stale_ignored', 'flowtracker_id', v_tid);
    end if;
  end if;

  if v_event = 'task.deleted' then
    if v_tid is null or t.deleted_at is not null then return jsonb_build_object('code', 200, 'status', 'ignored'); end if;
    if private.task_has_running_timer(v_tid) then
      return jsonb_build_object('code', 409, 'status', 'task_has_running_timer', 'flowtracker_id', v_tid);
    end if;
    update public.tasks set deleted_at = now(), updated_at = now()
     where deleted_at is null and (id = v_tid or parent_task_id = v_tid);
    return jsonb_build_object('code', 200, 'status', 'deleted', 'flowtracker_id', v_tid);
  end if;

  if v_tid is not null and t.deleted_at is not null then
    return jsonb_build_object('code', 200, 'status', 'ignored_deleted', 'flowtracker_id', v_tid);
  end if;

  -- column (section): matched by name, created when new
  if nullif(btrim(coalesce(tk->>'status', '')), '') is not null then
    select id into v_section from public.project_sections
     where project_id = v_pid and deleted_at is null and lower(name) = lower(btrim(tk->>'status'))
     order by position limit 1;
    if v_section is null then
      insert into public.project_sections (organization_id, workspace_id, project_id, name, position)
      select _org, _ws, v_pid, left(btrim(tk->>'status'), 80), coalesce(max(position), -1) + 1
        from public.project_sections where project_id = v_pid
      returning id into v_section;
    end if;
  end if;

  if tk->>'state' in ('todo','in_progress','blocked','completed','cancelled') then
    v_status := (tk->>'state')::public.task_status;
  end if;
  if tk ? 'is_completed' and jsonb_typeof(tk->'is_completed') = 'boolean' then
    if (tk->>'is_completed')::boolean then
      v_status := 'completed';
    elsif coalesce(v_status, t.status, 'todo'::public.task_status) = 'completed' then
      v_status := 'todo';
    end if;
  end if;

  v_priority := case lower(coalesce(tk->>'priority', ''))
    when 'low' then 'low' when 'medium' then 'normal' when 'normal' then 'normal'
    when 'high' then 'high' when 'urgent' then 'urgent' else null end::public.task_priority;

  if tk ? 'parent' and jsonb_typeof(tk->'parent') = 'object' then
    if nullif(tk->'parent'->>'flowtracker_id', '') is not null then
      select id into v_parent from public.tasks
       where id = (tk->'parent'->>'flowtracker_id')::uuid and project_id = v_pid and deleted_at is null;
    elsif nullif(tk->'parent'->>'external_id', '') is not null then
      select tt.id into v_parent from public.external_entity_mappings m
        join public.tasks tt on tt.id = m.internal_entity_id
       where m.integration_connection_id = v_conn.id and m.entity_type = 'task'
         and m.external_id = tk->'parent'->>'external_id' and tt.project_id = v_pid and tt.deleted_at is null;
    end if;
  end if;

  if v_tid is null then
    if nullif(btrim(coalesce(tk->>'title', '')), '') is null then
      return jsonb_build_object('code', 422, 'status', 'task_title_required');
    end if;
    if v_section is null and v_parent is null then
      select id into v_section from public.project_sections
       where project_id = v_pid and deleted_at is null order by position, created_at limit 1;
    end if;
    select coalesce(max(position), 0) + 1000 into v_pos from public.tasks
     where project_id = v_pid and section_id is not distinct from v_section and deleted_at is null;
    insert into public.tasks (organization_id, workspace_id, project_id, section_id, parent_task_id, title, description,
      status, priority, start_date, due_date, estimated_minutes, source_type, position)
    values (_org, _ws, v_pid, v_section, v_parent, left(btrim(tk->>'title'), 500),
      nullif(btrim(coalesce(tk->>'description', '')), ''), coalesce(v_status, 'todo'), coalesce(v_priority, 'normal'),
      (tk->>'start_date')::date, (tk->>'due_date')::date, (tk->>'estimated_minutes')::bigint, 'internal', v_pos)
    returning id into v_tid;
  else
    update public.tasks set
      title = case when nullif(btrim(coalesce(tk->>'title', '')), '') is not null then left(btrim(tk->>'title'), 500) else title end,
      description = case when tk ? 'description' then nullif(btrim(coalesce(tk->>'description', '')), '') else description end,
      section_id = coalesce(v_section, section_id),
      status = coalesce(v_status, status),
      priority = coalesce(v_priority, priority),
      start_date = case when tk ? 'start_date' then (tk->>'start_date')::date else start_date end,
      due_date = case when tk ? 'due_date' then (tk->>'due_date')::date else due_date end,
      estimated_minutes = case when tk ? 'estimated_minutes' then (tk->>'estimated_minutes')::bigint else estimated_minutes end,
      parent_task_id = case when tk ? 'parent' then v_parent else parent_task_id end,
      updated_at = now()
    where id = v_tid;
  end if;

  -- assignees, matched by email
  if tk ? 'assignee_emails' and jsonb_typeof(tk->'assignee_emails') = 'array' then
    select array_agg(lower(btrim(x))) into v_emails from jsonb_array_elements_text(tk->'assignee_emails') x where btrim(x) <> '';
    v_has_assignees := true;
  elsif tk ? 'assignee_email' then
    if nullif(btrim(coalesce(tk->>'assignee_email', '')), '') is not null then
      v_emails := array[lower(btrim(tk->>'assignee_email'))];
    end if;
    v_has_assignees := true;
  end if;
  if v_has_assignees then
    v_emails := coalesce(v_emails, '{}');
    select coalesce(array_agg(q.mid), '{}'), coalesce(array_agg(q.email), '{}') into v_mids, v_matched
      from (select distinct on (lower(pr.email)) lower(pr.email) as email, om.id as mid
              from public.organization_memberships om
              join public.profiles pr on pr.id = om.user_id
             where om.organization_id = _org and om.status = 'active' and lower(pr.email) = any (v_emails)
               and private.project_member_eligible(v_pid, om.id)
             order by lower(pr.email), om.created_at) q;
    select coalesce(array_agg(e), '{}') into v_unmatched from unnest(v_emails) e where e <> all (v_matched);
    delete from public.task_assignees where task_id = v_tid and organization_membership_id <> all (v_mids);
    insert into public.task_assignees (task_id, organization_membership_id)
    select v_tid, m from unnest(v_mids) m on conflict do nothing;
  end if;

  if v_ext is not null then perform private.sync_set_mapping(v_conn.id, _org, 'task', v_tid, v_ext, v_ts); end if;

  return jsonb_build_object('code', case when t.id is null then 201 else 200 end,
    'status', case when t.id is null then 'created' else 'updated' end,
    'flowtracker_id', v_tid, 'project_flowtracker_id', v_pid, 'unmatched_assignees', to_jsonb(v_unmatched));
end $$;

create or replace function public.service_apply_inhouse_event(p_key_hash text, p_payload jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare k record; r jsonb; v_ref text;
begin
  v_ref := left(coalesce(p_payload->'task'->>'external_id', p_payload->'task'->>'flowtracker_id',
                         p_payload->'project'->>'external_id', p_payload->'project'->>'flowtracker_id'), 200);
  select * into k from public.workspace_api_keys where key_hash = p_key_hash and revoked_at is null;
  if k.id is null then
    insert into public.integration_inbound_log (endpoint, status_code, error_code, external_id) values ('sync', 401, 'unauthorized', v_ref);
    return jsonb_build_object('code', 401, 'status', 'unauthorized');
  end if;
  if (select count(*) from public.integration_inbound_log l where l.key_id = k.id and l.created_at > now() - interval '1 minute') >= 600 then
    return jsonb_build_object('code', 429, 'status', 'rate_limited');
  end if;
  update public.workspace_api_keys set last_used_at = now() where id = k.id;
  begin
    r := private.apply_inhouse_event(k.organization_id, k.workspace_id, p_payload);
  exception when others then
    r := jsonb_build_object('code', 422, 'status', 'rejected', 'message', left(sqlerrm, 200));
  end;
  insert into public.integration_inbound_log (organization_id, workspace_id, key_id, endpoint, status_code, error_code, external_id)
  values (k.organization_id, k.workspace_id, k.id, 'sync', (r->>'code')::int,
          case when (r->>'code')::int >= 400 then r->>'status' else null end, v_ref);
  return r;
end $$;

-- ============ actions for signed-in people ============
create or replace function public.set_project_sync(p_project_id uuid, p_enabled boolean, p_external_id text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare p record; v_conn uuid; v_was boolean; v_ext text; v_queued integer := 0; r record;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  select id, organization_id, workspace_id into p from public.projects where id = p_project_id and deleted_at is null;
  if p.id is null then raise exception 'Project not found' using errcode = '22023'; end if;
  if not private.can_manage_project(p_project_id) then
    raise exception 'You do not have permission to change sync for this project' using errcode = '42501';
  end if;
  v_conn := private.inhouse_connection(p.workspace_id);
  if p_enabled and v_conn is null then
    raise exception 'Connect your in-house platform on the Integrations page first' using errcode = '22023';
  end if;
  select enabled into v_was from public.project_sync_settings where project_id = p_project_id;
  insert into public.project_sync_settings (project_id, organization_id, workspace_id, enabled, enabled_by_membership_id)
  values (p_project_id, p.organization_id, p.workspace_id, p_enabled, private.current_membership_id(p.organization_id))
  on conflict (project_id) do update set enabled = excluded.enabled;

  v_ext := nullif(btrim(coalesce(p_external_id, '')), '');
  if p_enabled then
    if v_ext is not null then
      perform private.sync_set_mapping(v_conn, p.organization_id, 'project', p_project_id, left(v_ext, 200), null);
    end if;
    if not coalesce(v_was, false) then
      perform private.sync_enqueue(p_project_id, 'project', p_project_id,
        case when exists (select 1 from public.external_entity_mappings m where m.integration_connection_id = v_conn
                           and m.entity_type = 'project' and m.internal_entity_id = p_project_id)
             then 'project.updated' else 'project.created' end);
      v_queued := 1;
      for r in select t.id, exists (select 1 from public.external_entity_mappings m where m.integration_connection_id = v_conn
                                     and m.entity_type = 'task' and m.internal_entity_id = t.id) as mapped
                 from public.tasks t where t.project_id = p_project_id and t.deleted_at is null
                order by (t.parent_task_id is not null), t.created_at, t.id loop
        perform private.sync_enqueue(p_project_id, 'task', r.id, case when r.mapped then 'task.updated' else 'task.created' end);
        v_queued := v_queued + 1;
      end loop;
    end if;
  else
    delete from public.sync_outbox where project_id = p_project_id and status = 'pending';
  end if;
  perform private.project_audit(p_project_id, case when p_enabled then 'sync_enabled' else 'sync_disabled' end, null, null);
  return jsonb_build_object('enabled', p_enabled, 'queued', v_queued);
end $$;

create or replace function public.project_sync_state(p_project_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p record; v_conn uuid;
begin
  if not private.can_view_project(p_project_id) then raise exception 'Project not found' using errcode = '42501'; end if;
  select id, workspace_id into p from public.projects where id = p_project_id;
  v_conn := private.inhouse_connection(p.workspace_id);
  return jsonb_build_object(
    'connected', v_conn is not null,
    'enabled', coalesce((select enabled from public.project_sync_settings where project_id = p_project_id), false),
    'external_id', (select m.external_id from public.external_entity_mappings m
                     where m.integration_connection_id = v_conn and m.entity_type = 'project' and m.internal_entity_id = p_project_id),
    'pending', (select count(*) from public.sync_outbox where project_id = p_project_id and status in ('pending','sending')),
    'failed', (select count(*) from public.sync_outbox where project_id = p_project_id and status = 'failed'),
    'last_delivered_at', (select max(delivered_at) from public.sync_outbox where project_id = p_project_id));
end $$;

create or replace function public.inhouse_sync_active(p_workspace_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_access_workspace(p_workspace_id) and private.inhouse_connection(p_workspace_id) is not null
$$;

create or replace function public.retry_failed_sync_deliveries(p_connection_id uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare r record; v_count integer := 0;
begin
  perform private.require_integration_admin(p_connection_id);
  for r in select id, entity_type, entity_id from public.sync_outbox
            where connection_id = p_connection_id and status = 'failed' order by seq desc loop
    if exists (select 1 from public.sync_outbox x where x.connection_id = p_connection_id
                and x.entity_type = r.entity_type and x.entity_id = r.entity_id and x.status = 'pending') then
      update public.sync_outbox set status = 'superseded', updated_at = now() where id = r.id;
    else
      update public.sync_outbox set status = 'pending', attempts = 0, next_attempt_at = now(), updated_at = now() where id = r.id;
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end $$;

revoke all on function public.service_claim_sync_outbox(integer, uuid) from public, anon, authenticated;
revoke all on function public.service_finish_sync_outbox(uuid, boolean, integer, text, text, integer) from public, anon, authenticated;
revoke all on function public.service_apply_inhouse_event(text, jsonb) from public, anon, authenticated;
grant execute on function public.service_claim_sync_outbox(integer, uuid) to service_role;
grant execute on function public.service_finish_sync_outbox(uuid, boolean, integer, text, text, integer) to service_role;
grant execute on function public.service_apply_inhouse_event(text, jsonb) to service_role;

revoke all on function public.set_project_sync(uuid, boolean, text) from public, anon;
revoke all on function public.project_sync_state(uuid) from public, anon;
revoke all on function public.inhouse_sync_active(uuid) from public, anon;
revoke all on function public.retry_failed_sync_deliveries(uuid) from public, anon;
grant execute on function public.set_project_sync(uuid, boolean, text) to authenticated, service_role;
grant execute on function public.project_sync_state(uuid) to authenticated, service_role;
grant execute on function public.inhouse_sync_active(uuid) to authenticated, service_role;
grant execute on function public.retry_failed_sync_deliveries(uuid) to authenticated, service_role;

revoke all on function private.apply_inhouse_event(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function private.sync_set_mapping(uuid, uuid, text, uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function private.sync_payload(uuid, text, uuid, text) from public, anon, authenticated;
revoke all on function private.sync_enqueue(uuid, text, uuid, text) from public, anon, authenticated;