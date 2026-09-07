
-- ============ helpers ============
create or replace function private.manual_time_allowed(_org uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce((select s.allow_manual_time from public.organization_settings s where s.organization_id = _org), true)
$$;

create or replace function private.tracking_without_task_allowed(_org uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce((select s.allow_tracking_without_task from public.organization_settings s where s.organization_id = _org), true)
$$;

create or replace function private.time_audit(_org uuid, _workspace uuid, _membership uuid, _entity text, _entity_id uuid, _action text, _old jsonb, _new jsonb)
returns void language sql security definer set search_path to '' as $$
  insert into public.audit_logs (organization_id, workspace_id, actor_membership_id, entity_type, entity_id, action, old_values, new_values)
  values (_org, _workspace, _membership, _entity, _entity_id, _action, _old, _new)
$$;

-- Resolves the caller's active membership for a workspace, validating access.
create or replace function private.require_time_context(_workspace uuid)
returns record language plpgsql stable security definer set search_path to '' as $$
declare w record; m record; res record;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode='42501'; end if;
  select id, organization_id into w from public.workspaces where id = _workspace and deleted_at is null;
  if w.id is null then raise exception 'Workspace not found' using errcode='42501'; end if;
  if not private.can_access_workspace(w.id) then
    raise exception 'You do not have access to this workspace' using errcode='42501';
  end if;
  select id into m from public.organization_memberships
   where organization_id = w.organization_id and user_id = auth.uid() and status = 'active';
  if m.id is null then raise exception 'You are not an active member of this organization' using errcode='42501'; end if;
  select w.organization_id as organization_id, w.id as workspace_id, m.id as membership_id into res;
  return res;
end; $$;

-- Validates project/task pairing and returns the effective project id.
create or replace function private.validate_time_target(_org uuid, _workspace uuid, _project uuid, _task uuid)
returns uuid language plpgsql stable security definer set search_path to '' as $$
declare t record; p record; v_project uuid := _project;
begin
  if _task is not null then
    select id, project_id, workspace_id, organization_id into t from public.tasks where id = _task and deleted_at is null;
    if t.id is null then raise exception 'Task not found' using errcode='42501'; end if;
    if t.workspace_id <> _workspace or t.organization_id <> _org then
      raise exception 'Task belongs to a different workspace' using errcode='42501';
    end if;
    if v_project is null then v_project := t.project_id; end if;
    if v_project <> t.project_id then raise exception 'Task does not belong to that project' using errcode='42501'; end if;
  end if;
  if v_project is not null then
    select id, workspace_id, organization_id into p from public.projects where id = v_project and deleted_at is null;
    if p.id is null then raise exception 'Project not found' using errcode='42501'; end if;
    if p.workspace_id <> _workspace or p.organization_id <> _org then
      raise exception 'Project belongs to a different workspace' using errcode='42501';
    end if;
    if not private.can_view_project(v_project) then
      raise exception 'You do not have access to this project' using errcode='42501';
    end if;
  else
    if not private.tracking_without_task_allowed(_org) then
      raise exception 'This organization requires time to be tracked against a project or task' using errcode='42501';
    end if;
  end if;
  return v_project;
end; $$;

-- ============ timer ============
create or replace function public.start_timer(
  p_workspace_id uuid,
  p_project_id uuid default null,
  p_task_id uuid default null,
  p_description text default null
) returns jsonb language plpgsql security definer set search_path to '' as $$
declare ctx record; v_project uuid; v_id uuid;
begin
  ctx := private.require_time_context(p_workspace_id);
  v_project := private.validate_time_target(ctx.organization_id, ctx.workspace_id, p_project_id, p_task_id);

  if exists (select 1 from public.active_timers where organization_membership_id = ctx.membership_id) then
    raise exception 'You already have a running timer' using errcode='42501';
  end if;

  insert into public.active_timers (organization_id, workspace_id, organization_membership_id, project_id, task_id, description, started_at)
  values (ctx.organization_id, ctx.workspace_id, ctx.membership_id, v_project, p_task_id, nullif(btrim(coalesce(p_description,'')),''), now())
  returning id into v_id;

  perform private.time_audit(ctx.organization_id, ctx.workspace_id, ctx.membership_id, 'active_timer', v_id, 'timer.started', null,
    jsonb_build_object('project_id', v_project, 'task_id', p_task_id));
  return jsonb_build_object('id', v_id);
end; $$;

create or replace function public.update_active_timer(
  p_timer_id uuid,
  p_project_id uuid default null,
  p_task_id uuid default null,
  p_description text default null
) returns jsonb language plpgsql security definer set search_path to '' as $$
declare t record; ctx record; v_project uuid;
begin
  select * into t from public.active_timers where id = p_timer_id;
  if t.id is null then raise exception 'Timer not found' using errcode='42501'; end if;
  ctx := private.require_time_context(t.workspace_id);
  if t.organization_membership_id <> ctx.membership_id then
    raise exception 'You can only change your own timer' using errcode='42501';
  end if;
  v_project := private.validate_time_target(ctx.organization_id, ctx.workspace_id, p_project_id, p_task_id);

  update public.active_timers
     set project_id = v_project,
         task_id = p_task_id,
         description = nullif(btrim(coalesce(p_description,'')),'')
   where id = p_timer_id;
  return jsonb_build_object('id', p_timer_id);
end; $$;

create or replace function public.stop_timer(
  p_timer_id uuid,
  p_billable boolean default true
) returns jsonb language plpgsql security definer set search_path to '' as $$
declare t record; ctx record; v_seconds bigint; v_entry uuid; v_ended timestamptz := now();
begin
  select * into t from public.active_timers where id = p_timer_id;
  if t.id is null then raise exception 'Timer not found' using errcode='42501'; end if;
  ctx := private.require_time_context(t.workspace_id);
  if t.organization_membership_id <> ctx.membership_id then
    raise exception 'You can only stop your own timer' using errcode='42501';
  end if;

  v_seconds := greatest(1, floor(extract(epoch from (v_ended - t.started_at)))::bigint);
  if v_seconds > 86400 then v_seconds := 86400; end if;

  insert into public.time_entries (
    organization_id, workspace_id, organization_membership_id, project_id, task_id,
    entry_date, started_at, ended_at, duration_seconds, description, note, source, billable, approval_status, created_by
  ) values (
    t.organization_id, t.workspace_id, t.organization_membership_id, t.project_id, t.task_id,
    (t.started_at at time zone coalesce((select w.timezone from public.workspaces w where w.id = t.workspace_id), 'UTC'))::date,
    t.started_at, v_ended, v_seconds, t.description, t.note, 'timer', coalesce(p_billable, true), 'draft', auth.uid()
  ) returning id into v_entry;

  delete from public.active_timers where id = p_timer_id;

  perform private.time_audit(t.organization_id, t.workspace_id, ctx.membership_id, 'time_entry', v_entry, 'timer.stopped', null,
    jsonb_build_object('duration_seconds', v_seconds));
  return jsonb_build_object('id', v_entry, 'duration_seconds', v_seconds);
end; $$;

create or replace function public.discard_timer(p_timer_id uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare t record; ctx record;
begin
  select * into t from public.active_timers where id = p_timer_id;
  if t.id is null then return jsonb_build_object('ok', true); end if;
  ctx := private.require_time_context(t.workspace_id);
  if t.organization_membership_id <> ctx.membership_id then
    raise exception 'You can only discard your own timer' using errcode='42501';
  end if;
  delete from public.active_timers where id = p_timer_id;
  perform private.time_audit(t.organization_id, t.workspace_id, ctx.membership_id, 'active_timer', p_timer_id, 'timer.discarded', null, null);
  return jsonb_build_object('ok', true);
end; $$;

-- ============ manual time entries ============
create or replace function public.create_time_entry(
  p_workspace_id uuid,
  p_entry_date date,
  p_duration_seconds bigint,
  p_project_id uuid default null,
  p_task_id uuid default null,
  p_started_at timestamptz default null,
  p_ended_at timestamptz default null,
  p_description text default null,
  p_note text default null,
  p_billable boolean default true
) returns jsonb language plpgsql security definer set search_path to '' as $$
declare ctx record; v_project uuid; v_id uuid; v_seconds bigint := p_duration_seconds;
begin
  ctx := private.require_time_context(p_workspace_id);
  if not private.manual_time_allowed(ctx.organization_id) then
    raise exception 'Manual time entry is turned off for this organization' using errcode='42501';
  end if;
  v_project := private.validate_time_target(ctx.organization_id, ctx.workspace_id, p_project_id, p_task_id);

  if p_started_at is not null and p_ended_at is not null then
    v_seconds := floor(extract(epoch from (p_ended_at - p_started_at)))::bigint;
  end if;
  if v_seconds is null or v_seconds <= 0 then raise exception 'Duration must be greater than zero' using errcode='22023'; end if;
  if v_seconds > 86400 then raise exception 'A single entry cannot exceed 24 hours' using errcode='22023'; end if;
  if p_entry_date is null then raise exception 'A date is required' using errcode='22023'; end if;
  if p_entry_date > (now() at time zone 'UTC')::date + 1 then
    raise exception 'Time cannot be logged that far in the future' using errcode='22023';
  end if;

  insert into public.time_entries (
    organization_id, workspace_id, organization_membership_id, project_id, task_id,
    entry_date, started_at, ended_at, duration_seconds, description, note, source, billable, approval_status, created_by
  ) values (
    ctx.organization_id, ctx.workspace_id, ctx.membership_id, v_project, p_task_id,
    p_entry_date, p_started_at, p_ended_at, v_seconds,
    nullif(btrim(coalesce(p_description,'')),''), nullif(btrim(coalesce(p_note,'')),''),
    'manual', coalesce(p_billable, true), 'draft', auth.uid()
  ) returning id into v_id;

  perform private.time_audit(ctx.organization_id, ctx.workspace_id, ctx.membership_id, 'time_entry', v_id, 'time_entry.created', null,
    jsonb_build_object('duration_seconds', v_seconds, 'entry_date', p_entry_date));
  return jsonb_build_object('id', v_id);
end; $$;

create or replace function public.update_time_entry(
  p_entry_id uuid,
  p_entry_date date default null,
  p_duration_seconds bigint default null,
  p_project_id uuid default null,
  p_task_id uuid default null,
  p_started_at timestamptz default null,
  p_ended_at timestamptz default null,
  p_description text default null,
  p_note text default null,
  p_billable boolean default null
) returns jsonb language plpgsql security definer set search_path to '' as $$
declare e record; ctx record; v_project uuid; v_seconds bigint;
begin
  select * into e from public.time_entries where id = p_entry_id and deleted_at is null;
  if e.id is null then raise exception 'Time entry not found' using errcode='42501'; end if;
  ctx := private.require_time_context(e.workspace_id);
  if e.organization_membership_id <> ctx.membership_id then
    raise exception 'You can only edit your own time' using errcode='42501';
  end if;
  if e.locked_at is not null then raise exception 'This entry is locked' using errcode='42501'; end if;
  if e.approval_status not in ('draft','rejected') then
    raise exception 'This entry has been submitted and can no longer be edited' using errcode='42501';
  end if;
  if not private.member_time_editing_allowed(ctx.organization_id)
     and private.current_org_role(ctx.organization_id) in ('member','guest') then
    raise exception 'Editing time is turned off for members in this organization' using errcode='42501';
  end if;

  v_project := private.validate_time_target(ctx.organization_id, ctx.workspace_id,
                 coalesce(p_project_id, case when p_task_id is null then e.project_id else null end),
                 coalesce(p_task_id, e.task_id));

  v_seconds := coalesce(p_duration_seconds, e.duration_seconds);
  if p_started_at is not null and p_ended_at is not null then
    v_seconds := floor(extract(epoch from (p_ended_at - p_started_at)))::bigint;
  end if;
  if v_seconds <= 0 then raise exception 'Duration must be greater than zero' using errcode='22023'; end if;
  if v_seconds > 86400 then raise exception 'A single entry cannot exceed 24 hours' using errcode='22023'; end if;

  update public.time_entries set
    entry_date = coalesce(p_entry_date, e.entry_date),
    duration_seconds = v_seconds,
    project_id = v_project,
    task_id = coalesce(p_task_id, e.task_id),
    started_at = coalesce(p_started_at, e.started_at),
    ended_at = coalesce(p_ended_at, e.ended_at),
    description = coalesce(nullif(btrim(coalesce(p_description,'')),''), case when p_description is null then e.description else null end),
    note = coalesce(nullif(btrim(coalesce(p_note,'')),''), case when p_note is null then e.note else null end),
    billable = coalesce(p_billable, e.billable),
    approval_status = case when e.approval_status = 'rejected' then 'draft'::public.approval_status else e.approval_status end
  where id = p_entry_id;

  perform private.time_audit(e.organization_id, e.workspace_id, ctx.membership_id, 'time_entry', p_entry_id, 'time_entry.updated',
    jsonb_build_object('duration_seconds', e.duration_seconds, 'entry_date', e.entry_date),
    jsonb_build_object('duration_seconds', v_seconds, 'entry_date', coalesce(p_entry_date, e.entry_date)));
  return jsonb_build_object('id', p_entry_id);
end; $$;

create or replace function public.delete_time_entry(p_entry_id uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare e record; ctx record;
begin
  select * into e from public.time_entries where id = p_entry_id and deleted_at is null;
  if e.id is null then raise exception 'Time entry not found' using errcode='42501'; end if;
  ctx := private.require_time_context(e.workspace_id);
  if e.organization_membership_id <> ctx.membership_id then
    raise exception 'You can only remove your own time' using errcode='42501';
  end if;
  if e.locked_at is not null then raise exception 'This entry is locked' using errcode='42501'; end if;
  if e.approval_status not in ('draft','rejected') then
    raise exception 'This entry has been submitted and can no longer be removed' using errcode='42501';
  end if;
  if not private.member_time_editing_allowed(ctx.organization_id)
     and private.current_org_role(ctx.organization_id) in ('member','guest') then
    raise exception 'Editing time is turned off for members in this organization' using errcode='42501';
  end if;

  update public.time_entries set deleted_at = now() where id = p_entry_id;
  perform private.time_audit(e.organization_id, e.workspace_id, ctx.membership_id, 'time_entry', p_entry_id, 'time_entry.deleted',
    jsonb_build_object('duration_seconds', e.duration_seconds, 'entry_date', e.entry_date), null);
  return jsonb_build_object('ok', true);
end; $$;

-- ============ grants ============
revoke all on function public.start_timer(uuid, uuid, uuid, text) from public, anon;
revoke all on function public.update_active_timer(uuid, uuid, uuid, text) from public, anon;
revoke all on function public.stop_timer(uuid, boolean) from public, anon;
revoke all on function public.discard_timer(uuid) from public, anon;
revoke all on function public.create_time_entry(uuid, date, bigint, uuid, uuid, timestamptz, timestamptz, text, text, boolean) from public, anon;
revoke all on function public.update_time_entry(uuid, date, bigint, uuid, uuid, timestamptz, timestamptz, text, text, boolean) from public, anon;
revoke all on function public.delete_time_entry(uuid) from public, anon;

grant execute on function public.start_timer(uuid, uuid, uuid, text) to authenticated;
grant execute on function public.update_active_timer(uuid, uuid, uuid, text) to authenticated;
grant execute on function public.stop_timer(uuid, boolean) to authenticated;
grant execute on function public.discard_timer(uuid) to authenticated;
grant execute on function public.create_time_entry(uuid, date, bigint, uuid, uuid, timestamptz, timestamptz, text, text, boolean) to authenticated;
grant execute on function public.update_time_entry(uuid, date, bigint, uuid, uuid, timestamptz, timestamptz, text, text, boolean) to authenticated;
grant execute on function public.delete_time_entry(uuid) to authenticated;

create index if not exists time_entries_member_date_idx
  on public.time_entries (organization_membership_id, entry_date)
  where deleted_at is null;
