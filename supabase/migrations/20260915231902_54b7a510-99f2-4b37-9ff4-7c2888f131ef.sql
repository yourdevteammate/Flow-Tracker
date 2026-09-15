CREATE OR REPLACE FUNCTION public.set_member_status(p_membership_id uuid, p_status public.membership_status)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_actor public.organization_memberships%rowtype;
  v_target public.organization_memberships%rowtype;
  v_timer public.active_timers%rowtype;
  v_action text;
begin
  if p_status not in ('active','suspended','removed') then
    raise exception 'Unsupported membership status';
  end if;
  v_actor := private.assert_member_manageable(p_membership_id);
  select * into v_target from public.organization_memberships where id = p_membership_id;

  if p_status in ('suspended','removed') then
    for v_timer in select * from public.active_timers where organization_membership_id = p_membership_id loop
      insert into public.time_entries (
        organization_id, workspace_id, organization_membership_id, project_id, task_id,
        entry_date, started_at, ended_at, duration_seconds, description, note, source, billable
      ) values (
        v_timer.organization_id, v_timer.workspace_id, p_membership_id, v_timer.project_id, v_timer.task_id,
        (v_timer.started_at at time zone 'UTC')::date, v_timer.started_at, now(),
        greatest(0, extract(epoch from (now() - v_timer.started_at))::bigint),
        v_timer.description, v_timer.note, 'admin_adjustment', true
      );
      delete from public.active_timers where id = v_timer.id;
      insert into public.audit_logs (organization_id, workspace_id, actor_membership_id, entity_type, entity_id, action, metadata)
      values (v_timer.organization_id, v_timer.workspace_id, v_actor.id, 'active_timer', v_timer.id, 'timer_stopped_administratively',
              jsonb_build_object('reason', p_status::text));
    end loop;

    update public.workspace_memberships set status = 'inactive' where organization_membership_id = p_membership_id;
    if p_status = 'removed' then
      delete from public.task_assignees where organization_membership_id = p_membership_id;
      delete from public.team_members where organization_membership_id = p_membership_id;
      delete from public.project_members where organization_membership_id = p_membership_id;
    end if;
  end if;

  update public.organization_memberships set status = p_status where id = p_membership_id;

  v_action := case p_status when 'suspended' then 'member_suspended'
                            when 'removed' then 'member_removed'
                            else 'member_reactivated' end;

  insert into public.audit_logs (organization_id, actor_membership_id, entity_type, entity_id, action, old_values, new_values)
  values (v_target.organization_id, v_actor.id, 'organization_membership', p_membership_id, v_action,
          jsonb_build_object('status', v_target.status), jsonb_build_object('status', p_status));

  return jsonb_build_object('membership_id', p_membership_id, 'status', p_status);
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_member_workspace_access(p_membership_id uuid, p_workspace_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
declare
  v_actor public.organization_memberships%rowtype;
  v_target public.organization_memberships%rowtype;
  v_ws uuid;
begin
  v_actor := private.assert_member_manageable(p_membership_id);
  select * into v_target from public.organization_memberships where id = p_membership_id;

  if exists (
    select 1 from unnest(coalesce(p_workspace_ids, '{}')) w(id)
    where not exists (
      select 1 from public.workspaces ws where ws.id = w.id and ws.organization_id = v_target.organization_id
    )
  ) then
    raise exception 'Selected workspace does not belong to this organization' using errcode = '42501';
  end if;

  update public.workspace_memberships
  set status = 'inactive'
  where organization_membership_id = p_membership_id
    and not (workspace_id = any(coalesce(p_workspace_ids, '{}')));

  delete from public.task_assignees ta
  using public.tasks task
  where ta.task_id = task.id
    and ta.organization_membership_id = p_membership_id
    and task.organization_id = v_target.organization_id
    and not (task.workspace_id = any(coalesce(p_workspace_ids, '{}')));

  delete from public.project_members pm
  using public.projects project
  where pm.project_id = project.id
    and pm.organization_membership_id = p_membership_id
    and project.organization_id = v_target.organization_id
    and not (project.workspace_id = any(coalesce(p_workspace_ids, '{}')));

  delete from public.team_members tm
  using public.teams t
  where tm.team_id = t.id
    and tm.organization_membership_id = p_membership_id
    and t.organization_id = v_target.organization_id
    and not (t.workspace_id = any(coalesce(p_workspace_ids, '{}')));

  foreach v_ws in array coalesce(p_workspace_ids, '{}') loop
    insert into public.workspace_memberships (workspace_id, organization_membership_id, status)
    values (v_ws, p_membership_id, 'active')
    on conflict (workspace_id, organization_membership_id) do update set status = 'active';
  end loop;

  insert into public.audit_logs (organization_id, actor_membership_id, entity_type, entity_id, action, new_values)
  values (v_target.organization_id, v_actor.id, 'organization_membership', p_membership_id, 'workspace_access_updated',
          jsonb_build_object('workspaces', coalesce(p_workspace_ids, '{}')));

  return jsonb_build_object('membership_id', p_membership_id);
end;
$function$;

DROP POLICY IF EXISTS task_assignees_insert_collaborators ON public.task_assignees;
CREATE POLICY task_assignees_insert_collaborators
ON public.task_assignees
FOR INSERT
TO authenticated
WITH CHECK (
  private.can_collaborate_task(task_id)
  AND EXISTS (
    SELECT 1
    FROM public.tasks t
    WHERE t.id = task_assignees.task_id
      AND private.project_member_eligible(t.project_id, task_assignees.organization_membership_id)
  )
);