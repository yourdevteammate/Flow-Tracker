CREATE OR REPLACE FUNCTION public.get_team_capacity(p_workspace_id uuid)
RETURNS TABLE (organization_membership_id uuid, weekly_capacity_minutes integer)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_org uuid;
  v_role public.org_role;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT w.organization_id INTO v_org
  FROM public.workspaces w
  WHERE w.id = p_workspace_id AND w.deleted_at IS NULL;

  IF v_org IS NULL THEN
    RAISE EXCEPTION 'Workspace not found';
  END IF;

  v_role := private.current_org_role(v_org);

  IF v_role IS NULL
     OR v_role NOT IN ('owner','admin','manager')
     OR (v_role = 'manager' AND NOT private.can_access_workspace(p_workspace_id)) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  RETURN QUERY
  SELECT s.organization_membership_id, s.weekly_capacity_minutes
  FROM public.member_work_settings s
  JOIN public.organization_memberships m ON m.id = s.organization_membership_id
  JOIN public.workspace_memberships wm
    ON wm.organization_membership_id = m.id
   AND wm.workspace_id = p_workspace_id
   AND wm.status = 'active'
  WHERE m.organization_id = v_org;
END;
$$;

REVOKE ALL ON FUNCTION public.get_team_capacity(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_team_capacity(uuid) TO authenticated;