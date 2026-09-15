CREATE OR REPLACE FUNCTION public.set_task_assignees(p_task_id uuid, p_membership_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  t record;
  v_m uuid;
  v_actor uuid;
  v_assignee_ids uuid[];
BEGIN
  SELECT * INTO t
  FROM public.tasks
  WHERE id = p_task_id
    AND deleted_at IS NULL;

  IF t.id IS NULL THEN
    RAISE EXCEPTION 'Task not found';
  END IF;

  IF NOT private.can_collaborate_task(p_task_id) THEN
    RAISE EXCEPTION 'You do not have access to this task';
  END IF;

  v_actor := private.current_membership_id(t.organization_id);

  FOREACH v_m IN ARRAY coalesce(p_membership_ids, '{}') LOOP
    IF NOT private.project_member_eligible(t.project_id, v_m) THEN
      RAISE EXCEPTION 'Assignee is not eligible for this project';
    END IF;
  END LOOP;

  INSERT INTO public.task_assignees (task_id, organization_membership_id, assigned_by)
  SELECT p_task_id, m, v_actor
  FROM unnest(coalesce(p_membership_ids, '{}')) m
  ON CONFLICT DO NOTHING;

  FOR v_m IN
    SELECT organization_membership_id
    FROM public.task_assignees
    WHERE task_id = p_task_id
      AND organization_membership_id <> ALL (coalesce(p_membership_ids, '{}'))
  LOOP
    DELETE FROM public.task_assignees
    WHERE task_id = p_task_id
      AND organization_membership_id = v_m;

    PERFORM private.task_audit(
      p_task_id,
      'task_assignee_removed',
      jsonb_build_object('membership_id', v_m),
      NULL
    );
  END LOOP;

  SELECT coalesce(array_agg(ta.organization_membership_id ORDER BY ta.organization_membership_id), '{}')
  INTO v_assignee_ids
  FROM public.task_assignees ta
  WHERE ta.task_id = p_task_id;

  PERFORM private.task_audit(
    p_task_id,
    'task_assignee_added',
    NULL,
    jsonb_build_object('membership_ids', v_assignee_ids)
  );

  RETURN jsonb_build_object('ok', true, 'assignee_ids', v_assignee_ids);
END;
$function$;

REVOKE ALL ON FUNCTION public.set_task_assignees(uuid, uuid[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_task_assignees(uuid, uuid[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.set_task_assignees(uuid, uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_task_assignees(uuid, uuid[]) TO service_role;