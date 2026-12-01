CREATE OR REPLACE FUNCTION public.update_task_patch(p_task_id uuid, p_patch jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE t public.tasks%rowtype; v public.tasks%rowtype;
BEGIN
  SELECT * INTO t FROM public.tasks WHERE id=p_task_id AND deleted_at IS NULL FOR UPDATE;
  IF t.id IS NULL THEN RAISE EXCEPTION 'Task not found'; END IF;
  IF NOT private.can_collaborate_task(p_task_id) THEN RAISE EXCEPTION 'You do not have access to this task' USING errcode='42501'; END IF;
  IF p_patch IS NULL OR jsonb_typeof(p_patch)<>'object' THEN RAISE EXCEPTION 'Task patch must be an object'; END IF;
  UPDATE public.tasks SET
    title=coalesce(nullif(btrim(p_patch->>'title'),''),t.title),
    description=CASE WHEN p_patch ? 'description' THEN nullif(btrim(p_patch->>'description'),'') ELSE t.description END,
    section_id=CASE WHEN p_patch ? 'sectionId' THEN (p_patch->>'sectionId')::uuid ELSE t.section_id END,
    status=coalesce((p_patch->>'status')::public.task_status,t.status),
    priority=coalesce((p_patch->>'priority')::public.task_priority,t.priority),
    start_date=CASE WHEN p_patch ? 'startDate' THEN (p_patch->>'startDate')::date ELSE t.start_date END,
    due_date=CASE WHEN p_patch ? 'dueDate' THEN (p_patch->>'dueDate')::date ELSE t.due_date END,
    estimated_minutes=CASE WHEN p_patch ? 'estimatedMinutes' THEN (p_patch->>'estimatedMinutes')::bigint ELSE t.estimated_minutes END,
    updated_at=now()
  WHERE id=p_task_id RETURNING * INTO v;
  PERFORM private.task_audit(p_task_id,'task_updated',to_jsonb(t)-'description',jsonb_build_object('title',v.title,'status',v.status,'priority',v.priority));
  IF v.status IS DISTINCT FROM t.status THEN
    PERFORM private.task_audit(p_task_id,CASE WHEN v.status='completed' THEN 'task_completed' WHEN t.status='completed' THEN 'task_reopened' ELSE 'task_status_changed' END,jsonb_build_object('status',t.status),jsonb_build_object('status',v.status));
  END IF;
  IF v.priority IS DISTINCT FROM t.priority THEN PERFORM private.task_audit(p_task_id,'task_priority_changed',jsonb_build_object('priority',t.priority),jsonb_build_object('priority',v.priority)); END IF;
  IF v.start_date IS DISTINCT FROM t.start_date OR v.due_date IS DISTINCT FROM t.due_date THEN PERFORM private.task_audit(p_task_id,'task_dates_changed',jsonb_build_object('start_date',t.start_date,'due_date',t.due_date),jsonb_build_object('start_date',v.start_date,'due_date',v.due_date)); END IF;
  IF v.estimated_minutes IS DISTINCT FROM t.estimated_minutes THEN PERFORM private.task_audit(p_task_id,'task_estimate_changed',jsonb_build_object('estimated_minutes',t.estimated_minutes),jsonb_build_object('estimated_minutes',v.estimated_minutes)); END IF;
  IF v.section_id IS DISTINCT FROM t.section_id THEN PERFORM private.task_audit(p_task_id,'task_section_changed',jsonb_build_object('section_id',t.section_id),jsonb_build_object('section_id',v.section_id)); END IF;
  RETURN jsonb_build_object('task_id',p_task_id);
END; $$;
REVOKE ALL ON FUNCTION public.update_task_patch(uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.update_task_patch(uuid,jsonb) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.update_task(p_task_id uuid,p_title text,p_description text DEFAULT NULL,p_section_id uuid DEFAULT NULL,p_status public.task_status DEFAULT NULL,p_priority public.task_priority DEFAULT NULL,p_start_date date DEFAULT NULL,p_due_date date DEFAULT NULL,p_estimated_minutes bigint DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  RETURN public.update_task_patch(p_task_id,jsonb_strip_nulls(jsonb_build_object('title',nullif(btrim(p_title),''),'description',p_description,'sectionId',p_section_id,'status',p_status,'priority',p_priority,'startDate',p_start_date,'dueDate',p_due_date,'estimatedMinutes',p_estimated_minutes)));
END; $$;