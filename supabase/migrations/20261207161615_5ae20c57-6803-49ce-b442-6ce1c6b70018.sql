DO $$
DECLARE
  source_id constant uuid := '2204dd38-3f73-4b8b-bf01-44d79a97d50d';
  target_id constant uuid := '5d02448d-aa0a-4e35-8283-431b3984a5b0';
  org_id constant uuid := 'e540d05d-a557-4241-b6c0-cc3235f0925d';
  ws_id constant uuid := '5111b920-45a1-4c8a-8ca3-9eb9065955a0';
  connection_id constant uuid := '158fa09c-8dfe-43de-bf55-db2260ecf56b';
  task_ids uuid[];
  task_snapshot jsonb;
  original_seconds bigint;
BEGIN
  -- Prevent a concurrent sync or editor from changing the inspected records.
  LOCK TABLE public.projects, public.tasks, public.project_sections, public.project_members,
    public.project_favorites, public.time_entries, public.active_timers, public.planner_assignments,
    public.expenses, public.invoice_projects, public.revenue_project_shares, public.project_updates,
    public.project_health_overrides, public.integration_connections, public.external_entity_mappings,
    public.sync_jobs IN SHARE ROW EXCLUSIVE MODE;

  IF NOT EXISTS (SELECT 1 FROM public.projects WHERE id=source_id AND name='Digital Courses' AND organization_id=org_id AND workspace_id=ws_id AND deleted_at IS NULL)
     OR NOT EXISTS (SELECT 1 FROM public.projects WHERE id=target_id AND name='Digital Products' AND organization_id=org_id AND workspace_id=ws_id AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Expected same-workspace source and target projects not found';
  END IF;
  IF EXISTS (SELECT 1 FROM public.sync_jobs WHERE integration_connection_id=connection_id AND status::text IN ('pending','queued','running')) THEN
    RAISE EXCEPTION 'Wait for active Asana sync jobs before merging';
  END IF;

  -- These inspected projects have no sections or financial/member records.
  -- Abort rather than silently discarding or conflating any newly added data.
  IF EXISTS (SELECT 1 FROM public.project_sections WHERE project_id=source_id)
    OR EXISTS (SELECT 1 FROM public.project_members WHERE project_id=source_id)
    OR EXISTS (SELECT 1 FROM public.project_favorites WHERE project_id=source_id)
    OR EXISTS (SELECT 1 FROM public.active_timers WHERE project_id=source_id)
    OR EXISTS (SELECT 1 FROM public.planner_assignments WHERE project_id=source_id)
    OR EXISTS (SELECT 1 FROM public.expenses WHERE project_id=source_id)
    OR EXISTS (SELECT 1 FROM public.invoice_projects WHERE project_id=source_id)
    OR EXISTS (SELECT 1 FROM public.revenue_project_shares WHERE project_id=source_id)
    OR EXISTS (SELECT 1 FROM public.project_updates WHERE project_id=source_id)
    OR EXISTS (SELECT 1 FROM public.project_health_overrides WHERE project_id=source_id)
    OR EXISTS (SELECT 1 FROM public.tasks WHERE project_id=source_id AND (parent_task_id IS NOT NULL OR section_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'Source linked records changed; re-inspect before merging';
  END IF;

  SELECT array_agg(id ORDER BY id), jsonb_agg(to_jsonb(t) - 'project_id' - 'updated_at' ORDER BY id)
    INTO task_ids, task_snapshot FROM public.tasks t WHERE project_id IN (source_id,target_id);
  IF cardinality(task_ids) <> 22 THEN RAISE EXCEPTION 'Expected 22 task records'; END IF;
  SELECT coalesce(sum(duration_seconds),0) INTO original_seconds FROM public.time_entries WHERE project_id IN (source_id,target_id);

  UPDATE public.tasks SET project_id=target_id WHERE project_id=source_id AND organization_id=org_id AND workspace_id=ws_id;
  UPDATE public.time_entries SET project_id=target_id WHERE project_id=source_id AND organization_id=org_id AND workspace_id=ws_id;

  UPDATE public.integration_connections SET config=jsonb_set(config,'{projectGids}',
    coalesce((SELECT jsonb_agg(value) FROM jsonb_array_elements(config->'projectGids') value WHERE value #>> '{}' <> '1217826186876147'),'[]'::jsonb))
    WHERE id=connection_id AND organization_id=org_id AND workspace_id=ws_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Expected Asana connection not found'; END IF;

  -- Keep the external mapping on the recovery record, retaining its original identity.
  UPDATE public.external_entity_mappings SET sync_metadata=coalesce(sync_metadata,'{}'::jsonb) ||
    jsonb_build_object('merged_into_project_id',target_id,'merge_reason','Digital Courses merged into Digital Products','merged_at',now())
    WHERE internal_entity_id=source_id AND entity_type='project' AND integration_connection_id=connection_id AND organization_id=org_id;
  UPDATE public.projects SET deleted_at=now() WHERE id=source_id AND organization_id=org_id AND workspace_id=ws_id;

  IF (SELECT array_agg(id ORDER BY id) FROM public.tasks WHERE project_id=target_id) IS DISTINCT FROM task_ids
    OR (SELECT jsonb_agg(to_jsonb(t) - 'project_id' - 'updated_at' ORDER BY id) FROM public.tasks t WHERE project_id=target_id) IS DISTINCT FROM task_snapshot THEN
    RAISE EXCEPTION 'Task preservation verification failed';
  END IF;
  IF (SELECT coalesce(sum(duration_seconds),0) FROM public.time_entries WHERE project_id=target_id) <> original_seconds
    OR EXISTS (SELECT 1 FROM public.tasks WHERE project_id=source_id)
    OR EXISTS (SELECT 1 FROM public.time_entries WHERE project_id=source_id) THEN
    RAISE EXCEPTION 'Time preservation verification failed';
  END IF;
  IF EXISTS (SELECT 1 FROM public.integration_connections c, jsonb_array_elements(c.config->'projectGids') gid WHERE c.id=connection_id AND gid #>> '{}' = '1217826186876147') THEN
    RAISE EXCEPTION 'Duplicate project still selected for Asana import';
  END IF;
END $$;