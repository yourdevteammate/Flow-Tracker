-- Rollback-only regression checks. Run with the SQL editor's administrative role.
-- Uses an existing owner/task plus a temporary project; nothing is retained.
DO $$
DECLARE
  f record;
  b public.tasks%rowtype;
  a public.tasks%rowtype;
  first_id uuid;
  second_id uuid;
  other_project uuid;
  saved public.time_entries%rowtype;
  cnt int;
BEGIN
  SELECT t.id task_id,t.project_id,t.workspace_id,m.id membership_id,m.user_id,
         s.id section_id,w.id other_workspace_id INTO f
  FROM public.tasks t
  JOIN public.organization_memberships m ON m.organization_id=t.organization_id AND m.role='owner' AND m.status='active'
  JOIN public.project_sections s ON s.project_id=t.project_id AND s.deleted_at IS NULL
  JOIN public.workspaces w ON w.organization_id=t.organization_id AND w.id<>t.workspace_id AND w.deleted_at IS NULL
  WHERE t.deleted_at IS NULL ORDER BY t.created_at LIMIT 1;
  IF f IS NULL THEN RAISE EXCEPTION 'No eligible task for regression'; END IF;
  BEGIN
    PERFORM set_config('request.jwt.claim.sub',f.user_id::text,true);
    PERFORM set_config('role','authenticated',true);
    PERFORM public.update_task_patch(f.task_id,jsonb_build_object(
      'description','Regression description','sectionId',f.section_id,
      'startDate','2026-12-01','dueDate','2026-12-04','estimatedMinutes',120));
    SELECT * INTO b FROM public.tasks WHERE id=f.task_id;
    PERFORM public.update_task(f.task_id,'Regression rename');
    SELECT * INTO a FROM public.tasks WHERE id=f.task_id;
    IF a.title<>'Regression rename'
       OR a.description IS DISTINCT FROM b.description OR a.section_id IS DISTINCT FROM b.section_id
       OR a.start_date IS DISTINCT FROM b.start_date OR a.due_date IS DISTINCT FROM b.due_date
       OR a.estimated_minutes IS DISTINCT FROM b.estimated_minutes
    THEN RAISE EXCEPTION 'Rename metadata preservation failed'; END IF;
    PERFORM public.update_task_patch(f.task_id,
      '{"description":null,"sectionId":null,"startDate":null,"dueDate":null,"estimatedMinutes":null}'::jsonb);
    SELECT * INTO a FROM public.tasks WHERE id=f.task_id;
    IF a.description IS NOT NULL OR a.section_id IS NOT NULL OR a.start_date IS NOT NULL
       OR a.due_date IS NOT NULL OR a.estimated_minutes IS NOT NULL
    THEN RAISE EXCEPTION 'Explicit clearing failed'; END IF;
    other_project:=(public.create_project(f.other_workspace_id,'Rollback-only timer test')->>'project_id')::uuid;
    first_id:=(public.start_timer(f.workspace_id,f.project_id,f.task_id,'Rollback timer regression')->>'id')::uuid;
    UPDATE public.active_timers SET started_at=now()-interval '60 seconds' WHERE id=first_id;
    second_id:=(public.start_timer(f.other_workspace_id,other_project,null,'Rollback switched timer')->>'id')::uuid;
    SELECT count(*) INTO cnt FROM public.active_timers WHERE organization_membership_id=f.membership_id;
    IF cnt<>1 OR NOT EXISTS(SELECT 1 FROM public.active_timers WHERE id=second_id AND workspace_id=f.other_workspace_id)
    THEN RAISE EXCEPTION 'Company-wide timer switch failed'; END IF;
    SELECT * INTO saved FROM public.time_entries WHERE organization_membership_id=f.membership_id
      AND description='Rollback timer regression' ORDER BY created_at DESC LIMIT 1;
    IF saved.id IS NULL OR saved.duration_seconds<>60 OR saved.workspace_id<>f.workspace_id OR saved.task_id<>f.task_id
    THEN RAISE EXCEPTION 'Previous tracked time was not preserved'; END IF;
    BEGIN
      INSERT INTO public.active_timers(organization_id,workspace_id,organization_membership_id,project_id,started_at)
      SELECT organization_id,f.workspace_id,f.membership_id,f.project_id,now() FROM public.active_timers WHERE id=second_id;
      RAISE EXCEPTION 'Duplicate timer was allowed';
    EXCEPTION WHEN unique_violation THEN NULL; END;
    BEGIN
      PERFORM public.start_timer(f.other_workspace_id,f.project_id,f.task_id,'Invalid cross-workspace target');
      RAISE EXCEPTION 'Cross-workspace target was allowed';
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
    IF NOT EXISTS(SELECT 1 FROM public.active_timers WHERE id=second_id)
    THEN RAISE EXCEPTION 'Failed switch removed previous timer'; END IF;
    RAISE EXCEPTION USING errcode='PT001',message='Rollback successful regression changes';
  EXCEPTION WHEN SQLSTATE 'PT001' THEN NULL;
  END;
END; $$;