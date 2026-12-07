ALTER TABLE public.workspace_settings ADD COLUMN IF NOT EXISTS timesheet_period text NOT NULL DEFAULT 'weekly';
ALTER TABLE public.workspace_settings DROP CONSTRAINT IF EXISTS workspace_settings_timesheet_period_check;
ALTER TABLE public.workspace_settings ADD CONSTRAINT workspace_settings_timesheet_period_check CHECK (timesheet_period IN ('weekly','semi_monthly','monthly'));

-- Owners only approve/reject.
CREATE OR REPLACE FUNCTION private.can_approve_timesheet(_org uuid, _workspace uuid, _target_membership uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
  select exists (
    select 1 from public.organization_memberships m
    where m.organization_id = _org and m.user_id = auth.uid()
      and m.status = 'active' and m.role in ('owner','admin')
  ) and exists (
    select 1 from public.organization_memberships t
    where t.id = _target_membership and t.organization_id = _org
  )
$$;

-- Period bounds for a date under the workspace's setting.
CREATE OR REPLACE FUNCTION private.timesheet_period_bounds(_workspace uuid, _d date, OUT period_start date, OUT period_end date)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $$
declare v_kind text;
begin
  select coalesce((select s.timesheet_period from public.workspace_settings s where s.workspace_id = _workspace), 'weekly') into v_kind;
  if v_kind = 'monthly' then
    period_start := date_trunc('month', _d)::date;
    period_end := (date_trunc('month', _d) + interval '1 month - 1 day')::date;
  elsif v_kind = 'semi_monthly' then
    if extract(day from _d) <= 15 then
      period_start := date_trunc('month', _d)::date;
      period_end := period_start + 14;
    else
      period_start := date_trunc('month', _d)::date + 15;
      period_end := (date_trunc('month', _d) + interval '1 month - 1 day')::date;
    end if;
  else
    period_start := private.week_period_start(_workspace, _d);
    period_end := period_start + 6;
  end if;
end; $$;

CREATE OR REPLACE FUNCTION public.set_workspace_timesheet_period(p_workspace_id uuid, p_period text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
declare v_org uuid;
begin
  if p_period not in ('weekly','semi_monthly','monthly') then
    raise exception 'Unknown timesheet period' using errcode='22023';
  end if;
  select w.organization_id into v_org from public.workspaces w where w.id = p_workspace_id;
  if v_org is null or not exists (
    select 1 from public.organization_memberships m
    where m.organization_id = v_org and m.user_id = auth.uid() and m.status='active' and m.role in ('owner','admin')
  ) then
    raise exception 'Only owners can change the timesheet period' using errcode='42501';
  end if;
  insert into public.workspace_settings (workspace_id, organization_id, timesheet_period)
  values (p_workspace_id, v_org, p_period)
  on conflict (workspace_id) do update set timesheet_period = excluded.timesheet_period, updated_at = now();
end; $$;
REVOKE EXECUTE ON FUNCTION public.set_workspace_timesheet_period(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_workspace_timesheet_period(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.submit_timesheet_period(p_workspace_id uuid, p_date date)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $$
declare ctx record; b record; v_id uuid; v_ts record; v_count int; v_total bigint;
begin
  ctx := private.require_time_context(p_workspace_id);
  if p_date is null then raise exception 'A period is required' using errcode='22023'; end if;
  b := private.timesheet_period_bounds(p_workspace_id, p_date);

  if exists (
    select 1 from public.active_timers a
    where a.organization_membership_id = ctx.membership_id
      and (a.started_at at time zone coalesce((select w.timezone from public.workspaces w where w.id = p_workspace_id),'UTC'))::date
          between b.period_start and b.period_end
  ) then
    raise exception 'Stop your active timer before submitting this timesheet' using errcode='42501';
  end if;

  select count(*), coalesce(sum(duration_seconds),0) into v_count, v_total
  from public.time_entries e
  where e.workspace_id = p_workspace_id and e.organization_membership_id = ctx.membership_id
    and e.deleted_at is null and e.entry_date between b.period_start and b.period_end;
  if v_count = 0 then
    raise exception 'There is no time to submit for this period' using errcode='22023';
  end if;

  select * into v_ts from public.timesheets
  where workspace_id = p_workspace_id and organization_membership_id = ctx.membership_id
    and period_start = b.period_start and period_end = b.period_end;

  if v_ts.id is not null and v_ts.status in ('submitted','approved') then
    raise exception 'This period has already been submitted' using errcode='42501';
  end if;

  if exists (
    select 1 from public.timesheets t
    where t.workspace_id = p_workspace_id and t.organization_membership_id = ctx.membership_id
      and t.status in ('submitted','approved')
      and t.period_start <= b.period_end and t.period_end >= b.period_start
      and (v_ts.id is null or t.id <> v_ts.id)
  ) then
    raise exception 'Part of this period is already in another submitted timesheet' using errcode='42501';
  end if;

  if v_ts.id is null then
    insert into public.timesheets (organization_id, workspace_id, organization_membership_id, period_start, period_end,
      status, submitted_at, submitted_by_membership_id)
    values (ctx.organization_id, p_workspace_id, ctx.membership_id, b.period_start, b.period_end,
      'submitted', now(), ctx.membership_id)
    returning id into v_id;
  else
    v_id := v_ts.id;
    update public.timesheets set status='submitted', submitted_at=now(), submitted_by_membership_id=ctx.membership_id,
      approved_at=null, approved_by_membership_id=null, rejected_at=null, rejected_by_membership_id=null, rejection_reason=null
    where id = v_id;
  end if;

  update public.time_entries set approval_status='submitted', locked_at=now(), lock_reason='timesheet_submitted'
  where workspace_id = p_workspace_id and organization_membership_id = ctx.membership_id
    and deleted_at is null and entry_date between b.period_start and b.period_end;

  perform private.time_audit(ctx.organization_id, p_workspace_id, ctx.membership_id, 'timesheet', v_id,
    case when v_ts.status = 'rejected' then 'timesheet_resubmitted' else 'timesheet_submitted' end, null,
    jsonb_build_object('period_start', b.period_start, 'period_end', b.period_end,
      'target_membership_id', ctx.membership_id, 'total_seconds', v_total, 'entry_count', v_count));

  return jsonb_build_object('id', v_id, 'status', 'submitted', 'period_start', b.period_start, 'period_end', b.period_end);
end; $$;
REVOKE EXECUTE ON FUNCTION public.submit_timesheet_period(uuid, date) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.submit_timesheet_period(uuid, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.list_timesheet_approvals(p_workspace_id uuid, p_status text DEFAULT 'submitted')
 RETURNS TABLE(id uuid, membership_id uuid, member_name text, period_start date, period_end date, status text,
   submitted_at timestamptz, decided_at timestamptz, rejection_reason text, total_seconds bigint)
 LANGUAGE sql STABLE SET search_path TO ''
AS $$
  SELECT t.id, t.organization_membership_id,
    COALESCE(NULLIF(p.full_name, ''), NULLIF(p.email, ''), 'Unknown member'),
    t.period_start, t.period_end, t.status, t.submitted_at,
    COALESCE(t.approved_at, t.rejected_at), t.rejection_reason,
    COALESCE((SELECT SUM(e.duration_seconds)::bigint FROM public.time_entries e
      WHERE e.workspace_id = t.workspace_id AND e.organization_id = t.organization_id
        AND e.organization_membership_id = t.organization_membership_id
        AND e.entry_date BETWEEN t.period_start AND t.period_end AND e.deleted_at IS NULL), 0)::bigint
  FROM public.timesheets t
  JOIN public.organization_memberships m ON m.id = t.organization_membership_id AND m.organization_id = t.organization_id
  LEFT JOIN public.profiles p ON p.id = m.user_id
  WHERE t.workspace_id = p_workspace_id
    AND (p_status = 'all' OR t.status = p_status)
    AND t.status <> 'draft'
    AND private.can_approve_timesheet(t.organization_id, t.workspace_id, t.organization_membership_id)
  ORDER BY t.submitted_at DESC NULLS LAST, t.id;
$$;
REVOKE EXECUTE ON FUNCTION public.list_timesheet_approvals(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.list_timesheet_approvals(uuid, text) TO authenticated;