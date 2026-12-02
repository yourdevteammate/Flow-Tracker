create or replace function private.progress_scope(_workspace uuid, _membership uuid)
returns table(member_id uuid)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid; v_me uuid; v_admin boolean;
begin
  select w.organization_id into v_org from public.workspaces w where w.id = _workspace;
  if v_org is null or not private.can_access_workspace(_workspace) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  v_me := private.current_membership_id(v_org);
  v_admin := private.has_org_role(v_org, array['owner','manager']);
  return query
    select m.id from public.organization_memberships m
    join public.workspace_memberships wm on wm.organization_membership_id = m.id
      and wm.workspace_id = _workspace and wm.status = 'active'
    where m.organization_id = v_org and m.status = 'active'
      and (v_admin or m.id = v_me)
      and (_membership is null or m.id = _membership);
end $$;

create or replace function public.member_project_status(p_workspace_id uuid, p_membership_id uuid default null)
returns table(membership_id uuid, project_id uuid, project_name text, status text,
  open_tasks int, done_tasks int, hours numeric)
language sql stable security definer set search_path = '' as $$
  with scope as (select member_id from private.progress_scope(p_workspace_id, p_membership_id)),
  proj as (
    select p.* from public.projects p
    where p.workspace_id = p_workspace_id and p.deleted_at is null and p.status <> 'archived'
  ),
  at as (
    select ta.organization_membership_id mid, t.project_id pid,
      count(*) total,
      count(*) filter (where t.status not in ('completed','cancelled')) open_cnt,
      count(*) filter (where t.status not in ('completed','cancelled') and t.start_date > current_date) open_future
    from public.task_assignees ta join public.tasks t on t.id = ta.task_id and t.deleted_at is null
    where ta.organization_membership_id in (select member_id from scope)
    group by 1, 2
  ),
  te as (
    select e.organization_membership_id mid, e.project_id pid, sum(e.duration_seconds) secs
    from public.time_entries e
    where e.deleted_at is null and e.project_id is not null
      and e.organization_membership_id in (select member_id from scope)
    group by 1, 2
  ),
  pl as (
    select a.organization_membership_id mid, a.project_id pid,
      bool_or(a.start_date > current_date) fut, bool_or(a.start_date <= current_date) started
    from public.planner_assignments a
    where a.project_id is not null and a.organization_membership_id in (select member_id from scope)
    group by 1, 2
  ),
  inv as (
    select mid, pid from at union select mid, pid from te union select mid, pid from pl
  ),
  rows as (
    select i.mid, p.id pid, p.name, p.status pstatus, p.start_date,
      coalesce(at.total,0) total, coalesce(at.open_cnt,0) open_cnt, coalesce(at.open_future,0) open_future,
      coalesce(te.secs,0) secs, coalesce(pl.fut,false) pl_fut, coalesce(pl.started,false) pl_started
    from inv i join proj p on p.id = i.pid
    left join at on at.mid = i.mid and at.pid = i.pid
    left join te on te.mid = i.mid and te.pid = i.pid
    left join pl on pl.mid = i.mid and pl.pid = i.pid
  )
  select r.mid, r.pid, r.name,
    case
      when r.pstatus = 'completed' or (r.total > 0 and r.open_cnt = 0) then 'finished'
      when r.start_date > current_date
        or (r.secs = 0 and r.open_cnt = r.open_future and not r.pl_started and (r.open_future > 0 or r.pl_fut)) then 'upcoming'
      when r.open_cnt > 0 or r.secs > 0 then 'in_progress'
    end,
    r.open_cnt::int, (r.total - r.open_cnt)::int, round(r.secs / 3600.0, 2)
  from rows r
  where r.pstatus = 'completed' or (r.total > 0 and r.open_cnt = 0) or r.start_date > current_date
    or (r.secs = 0 and r.open_cnt = r.open_future and not r.pl_started and (r.open_future > 0 or r.pl_fut))
    or r.open_cnt > 0 or r.secs > 0
  order by r.name;
$$;

create or replace function public.member_monthly_hours(p_workspace_id uuid, p_month date, p_months_back int default 5)
returns table(membership_id uuid, month date, total_hours numeric, billable_hours numeric)
language sql stable security definer set search_path = '' as $$
  with scope as (select member_id from private.progress_scope(p_workspace_id, null)),
  months as (
    select (date_trunc('month', p_month) - make_interval(months => g))::date m
    from generate_series(0, greatest(0, least(coalesce(p_months_back, 5), 24))) g
  )
  select s.member_id, mo.m,
    round(coalesce(sum(e.duration_seconds), 0) / 3600.0, 2),
    round(coalesce(sum(e.duration_seconds) filter (where e.billable), 0) / 3600.0, 2)
  from scope s cross join months mo
  left join public.time_entries e on e.organization_membership_id = s.member_id
    and e.workspace_id = p_workspace_id and e.deleted_at is null
    and e.entry_date >= mo.m and e.entry_date < (mo.m + interval '1 month')::date
  group by s.member_id, mo.m;
$$;

create or replace function public.team_progress(p_workspace_id uuid, p_month date)
returns table(membership_id uuid, tracked_hours numeric, planned_hours numeric,
  completed_tasks int, open_due_tasks int, on_time_tasks int, completed_with_due int)
language sql stable security definer set search_path = '' as $$
  with scope as (select member_id from private.progress_scope(p_workspace_id, null)),
  b as (select date_trunc('month', p_month)::date ms, (date_trunc('month', p_month) + interval '1 month - 1 day')::date me)
  select s.member_id,
    (select round(coalesce(sum(e.duration_seconds),0) / 3600.0, 2) from public.time_entries e, b
      where e.organization_membership_id = s.member_id and e.workspace_id = p_workspace_id
        and e.deleted_at is null and e.entry_date between b.ms and b.me),
    (select round(coalesce(sum(a.hours_per_day * (
        select count(*) from generate_series(greatest(a.start_date, b.ms), least(a.end_date, b.me), interval '1 day') d
        where extract(isodow from d) < 6)), 0), 2)
      from public.planner_assignments a, b
      where a.organization_membership_id = s.member_id and a.workspace_id = p_workspace_id
        and a.project_id is not null and a.start_date <= b.me and a.end_date >= b.ms),
    (select count(*)::int from public.task_assignees ta join public.tasks t on t.id = ta.task_id, b
      where ta.organization_membership_id = s.member_id and t.workspace_id = p_workspace_id and t.deleted_at is null
        and t.status = 'completed' and t.completed_at::date between b.ms and b.me),
    (select count(*)::int from public.task_assignees ta join public.tasks t on t.id = ta.task_id, b
      where ta.organization_membership_id = s.member_id and t.workspace_id = p_workspace_id and t.deleted_at is null
        and t.status not in ('completed','cancelled') and t.due_date <= b.me),
    (select count(*)::int from public.task_assignees ta join public.tasks t on t.id = ta.task_id, b
      where ta.organization_membership_id = s.member_id and t.workspace_id = p_workspace_id and t.deleted_at is null
        and t.status = 'completed' and t.completed_at::date between b.ms and b.me
        and t.due_date is not null and t.completed_at::date <= t.due_date),
    (select count(*)::int from public.task_assignees ta join public.tasks t on t.id = ta.task_id, b
      where ta.organization_membership_id = s.member_id and t.workspace_id = p_workspace_id and t.deleted_at is null
        and t.status = 'completed' and t.completed_at::date between b.ms and b.me and t.due_date is not null)
  from scope s;
$$;

revoke all on function public.member_project_status(uuid, uuid) from public, anon;
revoke all on function public.member_monthly_hours(uuid, date, int) from public, anon;
revoke all on function public.team_progress(uuid, date) from public, anon;
grant execute on function public.member_project_status(uuid, uuid) to authenticated, service_role;
grant execute on function public.member_monthly_hours(uuid, date, int) to authenticated, service_role;
grant execute on function public.team_progress(uuid, date) to authenticated, service_role;