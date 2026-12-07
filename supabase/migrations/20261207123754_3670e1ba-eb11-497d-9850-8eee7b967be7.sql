create function public.company_overview(p_workspace_id uuid, p_today date, p_week_start date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid; v_result jsonb;
begin
 v_org := private.cost_owner_org(p_workspace_id);
 if not exists (select 1 from public.workspaces where id=p_workspace_id and deleted_at is null) then raise exception 'Workspace not found' using errcode='42501'; end if;
 if p_today is null or p_week_start is null then raise exception 'Dates are required' using errcode='22023'; end if;
 with ps as (
 select p.id,p.name,p.project_type,p.status,p.due_date,c.name client_name,p.lead_membership_id,
 (select count(*) from public.tasks t where t.project_id=p.id and t.deleted_at is null and t.status <> 'cancelled') total_tasks,
 (select count(*) from public.tasks t where t.project_id=p.id and t.deleted_at is null and t.status='completed') done_tasks,
 (select count(*) from public.tasks t where t.project_id=p.id and t.deleted_at is null and t.status not in ('completed','cancelled') and t.due_date<p_today) overdue_tasks,
 (select coalesce(sum(e.duration_seconds),0) from public.time_entries e where e.project_id=p.id and e.workspace_id=p_workspace_id and e.organization_id=v_org and e.deleted_at is null and e.entry_date>=date_trunc('month',p_today)::date and e.entry_date<=p_today) month_seconds,
 (select max(u.occurred_at) from public.project_updates u where u.project_id=p.id and u.workspace_id=p_workspace_id) last_update
 from public.projects p left join public.clients c on c.id=p.client_id
 where p.workspace_id=p_workspace_id and p.organization_id=v_org and p.deleted_at is null and p.status<>'archived'
 ), ds as (
 select t.id,t.title,t.project_id,p.name project_name,t.due_date,t.status,
 coalesce((select jsonb_agg(ta.organization_membership_id) from public.task_assignees ta where ta.task_id=t.id),'[]'::jsonb) assignee_ids
 from public.tasks t join public.projects p on p.id=t.project_id
 where t.workspace_id=p_workspace_id and t.organization_id=v_org and t.deleted_at is null and t.status not in ('completed','cancelled') and p.deleted_at is null and p.status not in ('completed','archived') and t.due_date <= p_today+14
 ), ms as (
 select wm.organization_membership_id membership_id,
 (select count(*) from public.task_assignees ta join public.tasks t on t.id=ta.task_id where ta.organization_membership_id=wm.organization_membership_id and t.workspace_id=p_workspace_id and t.deleted_at is null and t.status not in ('completed','cancelled')) open_tasks,
 (select count(*) from ds where assignee_ids @> jsonb_build_array(wm.organization_membership_id) and due_date<p_today) overdue_tasks
 from public.workspace_memberships wm join public.organization_memberships m on m.id=wm.organization_membership_id where wm.workspace_id=p_workspace_id and wm.status='active' and m.organization_id=v_org and m.status='active'
 )
 select jsonb_build_object(
 'projects',coalesce((select jsonb_agg(to_jsonb(ps) order by name) from ps),'[]'::jsonb),
 'deadlines',coalesce((select jsonb_agg(to_jsonb(ds) order by due_date,title) from ds),'[]'::jsonb),
 'members',coalesce((select jsonb_agg(to_jsonb(ms)) from ms),'[]'::jsonb),
 'open_tasks',(select count(*) from public.tasks t join public.projects p on p.id=t.project_id where t.workspace_id=p_workspace_id and t.organization_id=v_org and t.deleted_at is null and t.status not in ('completed','cancelled') and p.deleted_at is null and p.status not in ('completed','archived')),
 'overdue_tasks',(select count(*) from ds where due_date<p_today),
 'week_seconds',(select coalesce(sum(e.duration_seconds),0) from public.time_entries e where e.workspace_id=p_workspace_id and e.organization_id=v_org and e.deleted_at is null and e.entry_date between p_week_start and p_week_start+6),
 'month_seconds',(select coalesce(sum(e.duration_seconds),0) from public.time_entries e where e.workspace_id=p_workspace_id and e.organization_id=v_org and e.deleted_at is null and e.entry_date>=date_trunc('month',p_today)::date and e.entry_date<=p_today),
 'tracking_now',(select count(*) from public.active_timers a where a.workspace_id=p_workspace_id and a.organization_id=v_org)
 ) into v_result;
 return v_result;
end $$;
revoke all on function public.company_overview(uuid,date,date) from public, anon;
grant execute on function public.company_overview(uuid,date,date) to authenticated;
