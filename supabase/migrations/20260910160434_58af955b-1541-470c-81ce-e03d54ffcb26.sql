ALTER TABLE public.sync_jobs
  ADD COLUMN IF NOT EXISTS trigger text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS processing_started_at timestamptz,
  ADD COLUMN IF NOT EXISTS target_external_ids text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS attempts integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS next_attempt_at timestamptz NOT NULL DEFAULT now();

DO $$ BEGIN
  ALTER TABLE public.sync_jobs
    ADD CONSTRAINT sync_jobs_trigger_check CHECK (trigger IN ('manual','scheduled','webhook'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS sync_jobs_queue_idx
  ON public.sync_jobs (integration_connection_id, status, next_attempt_at);

-- Queue a job. Service-role path used by the webhook receiver and schedulers.
CREATE OR REPLACE FUNCTION public.service_enqueue_sync_job(
  p_connection_id uuid,
  p_trigger text,
  p_target_ids text[] DEFAULT '{}',
  p_membership_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  conn public.integration_connections;
  v_id uuid;
BEGIN
  SELECT * INTO conn FROM public.integration_connections
    WHERE id = p_connection_id AND deleted_at IS NULL;
  IF conn.id IS NULL THEN RAISE EXCEPTION 'Integration connection not found'; END IF;
  IF p_trigger NOT IN ('manual','scheduled','webhook') THEN
    RAISE EXCEPTION 'Unknown sync trigger';
  END IF;

  INSERT INTO public.sync_jobs (organization_id, workspace_id, integration_connection_id,
    direction, status, trigger, target_external_ids, triggered_by_membership_id)
  VALUES (conn.organization_id, conn.workspace_id, p_connection_id, 'pull', 'queued',
    p_trigger, COALESCE(p_target_ids, '{}'), p_membership_id)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('id', v_id);
END; $$;

REVOKE ALL ON FUNCTION public.service_enqueue_sync_job(uuid, text, text[], uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_enqueue_sync_job(uuid, text, text[], uuid) TO service_role;

-- Owner/Admin manual enqueue from the app.
CREATE OR REPLACE FUNCTION public.enqueue_sync_job(p_connection_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  conn public.integration_connections;
  v_id uuid;
BEGIN
  conn := private.require_integration_admin(p_connection_id);
  IF conn.status = 'disconnected' THEN
    RAISE EXCEPTION 'Connection is not active';
  END IF;

  SELECT id INTO v_id FROM public.sync_jobs
    WHERE integration_connection_id = p_connection_id AND status = 'queued'
    LIMIT 1;
  IF v_id IS NOT NULL THEN
    RETURN jsonb_build_object('id', v_id, 'already_queued', true);
  END IF;

  INSERT INTO public.sync_jobs (organization_id, workspace_id, integration_connection_id,
    direction, status, trigger, triggered_by_membership_id)
  VALUES (conn.organization_id, conn.workspace_id, p_connection_id, 'pull', 'queued', 'manual',
    private.current_membership_id(conn.organization_id))
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('id', v_id, 'already_queued', false);
END; $$;

REVOKE ALL ON FUNCTION public.enqueue_sync_job(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.enqueue_sync_job(uuid) TO authenticated;

-- Reset jobs abandoned by a crashed worker.
CREATE OR REPLACE FUNCTION public.service_requeue_stale_sync_jobs(p_max_age interval DEFAULT interval '10 minutes')
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_count integer;
BEGIN
  UPDATE public.sync_jobs
     SET status = 'queued', processing_started_at = NULL, next_attempt_at = now(),
         error_message = 'Recovered after an interrupted run', updated_at = now()
   WHERE status = 'running'
     AND processing_started_at IS NOT NULL
     AND processing_started_at < now() - p_max_age;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END; $$;

REVOKE ALL ON FUNCTION public.service_requeue_stale_sync_jobs(interval) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_requeue_stale_sync_jobs(interval) TO service_role;

-- Claim jobs: oldest first, at most one per connection, never one whose
-- connection already has a running job.
CREATE OR REPLACE FUNCTION public.service_claim_sync_jobs(p_limit integer DEFAULT 5)
RETURNS TABLE (
  id uuid,
  integration_connection_id uuid,
  organization_id uuid,
  workspace_id uuid,
  trigger text,
  target_external_ids text[],
  attempts integer,
  triggered_by_membership_id uuid
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY
  WITH candidates AS (
    SELECT DISTINCT ON (j.integration_connection_id) j.id
      FROM public.sync_jobs j
      JOIN public.integration_connections c ON c.id = j.integration_connection_id
     WHERE j.status = 'queued'
       AND j.next_attempt_at <= now()
       AND c.deleted_at IS NULL
       AND c.status <> 'disconnected'
       AND NOT EXISTS (
         SELECT 1 FROM public.sync_jobs r
          WHERE r.integration_connection_id = j.integration_connection_id
            AND r.status = 'running'
       )
     ORDER BY j.integration_connection_id, j.created_at
  ),
  picked AS (
    SELECT j.id FROM public.sync_jobs j
      JOIN candidates ca ON ca.id = j.id
     ORDER BY j.created_at
     LIMIT GREATEST(COALESCE(p_limit, 5), 1)
     FOR UPDATE OF j SKIP LOCKED
  )
  UPDATE public.sync_jobs j
     SET status = 'running', processing_started_at = now(), started_at = now(),
         attempts = j.attempts + 1, updated_at = now()
    FROM picked
   WHERE j.id = picked.id
  RETURNING j.id, j.integration_connection_id, j.organization_id, j.workspace_id,
            j.trigger, j.target_external_ids, j.attempts, j.triggered_by_membership_id;
END; $$;

REVOKE ALL ON FUNCTION public.service_claim_sync_jobs(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_claim_sync_jobs(integer) TO service_role;

-- Rate-limit backoff: put the job back rather than failing it.
CREATE OR REPLACE FUNCTION public.service_requeue_sync_job(
  p_job_id uuid,
  p_delay_seconds integer DEFAULT 60,
  p_reason text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.sync_jobs
     SET status = 'queued', processing_started_at = NULL,
         next_attempt_at = now() + make_interval(secs => GREATEST(COALESCE(p_delay_seconds, 60), 1)),
         error_message = p_reason, updated_at = now()
   WHERE id = p_job_id;
  RETURN jsonb_build_object('id', p_job_id);
END; $$;

REVOKE ALL ON FUNCTION public.service_requeue_sync_job(uuid, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_requeue_sync_job(uuid, integer, text) TO service_role;

-- Live job status for the Integrations page.
ALTER TABLE public.sync_jobs REPLICA IDENTITY FULL;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.sync_jobs;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;