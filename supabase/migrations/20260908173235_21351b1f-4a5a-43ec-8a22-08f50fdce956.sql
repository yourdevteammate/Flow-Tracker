
-- ============ timesheets table ============
create table if not exists public.timesheets (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id),
  workspace_id uuid not null references public.workspaces(id),
  organization_membership_id uuid not null references public.organization_memberships(id),
  period_start date not null,
  period_end date not null,
  status text not null default 'draft' check (status in ('draft','submitted','approved','rejected')),
  submitted_at timestamptz,
  submitted_by_membership_id uuid references public.organization_memberships(id),
  approved_at timestamptz,
  approved_by_membership_id uuid references public.organization_memberships(id),
  rejected_at timestamptz,
  rejected_by_membership_id uuid references public.organization_memberships(id),
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, organization_membership_id, period_start, period_end)
);

create index if not exists timesheets_workspace_period_idx
  on public.timesheets (workspace_id, period_start);
create index if not exists timesheets_member_idx
  on public.timesheets (organization_membership_id, period_start);

grant select on public.timesheets to authenticated;
grant all on public.timesheets to service_role;

alter table public.timesheets enable row level security;

drop trigger if exists set_timesheets_updated_at on public.timesheets;
create trigger set_timesheets_updated_at
  before update on public.timesheets
  for each row execute function public.set_updated_at();

drop policy if exists "timesheets_select_own" on public.timesheets;
create policy "timesheets_select_own" on public.timesheets
  for select to authenticated
  using (
    organization_membership_id in (
      select m.id from public.organization_memberships m
      where m.user_id = auth.uid()
    )
  );

drop policy if exists "timesheets_select_managed" on public.timesheets;
create policy "timesheets_select_managed" on public.timesheets
  for select to authenticated
  using (
    private.can_view_member_time(organization_id, workspace_id, organization_membership_id)
  );

-- ============ helpers ============
create or replace function private.workspace_week_start(_workspace uuid)
returns smallint language sql stable security definer set search_path to '' as $$
  select coalesce(w.week_start, 1) from public.workspaces w where w.id = _workspace
$$;

create or replace function private.week_period_start(_workspace uuid, _date date)
returns date language sql stable security definer set search_path to '' as $$
  select _date - (((extract(dow from _date)::int - private.workspace_week_start(_workspace)::int) + 7) % 7)
$$;

-- true when the member's timesheet covering _date is submitted or approved
create or replace function private.time_period_locked(_workspace uuid, _membership uuid, _date date)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (
    select 1 from public.timesheets t
    where t.workspace_id = _workspace
      and t.organization_membership_id = _membership
      and t.status in ('submitted','approved')
      and _date between t.period_start and t.period_end
  )
$$;

create or replace function private.assert_period_open(_workspace uuid, _membership uuid, _date date)
returns void language plpgsql stable security definer set search_path to '' as $$
begin
  if _date is not null and private.time_period_locked(_workspace, _membership, _date) then
    raise exception 'This week has been submitted for approval and can no longer be changed' using errcode='42501';
  end if;
end; $$;

-- role hierarchy check for approving a target member's timesheet
create or replace function private.can_approve_timesheet(_org uuid, _workspace uuid, _target_membership uuid)
returns boolean language plpgsql stable security definer set search_path to '' as $$
declare v_actor record; v_target_role public.org_role;
begin
  select m.id, m.role into v_actor
  from public.organization_memberships m
  where m.organization_id = _org and m.user_id = auth.uid() and m.status = 'active';
  if v_actor.id is null then return false; end if;

  select m.role into v_target_role
  from public.organization_memberships m
  where m.id = _target_membership and m.organization_id = _org;
  if v_target_role is null then return false; end if;

  if v_actor.role = 'owner' then return true; end if;

  -- admins and managers must have access to the workspace
  if not exists (
    select 1 from public.workspace_memberships wm
    where wm.organization_membership_id = v_actor.id
      and wm.workspace_id = _workspace
      and wm.status = 'active'
  ) then return false; end if;

  if v_actor.role = 'admin' then
    return v_target_role in ('manager','member','guest');
  end if;

  if v_actor.role = 'manager' then
    if v_actor.id = _target_membership then return false; end if;
    return v_target_role in ('member','guest');
  end if;

  return false;
end; $$;

create or replace function private.can_reopen_timesheet(_org uuid)
returns boolean language sql stable security definer set search_path to '' as $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = _org and m.user_id = auth.uid()
      and m.status = 'active' and m.role in ('owner','admin')
  )
$$;

-- ============ submit ============
create or replace function public.submit_timesheet(p_workspace_id uuid, p_period_start date)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare ctx record; v_start date; v_end date; v_id uuid; v_ts record; v_count int; v_total bigint;
begin
  ctx := private.require_time_context(p_workspace_id);
  if p_period_start is null then raise exception 'A week is required' using errcode='22023'; end if;
  v_start := private.week_period_start(p_workspace_id, p_period_start);
  if v_start <> p_period_start then
    raise exception 'Timesheets must start on the first day of the workspace week' using errcode='22023';
  end if;
  v_end := v_start + 6;

  if exists (
    select 1 from public.active_timers a
    where a.organization_membership_id = ctx.membership_id
      and (a.started_at at time zone coalesce((select w.timezone from public.workspaces w where w.id = p_workspace_id),'UTC'))::date
          between v_start and v_end
  ) then
    raise exception 'Stop your active timer before submitting this timesheet' using errcode='42501';
  end if;

  select count(*), coalesce(sum(duration_seconds),0) into v_count, v_total
  from public.time_entries e
  where e.workspace_id = p_workspace_id
    and e.organization_membership_id = ctx.membership_id
    and e.deleted_at is null
    and e.entry_date between v_start and v_end;

  if v_count = 0 then
    raise exception 'There is no time to submit for this week' using errcode='22023';
  end if;

  select * into v_ts from public.timesheets
  where workspace_id = p_workspace_id
    and organization_membership_id = ctx.membership_id
    and period_start = v_start and period_end = v_end;

  if v_ts.id is not null and v_ts.status in ('submitted','approved') then
    raise exception 'This week has already been submitted' using errcode='42501';
  end if;

  if v_ts.id is null then
    insert into public.timesheets (
      organization_id, workspace_id, organization_membership_id, period_start, period_end,
      status, submitted_at, submitted_by_membership_id
    ) values (
      ctx.organization_id, p_workspace_id, ctx.membership_id, v_start, v_end,
      'submitted', now(), ctx.membership_id
    ) returning id into v_id;
  else
    v_id := v_ts.id;
    update public.timesheets set
      status = 'submitted', submitted_at = now(), submitted_by_membership_id = ctx.membership_id,
      approved_at = null, approved_by_membership_id = null,
      rejected_at = null, rejected_by_membership_id = null, rejection_reason = null
    where id = v_id;
  end if;

  update public.time_entries set
    approval_status = 'submitted', locked_at = now(), lock_reason = 'timesheet_submitted'
  where workspace_id = p_workspace_id
    and organization_membership_id = ctx.membership_id
    and deleted_at is null
    and entry_date between v_start and v_end;

  perform private.time_audit(ctx.organization_id, p_workspace_id, ctx.membership_id, 'timesheet', v_id,
    case when v_ts.status = 'rejected' then 'timesheet_resubmitted' else 'timesheet_submitted' end,
    null,
    jsonb_build_object('period_start', v_start, 'period_end', v_end,
      'target_membership_id', ctx.membership_id, 'total_seconds', v_total, 'entry_count', v_count));

  return jsonb_build_object('id', v_id, 'status', 'submitted', 'period_start', v_start, 'period_end', v_end);
end; $$;

-- ============ approve ============
create or replace function public.approve_timesheet(p_timesheet_id uuid)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare t record; v_actor uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  select * into t from public.timesheets where id = p_timesheet_id;
  if t.id is null then raise exception 'Timesheet not found' using errcode='42501'; end if;
  if not private.can_approve_timesheet(t.organization_id, t.workspace_id, t.organization_membership_id) then
    raise exception 'You are not allowed to approve this timesheet' using errcode='42501';
  end if;
  if t.status <> 'submitted' then
    raise exception 'Only submitted timesheets can be approved' using errcode='42501';
  end if;

  select m.id into v_actor from public.organization_memberships m
  where m.organization_id = t.organization_id and m.user_id = auth.uid() and m.status = 'active';

  update public.timesheets set
    status = 'approved', approved_at = now(), approved_by_membership_id = v_actor,
    rejected_at = null, rejected_by_membership_id = null, rejection_reason = null
  where id = t.id;

  update public.time_entries set
    approval_status = 'approved', locked_at = coalesce(locked_at, now()), lock_reason = 'timesheet_approved'
  where workspace_id = t.workspace_id
    and organization_membership_id = t.organization_membership_id
    and deleted_at is null
    and entry_date between t.period_start and t.period_end;

  perform private.time_audit(t.organization_id, t.workspace_id, v_actor, 'timesheet', t.id, 'timesheet_approved', null,
    jsonb_build_object('period_start', t.period_start, 'period_end', t.period_end,
      'target_membership_id', t.organization_membership_id));

  return jsonb_build_object('id', t.id, 'status', 'approved');
end; $$;

-- ============ reject ============
create or replace function public.reject_timesheet(p_timesheet_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare t record; v_actor uuid; v_reason text := nullif(btrim(coalesce(p_reason,'')),'');
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if v_reason is null then raise exception 'A reason is required to reject a timesheet' using errcode='22023'; end if;
  select * into t from public.timesheets where id = p_timesheet_id;
  if t.id is null then raise exception 'Timesheet not found' using errcode='42501'; end if;
  if not private.can_approve_timesheet(t.organization_id, t.workspace_id, t.organization_membership_id) then
    raise exception 'You are not allowed to review this timesheet' using errcode='42501';
  end if;
  if t.status <> 'submitted' then
    raise exception 'Only submitted timesheets can be rejected' using errcode='42501';
  end if;

  select m.id into v_actor from public.organization_memberships m
  where m.organization_id = t.organization_id and m.user_id = auth.uid() and m.status = 'active';

  update public.timesheets set
    status = 'rejected', rejected_at = now(), rejected_by_membership_id = v_actor, rejection_reason = v_reason,
    approved_at = null, approved_by_membership_id = null
  where id = t.id;

  update public.time_entries set
    approval_status = 'rejected', locked_at = null, lock_reason = null
  where workspace_id = t.workspace_id
    and organization_membership_id = t.organization_membership_id
    and deleted_at is null
    and entry_date between t.period_start and t.period_end;

  perform private.time_audit(t.organization_id, t.workspace_id, v_actor, 'timesheet', t.id, 'timesheet_rejected', null,
    jsonb_build_object('period_start', t.period_start, 'period_end', t.period_end,
      'target_membership_id', t.organization_membership_id, 'reason', v_reason));

  return jsonb_build_object('id', t.id, 'status', 'rejected');
end; $$;

-- ============ reopen ============
create or replace function public.reopen_timesheet(p_timesheet_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare t record; v_actor uuid; v_reason text := nullif(btrim(coalesce(p_reason,'')),'');
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='42501'; end if;
  if v_reason is null then raise exception 'A reason is required to reopen a timesheet' using errcode='22023'; end if;
  select * into t from public.timesheets where id = p_timesheet_id;
  if t.id is null then raise exception 'Timesheet not found' using errcode='42501'; end if;
  if not private.can_reopen_timesheet(t.organization_id) then
    raise exception 'Only owners and admins can reopen a timesheet' using errcode='42501';
  end if;
  if t.status not in ('approved','submitted') then
    raise exception 'Only submitted or approved timesheets can be reopened' using errcode='42501';
  end if;

  select m.id into v_actor from public.organization_memberships m
  where m.organization_id = t.organization_id and m.user_id = auth.uid() and m.status = 'active';

  update public.timesheets set
    status = 'draft', submitted_at = null, submitted_by_membership_id = null,
    approved_at = null, approved_by_membership_id = null,
    rejected_at = null, rejected_by_membership_id = null, rejection_reason = null
  where id = t.id;

  update public.time_entries set
    approval_status = 'draft', locked_at = null, lock_reason = null
  where workspace_id = t.workspace_id
    and organization_membership_id = t.organization_membership_id
    and deleted_at is null
    and entry_date between t.period_start and t.period_end;

  perform private.time_audit(t.organization_id, t.workspace_id, v_actor, 'timesheet', t.id, 'timesheet_reopened', null,
    jsonb_build_object('period_start', t.period_start, 'period_end', t.period_end,
      'target_membership_id', t.organization_membership_id, 'reason', v_reason));

  return jsonb_build_object('id', t.id, 'status', 'draft');
end; $$;

grant execute on function public.submit_timesheet(uuid, date) to authenticated;
grant execute on function public.approve_timesheet(uuid) to authenticated;
grant execute on function public.reject_timesheet(uuid, text) to authenticated;
grant execute on function public.reopen_timesheet(uuid, text) to authenticated;

-- ============ lock guards on existing time RPCs ============
create or replace function public.create_time_entry(p_workspace_id uuid, p_entry_date date, p_duration_seconds bigint, p_project_id uuid DEFAULT NULL::uuid, p_task_id uuid DEFAULT NULL::uuid, p_started_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_ended_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_description text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_billable boolean DEFAULT true)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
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
  perform private.assert_period_open(ctx.workspace_id, ctx.membership_id, p_entry_date);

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
end; $function$;

create or replace function public.update_time_entry(p_entry_id uuid, p_entry_date date DEFAULT NULL::date, p_duration_seconds bigint DEFAULT NULL::bigint, p_project_id uuid DEFAULT NULL::uuid, p_task_id uuid DEFAULT NULL::uuid, p_started_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_ended_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_description text DEFAULT NULL::text, p_note text DEFAULT NULL::text, p_billable boolean DEFAULT NULL::boolean)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare e record; ctx record; v_project uuid; v_seconds bigint;
begin
  select * into e from public.time_entries where id = p_entry_id and deleted_at is null;
  if e.id is null then raise exception 'Time entry not found' using errcode='42501'; end if;
  ctx := private.require_time_context(e.workspace_id);
  if e.organization_membership_id <> ctx.membership_id then
    raise exception 'You can only edit your own time' using errcode='42501';
  end if;
  perform private.assert_period_open(e.workspace_id, ctx.membership_id, e.entry_date);
  perform private.assert_period_open(e.workspace_id, ctx.membership_id, coalesce(p_entry_date, e.entry_date));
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
end; $function$;

create or replace function public.delete_time_entry(p_entry_id uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare e record; ctx record;
begin
  select * into e from public.time_entries where id = p_entry_id and deleted_at is null;
  if e.id is null then raise exception 'Time entry not found' using errcode='42501'; end if;
  ctx := private.require_time_context(e.workspace_id);
  if e.organization_membership_id <> ctx.membership_id then
    raise exception 'You can only remove your own time' using errcode='42501';
  end if;
  perform private.assert_period_open(e.workspace_id, ctx.membership_id, e.entry_date);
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
end; $function$;

create or replace function public.start_timer(p_workspace_id uuid, p_project_id uuid DEFAULT NULL::uuid, p_task_id uuid DEFAULT NULL::uuid, p_description text DEFAULT NULL::text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare ctx record; v_project uuid; v_id uuid; v_today date;
begin
  ctx := private.require_time_context(p_workspace_id);
  v_project := private.validate_time_target(ctx.organization_id, ctx.workspace_id, p_project_id, p_task_id);

  if exists (select 1 from public.active_timers where organization_membership_id = ctx.membership_id) then
    raise exception 'You already have a running timer' using errcode='42501';
  end if;

  v_today := (now() at time zone coalesce((select w.timezone from public.workspaces w where w.id = p_workspace_id),'UTC'))::date;
  if private.time_period_locked(ctx.workspace_id, ctx.membership_id, v_today) then
    raise exception 'This week has been submitted for approval, so new time cannot be tracked into it' using errcode='42501';
  end if;

  insert into public.active_timers (organization_id, workspace_id, organization_membership_id, project_id, task_id, description, started_at)
  values (ctx.organization_id, ctx.workspace_id, ctx.membership_id, v_project, p_task_id, nullif(btrim(coalesce(p_description,'')),''), now())
  returning id into v_id;

  perform private.time_audit(ctx.organization_id, ctx.workspace_id, ctx.membership_id, 'active_timer', v_id, 'timer.started', null,
    jsonb_build_object('project_id', v_project, 'task_id', p_task_id));
  return jsonb_build_object('id', v_id);
end; $function$;

create or replace function public.stop_timer(p_timer_id uuid, p_billable boolean DEFAULT true)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
declare t record; ctx record; v_seconds bigint; v_entry uuid; v_ended timestamptz := now(); v_date date;
begin
  select * into t from public.active_timers where id = p_timer_id;
  if t.id is null then raise exception 'Timer not found' using errcode='42501'; end if;
  ctx := private.require_time_context(t.workspace_id);
  if t.organization_membership_id <> ctx.membership_id then
    raise exception 'You can only stop your own timer' using errcode='42501';
  end if;

  v_seconds := greatest(1, floor(extract(epoch from (v_ended - t.started_at)))::bigint);
  if v_seconds > 86400 then v_seconds := 86400; end if;
  v_date := (t.started_at at time zone coalesce((select w.timezone from public.workspaces w where w.id = t.workspace_id), 'UTC'))::date;
  perform private.assert_period_open(t.workspace_id, ctx.membership_id, v_date);

  insert into public.time_entries (
    organization_id, workspace_id, organization_membership_id, project_id, task_id,
    entry_date, started_at, ended_at, duration_seconds, description, note, source, billable, approval_status, created_by
  ) values (
    t.organization_id, t.workspace_id, t.organization_membership_id, t.project_id, t.task_id,
    v_date, t.started_at, v_ended, v_seconds, t.description, t.note, 'timer', coalesce(p_billable, true), 'draft', auth.uid()
  ) returning id into v_entry;

  delete from public.active_timers where id = p_timer_id;

  perform private.time_audit(t.organization_id, t.workspace_id, ctx.membership_id, 'time_entry', v_entry, 'timer.stopped', null,
    jsonb_build_object('duration_seconds', v_seconds));
  return jsonb_build_object('id', v_entry, 'duration_seconds', v_seconds);
end; $function$;
