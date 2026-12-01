CREATE INDEX IF NOT EXISTS timesheets_pending_workspace_idx ON public.timesheets (workspace_id, submitted_at, id) WHERE status = 'submitted';
CREATE OR REPLACE FUNCTION public.list_pending_timesheet_approvals(p_workspace_id uuid)
RETURNS TABLE (id uuid, membership_id uuid, member_name text, period_start date, period_end date, submitted_at timestamptz, total_seconds bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT t.id, t.organization_membership_id,
    COALESCE(NULLIF(p.display_name, ''), NULLIF(p.full_name, ''), 'Unknown member'),
    t.period_start, t.period_end, t.submitted_at,
    COALESCE((SELECT SUM(e.duration_seconds)::bigint FROM public.time_entries e
      WHERE e.workspace_id = t.workspace_id AND e.organization_id = t.organization_id
        AND e.organization_membership_id = t.organization_membership_id
        AND e.entry_date BETWEEN t.period_start AND t.period_end AND e.deleted_at IS NULL), 0)::bigint
  FROM public.timesheets t
  JOIN public.organization_memberships m ON m.id = t.organization_membership_id AND m.organization_id = t.organization_id
  LEFT JOIN public.profiles p ON p.id = m.user_id
  WHERE t.workspace_id = p_workspace_id AND t.status = 'submitted'
    AND private.can_approve_timesheet(t.organization_id, t.workspace_id, t.organization_membership_id)
  ORDER BY t.submitted_at ASC NULLS LAST, t.id;
$$;
REVOKE ALL ON FUNCTION public.list_pending_timesheet_approvals(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_pending_timesheet_approvals(uuid) TO authenticated;
