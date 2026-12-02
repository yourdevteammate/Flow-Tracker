CREATE TYPE public.project_health AS ENUM ('on_track','approaching_late','overdue','no_due_date');

ALTER TABLE public.workspace_settings ADD COLUMN health jsonb NOT NULL DEFAULT '{}'::jsonb;

CREATE TABLE public.project_health_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL UNIQUE REFERENCES public.projects(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  status public.project_health NOT NULL,
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 1 AND 200),
  set_by_membership_id uuid NULL REFERENCES public.organization_memberships(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX project_health_overrides_workspace_idx ON public.project_health_overrides (workspace_id);
CREATE INDEX project_health_overrides_org_idx ON public.project_health_overrides (organization_id);
CREATE INDEX project_health_overrides_set_by_idx ON public.project_health_overrides (set_by_membership_id);
GRANT SELECT ON public.project_health_overrides TO authenticated;
GRANT ALL ON public.project_health_overrides TO service_role;
ALTER TABLE public.project_health_overrides ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Readable with the project" ON public.project_health_overrides
  FOR SELECT TO authenticated USING (private.can_view_project(project_id));
CREATE TRIGGER project_health_overrides_updated_at BEFORE UPDATE ON public.project_health_overrides
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Computed health. Definer so task counts are complete, but rows are limited to
-- projects the caller can view (same check as the projects RLS policy).
CREATE OR REPLACE FUNCTION public.project_health(p_workspace_id uuid, p_project_ids uuid[] DEFAULT NULL)
RETURNS TABLE (
  project_id uuid, health public.project_health, overridden boolean, reason text,
  open_tasks integer, overdue_open_tasks integer, days_to_due integer,
  override_reason text, override_by text
) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  with cfg as (
    select
      greatest(1, least(90, coalesce((ws.health->>'approaching_days')::int, 14))) as days,
      greatest(1, least(100, coalesce((ws.health->>'overdue_task_percent')::int, 20))) as pct
    from (select 1) one
    left join public.workspace_settings ws on ws.workspace_id = p_workspace_id
  ),
  base as (
    select p.id, p.due_date,
      (select count(*)::int from public.tasks t where t.project_id = p.id and t.deleted_at is null
         and t.status not in ('completed','cancelled')) as open_tasks,
      (select count(*)::int from public.tasks t where t.project_id = p.id and t.deleted_at is null
         and t.status not in ('completed','cancelled') and t.due_date < current_date) as overdue_tasks,
      o.status as o_status, o.reason as o_reason, o.set_by_membership_id as o_by
    from public.projects p
    left join public.project_health_overrides o on o.project_id = p.id
    where p.workspace_id = p_workspace_id
      and p.deleted_at is null
      and p.project_type = 'client'
      and p.status not in ('completed','archived')
      and (p_project_ids is null or p.id = any(p_project_ids))
      and private.can_view_project(p.id)
  ),
  calc as (
    select b.*, c.days, c.pct,
      case when b.due_date is null then null else (b.due_date - current_date) end as dtd,
      case
        when b.due_date is null then 'no_due_date'::public.project_health
        when b.due_date < current_date then 'overdue'
        when b.due_date - current_date <= c.days
          or (b.open_tasks > 0 and b.overdue_tasks * 100 >= c.pct * b.open_tasks) then 'approaching_late'
        else 'on_track'
      end as computed
    from base b cross join cfg c
  )
  select
    k.id,
    coalesce(k.o_status, k.computed),
    k.o_status is not null,
    case
      when k.o_status is not null then 'Overridden: ' || k.o_reason
      when k.computed = 'no_due_date' then 'No end date set'
      when k.computed = 'overdue' then 'End date passed ' || (-k.dtd) || ' day' || case when -k.dtd = 1 then '' else 's' end || ' ago'
      when k.computed = 'approaching_late' and k.dtd <= k.days and k.open_tasks > 0 and k.overdue_tasks * 100 >= k.pct * k.open_tasks
        then 'Due in ' || k.dtd || ' day' || case when k.dtd = 1 then '' else 's' end || '; ' || k.overdue_tasks || ' of ' || k.open_tasks || ' open tasks overdue'
      when k.computed = 'approaching_late' and k.dtd <= k.days
        then case when k.dtd = 0 then 'Due today' else 'Due in ' || k.dtd || ' day' || case when k.dtd = 1 then '' else 's' end end
      when k.computed = 'approaching_late' then k.overdue_tasks || ' of ' || k.open_tasks || ' open tasks overdue'
      else 'Due in ' || k.dtd || ' days; ' || k.overdue_tasks || ' of ' || k.open_tasks || ' open tasks overdue'
    end,
    k.open_tasks, k.overdue_tasks, k.dtd, k.o_reason,
    (select nullif(btrim(pr.full_name), '') from public.organization_memberships m
       join public.profiles pr on pr.id = m.user_id where m.id = k.o_by)
  from calc k;
$$;
REVOKE ALL ON FUNCTION public.project_health(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.project_health(uuid, uuid[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.can_override_project_health(p_project_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  select exists (
    select 1 from public.projects p
    where p.id = p_project_id and p.deleted_at is null
      and (private.has_org_role(p.organization_id, array['owner','manager'])
           or (p.lead_membership_id is not null and p.lead_membership_id = private.current_membership_id(p.organization_id)))
  );
$$;

CREATE OR REPLACE FUNCTION public.set_project_health_override(p_project_id uuid, p_status public.project_health, p_reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
declare p record; v_old record;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  select * into p from public.projects where id = p_project_id and deleted_at is null;
  if p.id is null then raise exception 'Project not found' using errcode = '22023'; end if;
  if not private.can_override_project_health(p_project_id) then
    raise exception 'Only the project lead, owners and managers can override project health' using errcode = '42501';
  end if;
  if p.project_type <> 'client' then raise exception 'Health applies to client projects only' using errcode = '22023'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 1 and 200 then
    raise exception 'Give a short reason (up to 200 characters)' using errcode = '22023';
  end if;
  select * into v_old from public.project_health_overrides where project_id = p_project_id;
  insert into public.project_health_overrides (project_id, organization_id, workspace_id, status, reason, set_by_membership_id)
  values (p.id, p.organization_id, p.workspace_id, p_status, btrim(p_reason), private.current_membership_id(p.organization_id))
  on conflict (project_id) do update set status = excluded.status, reason = excluded.reason,
    set_by_membership_id = excluded.set_by_membership_id, updated_at = now();
  perform private.project_audit(p_project_id, 'project_health_overridden',
    case when v_old.id is null then null else jsonb_build_object('status', v_old.status, 'reason', v_old.reason) end,
    jsonb_build_object('status', p_status, 'reason', btrim(p_reason)));
end; $$;
REVOKE ALL ON FUNCTION public.set_project_health_override(uuid, public.project_health, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_project_health_override(uuid, public.project_health, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.clear_project_health_override(p_project_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
declare v_old record;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  if not private.can_override_project_health(p_project_id) then
    raise exception 'Only the project lead, owners and managers can override project health' using errcode = '42501';
  end if;
  delete from public.project_health_overrides where project_id = p_project_id returning * into v_old;
  if v_old.id is not null then
    perform private.project_audit(p_project_id, 'project_health_override_cleared',
      jsonb_build_object('status', v_old.status, 'reason', v_old.reason), null);
  end if;
end; $$;
REVOKE ALL ON FUNCTION public.clear_project_health_override(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_project_health_override(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.set_workspace_health_thresholds(p_workspace_id uuid, p_approaching_days integer, p_overdue_task_percent integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
declare v_org uuid; v_health jsonb;
begin
  if auth.uid() is null then raise exception 'Not authenticated' using errcode = '42501'; end if;
  select organization_id into v_org from public.workspaces where id = p_workspace_id and deleted_at is null;
  if v_org is null then raise exception 'Workspace not found' using errcode = '22023'; end if;
  if not private.has_org_role(v_org, array['owner']) then
    raise exception 'Only owners can change health thresholds' using errcode = '42501';
  end if;
  if p_approaching_days is null or p_approaching_days not between 1 and 90 then
    raise exception 'Days must be between 1 and 90' using errcode = '22023';
  end if;
  if p_overdue_task_percent is null or p_overdue_task_percent not between 1 and 100 then
    raise exception 'Percent must be between 1 and 100' using errcode = '22023';
  end if;
  v_health := jsonb_build_object('approaching_days', p_approaching_days, 'overdue_task_percent', p_overdue_task_percent);
  insert into public.workspace_settings (workspace_id, organization_id, health)
  values (p_workspace_id, v_org, v_health)
  on conflict (workspace_id) do update set health = excluded.health, updated_at = now();
  return v_health;
end; $$;
REVOKE ALL ON FUNCTION public.set_workspace_health_thresholds(uuid, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_workspace_health_thresholds(uuid, integer, integer) TO authenticated;