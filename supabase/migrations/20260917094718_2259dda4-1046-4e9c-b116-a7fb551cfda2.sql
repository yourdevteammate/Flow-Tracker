CREATE OR REPLACE FUNCTION public.delete_workspace(p_workspace_id uuid, p_target_workspace_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org uuid;
  v_target_org uuid;
  v_remaining int;
  v_is_owner boolean;
BEGIN
  IF p_workspace_id = p_target_workspace_id THEN
    RAISE EXCEPTION 'Choose a different workspace to move everything into.';
  END IF;

  SELECT organization_id INTO v_org FROM public.workspaces WHERE id = p_workspace_id;
  IF v_org IS NULL THEN
    RAISE EXCEPTION 'Workspace not found.';
  END IF;

  SELECT organization_id INTO v_target_org FROM public.workspaces WHERE id = p_target_workspace_id;
  IF v_target_org IS NULL OR v_target_org <> v_org THEN
    RAISE EXCEPTION 'The destination workspace must belong to the same organization.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.organization_memberships m
    WHERE m.organization_id = v_org
      AND m.user_id = auth.uid()
      AND m.role = 'owner'
      AND m.status = 'active'
  ) INTO v_is_owner;
  IF NOT v_is_owner THEN
    RAISE EXCEPTION 'Only the organization owner can delete a workspace.';
  END IF;

  SELECT count(*) INTO v_remaining FROM public.workspaces WHERE organization_id = v_org;
  IF v_remaining <= 1 THEN
    RAISE EXCEPTION 'You must keep at least one workspace.';
  END IF;

  UPDATE public.projects SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.tasks SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.project_sections SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.task_comments SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.task_attachments SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.tags SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.clients SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.teams SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.time_entries SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.active_timers SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.timesheets SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.planner_assignments SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.time_off_types SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.time_off_requests SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.expenses SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.expense_categories SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.invoices SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.integration_connections SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.sync_jobs SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.audit_logs SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;
  UPDATE public.organization_invitations SET workspace_id = p_target_workspace_id WHERE workspace_id = p_workspace_id;

  -- People keep access through the destination workspace.
  INSERT INTO public.workspace_memberships (workspace_id, organization_membership_id, status)
  SELECT p_target_workspace_id, wm.organization_membership_id, 'active'
  FROM public.workspace_memberships wm
  WHERE wm.workspace_id = p_workspace_id
  ON CONFLICT DO NOTHING;

  INSERT INTO public.organization_invitation_workspaces (invitation_id, workspace_id)
  SELECT iw.invitation_id, p_target_workspace_id
  FROM public.organization_invitation_workspaces iw
  WHERE iw.workspace_id = p_workspace_id
  ON CONFLICT DO NOTHING;

  DELETE FROM public.organization_invitation_workspaces WHERE workspace_id = p_workspace_id;
  DELETE FROM public.workspace_memberships WHERE workspace_id = p_workspace_id;
  DELETE FROM public.workspace_settings WHERE workspace_id = p_workspace_id;
  DELETE FROM public.workspaces WHERE id = p_workspace_id;

  RETURN jsonb_build_object('workspace_id', p_workspace_id, 'target_workspace_id', p_target_workspace_id);
END;
$$;

REVOKE ALL ON FUNCTION public.delete_workspace(uuid, uuid) FROM public;
REVOKE ALL ON FUNCTION public.delete_workspace(uuid, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.delete_workspace(uuid, uuid) TO authenticated;