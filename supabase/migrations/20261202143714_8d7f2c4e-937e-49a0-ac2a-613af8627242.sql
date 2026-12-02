create index if not exists time_entries_ws_date_live_idx
  on public.time_entries (workspace_id, entry_date) where deleted_at is null;

create or replace function public.report_hours(
  p_workspace_id uuid, p_from date, p_to date,
  p_client_ids uuid[] default null, p_membership_ids uuid[] default null,
  p_project_ids uuid[] default null, p_project_type public.project_type default null,
  p_approved_only boolean default false)
returns table(month date, client_id uuid, client_name text, client_deleted boolean,
  project_id uuid, project_name text, project_type public.project_type, project_archived boolean,
  membership_id uuid, member_name text, total_seconds bigint, billable_seconds bigint, entry_count int)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid; v_me uuid;
begin
  select w.organization_id into v_org from public.workspaces w where w.id = p_workspace_id;
  if v_org is null or not private.can_access_workspace(p_workspace_id) then
    raise exception 'permission denied' using errcode = '42501';
  end if;
  if not private.has_org_role(v_org, array['owner','manager']) then
    v_me := private.current_membership_id(v_org);
    p_membership_ids := array[v_me];
  end if;
  return query
    select date_trunc('month', e.entry_date)::date,
      c.id, c.name, (c.deleted_at is not null),
      p.id, p.name, p.project_type, (p.deleted_at is not null or p.status = 'archived'),
      e.organization_membership_id,
      coalesce(nullif(btrim(pr.full_name), ''), pr.email, 'Unknown'),
      sum(e.duration_seconds)::bigint,
      coalesce(sum(e.duration_seconds) filter (where e.billable), 0)::bigint,
      count(*)::int
    from public.time_entries e
    left join public.projects p on p.id = e.project_id
    left join public.clients c on c.id = p.client_id
    left join public.organization_memberships m on m.id = e.organization_membership_id
    left join public.profiles pr on pr.id = m.user_id
    where e.workspace_id = p_workspace_id and e.deleted_at is null
      and e.entry_date between p_from and p_to
      and (p_membership_ids is null or e.organization_membership_id = any(p_membership_ids))
      and (p_project_ids is null or e.project_id = any(p_project_ids))
      and (p_client_ids is null or p.client_id = any(p_client_ids))
      and (p_project_type is null or p.project_type = p_project_type)
      and (not coalesce(p_approved_only, false) or e.approval_status = 'approved')
    group by 1, 2, 3, 4, 5, 6, 7, 8, 9, 10;
end $$;

revoke all on function public.report_hours(uuid, date, date, uuid[], uuid[], uuid[], public.project_type, boolean) from public, anon;
grant execute on function public.report_hours(uuid, date, date, uuid[], uuid[], uuid[], public.project_type, boolean) to authenticated, service_role;