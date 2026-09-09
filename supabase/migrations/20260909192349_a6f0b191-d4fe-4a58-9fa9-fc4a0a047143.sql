-- ============================================================
-- Stage 14: integration framework / sync engine (provider agnostic)
-- ============================================================

-- ---------- credentials (never readable by any client role) ----------
CREATE TABLE IF NOT EXISTS private.integration_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  integration_connection_id uuid NOT NULL UNIQUE REFERENCES public.integration_connections(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  vault_secret_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
REVOKE ALL ON private.integration_credentials FROM PUBLIC, anon, authenticated;

-- ---------- sync job log ----------
CREATE TABLE IF NOT EXISTS public.sync_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  workspace_id uuid REFERENCES public.workspaces(id) ON DELETE CASCADE,
  integration_connection_id uuid NOT NULL REFERENCES public.integration_connections(id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('pull','push')),
  status text NOT NULL DEFAULT 'running' CHECK (status IN ('queued','running','succeeded','failed','partial')),
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  items_processed integer NOT NULL DEFAULT 0,
  items_failed integer NOT NULL DEFAULT 0,
  error_message text,
  triggered_by_membership_id uuid REFERENCES public.organization_memberships(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.sync_jobs TO authenticated;
GRANT ALL ON public.sync_jobs TO service_role;
ALTER TABLE public.sync_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sync_jobs_select_workspace ON public.sync_jobs;
CREATE POLICY sync_jobs_select_workspace ON public.sync_jobs
  FOR SELECT TO authenticated
  USING (
    private.has_org_role(organization_id, ARRAY['owner','admin'])
    OR (workspace_id IS NOT NULL AND private.can_access_workspace(workspace_id))
  );

CREATE INDEX IF NOT EXISTS sync_jobs_connection_idx
  ON public.sync_jobs (integration_connection_id, started_at DESC);

-- ---------- sync conflicts ----------
CREATE TABLE IF NOT EXISTS public.sync_conflicts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  integration_connection_id uuid NOT NULL REFERENCES public.integration_connections(id) ON DELETE CASCADE,
  sync_job_id uuid REFERENCES public.sync_jobs(id) ON DELETE SET NULL,
  entity_type text NOT NULL CHECK (entity_type IN ('project','task')),
  internal_entity_id uuid,
  external_id text NOT NULL,
  local_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  remote_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  resolution text NOT NULL DEFAULT 'pending' CHECK (resolution IN ('pending','local','remote','ignored')),
  resolved_by_membership_id uuid REFERENCES public.organization_memberships(id) ON DELETE SET NULL,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.sync_conflicts TO authenticated;
GRANT ALL ON public.sync_conflicts TO service_role;
ALTER TABLE public.sync_conflicts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS sync_conflicts_select_owner_admin ON public.sync_conflicts;
CREATE POLICY sync_conflicts_select_owner_admin ON public.sync_conflicts
  FOR SELECT TO authenticated
  USING (private.has_org_role(organization_id, ARRAY['owner','admin']));

CREATE INDEX IF NOT EXISTS sync_conflicts_connection_idx
  ON public.sync_conflicts (integration_connection_id, created_at DESC);

DROP TRIGGER IF EXISTS set_sync_jobs_updated_at ON public.sync_jobs;
CREATE TRIGGER set_sync_jobs_updated_at BEFORE UPDATE ON public.sync_jobs
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS set_sync_conflicts_updated_at ON public.sync_conflicts;
CREATE TRIGGER set_sync_conflicts_updated_at BEFORE UPDATE ON public.sync_conflicts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================
-- helper: owner/admin guard resolving the connection's own org
-- ============================================================
CREATE OR REPLACE FUNCTION private.require_integration_admin(_connection uuid)
RETURNS public.integration_connections
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  conn public.integration_connections;
BEGIN
  SELECT * INTO conn FROM public.integration_connections WHERE id = _connection;
  IF conn.id IS NULL THEN
    RAISE EXCEPTION 'Integration connection not found';
  END IF;
  IF NOT private.has_org_role(conn.organization_id, ARRAY['owner','admin']) THEN
    RAISE EXCEPTION 'Only organization owners and admins can manage integrations';
  END IF;
  RETURN conn;
END;
$$;

-- ============================================================
-- connection management
-- ============================================================
CREATE OR REPLACE FUNCTION public.create_integration_connection(
  p_workspace_id uuid,
  p_provider text,
  p_config jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_org uuid;
  v_membership uuid;
  v_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT organization_id INTO v_org FROM public.workspaces
   WHERE id = p_workspace_id AND deleted_at IS NULL;
  IF v_org IS NULL THEN
    RAISE EXCEPTION 'Workspace not found';
  END IF;

  IF NOT private.has_org_role(v_org, ARRAY['owner','admin']) THEN
    RAISE EXCEPTION 'Only organization owners and admins can connect integrations';
  END IF;

  IF coalesce(trim(p_provider), '') = '' THEN
    RAISE EXCEPTION 'Provider is required';
  END IF;

  v_membership := private.current_membership_id(v_org);

  IF EXISTS (
    SELECT 1 FROM public.integration_connections
     WHERE organization_id = v_org AND workspace_id = p_workspace_id
       AND provider = lower(trim(p_provider)) AND deleted_at IS NULL
       AND status <> 'disconnected'
  ) THEN
    RAISE EXCEPTION 'This provider is already connected for the workspace';
  END IF;

  INSERT INTO public.integration_connections (
    organization_id, workspace_id, provider, status, config,
    connected_by_membership_id, connected_at
  ) VALUES (
    v_org, p_workspace_id, lower(trim(p_provider)), 'connected',
    coalesce(p_config, '{}'::jsonb), v_membership, now()
  ) RETURNING id INTO v_id;

  INSERT INTO public.audit_logs (organization_id, workspace_id, actor_membership_id,
    entity_type, entity_id, action, new_values)
  VALUES (v_org, p_workspace_id, v_membership, 'integration_connection', v_id, 'connected',
    jsonb_build_object('provider', lower(trim(p_provider))));

  RETURN jsonb_build_object('id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.update_integration_config(
  p_connection_id uuid,
  p_config jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  conn public.integration_connections;
BEGIN
  conn := private.require_integration_admin(p_connection_id);

  UPDATE public.integration_connections
     SET config = coalesce(p_config, '{}'::jsonb), updated_at = now()
   WHERE id = p_connection_id;

  INSERT INTO public.audit_logs (organization_id, workspace_id, actor_membership_id,
    entity_type, entity_id, action, new_values)
  VALUES (conn.organization_id, conn.workspace_id,
    private.current_membership_id(conn.organization_id),
    'integration_connection', p_connection_id, 'config_updated', coalesce(p_config, '{}'::jsonb));

  RETURN jsonb_build_object('id', p_connection_id);
END;
$$;

-- Credentials go into Supabase Vault. Only the secret id is stored, in the
-- private schema, which no client role can read. No RPC ever returns a value.
CREATE OR REPLACE FUNCTION public.set_integration_credentials(
  p_connection_id uuid,
  p_credentials jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  conn public.integration_connections;
  v_existing uuid;
  v_secret uuid;
BEGIN
  conn := private.require_integration_admin(p_connection_id);
  IF p_credentials IS NULL OR p_credentials = '{}'::jsonb THEN
    RAISE EXCEPTION 'Credentials payload is required';
  END IF;

  SELECT vault_secret_id INTO v_existing
    FROM private.integration_credentials WHERE integration_connection_id = p_connection_id;

  IF v_existing IS NULL THEN
    v_secret := vault.create_secret(
      p_credentials::text,
      'integration_' || p_connection_id::text,
      'Integration credentials for connection ' || p_connection_id::text
    );
    INSERT INTO private.integration_credentials (integration_connection_id, organization_id, vault_secret_id)
    VALUES (p_connection_id, conn.organization_id, v_secret);
  ELSE
    PERFORM vault.update_secret(v_existing, p_credentials::text);
    UPDATE private.integration_credentials
       SET updated_at = now() WHERE integration_connection_id = p_connection_id;
  END IF;

  INSERT INTO public.audit_logs (organization_id, workspace_id, actor_membership_id,
    entity_type, entity_id, action)
  VALUES (conn.organization_id, conn.workspace_id,
    private.current_membership_id(conn.organization_id),
    'integration_connection', p_connection_id, 'credentials_updated');

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- Server-side only reader; not granted to any client role.
CREATE OR REPLACE FUNCTION private.read_integration_credentials(_connection uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT s.decrypted_secret::jsonb
    FROM private.integration_credentials c
    JOIN vault.decrypted_secrets s ON s.id = c.vault_secret_id
   WHERE c.integration_connection_id = _connection;
$$;

CREATE OR REPLACE FUNCTION public.disconnect_integration(p_connection_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  conn public.integration_connections;
  v_secret uuid;
  v_projects integer := 0;
  v_tasks integer := 0;
BEGIN
  conn := private.require_integration_admin(p_connection_id);

  -- Previously synced work stays: it simply becomes native and editable.
  WITH updated AS (
    UPDATE public.projects
       SET source_type = 'internal', integration_connection_id = NULL, updated_at = now()
     WHERE integration_connection_id = p_connection_id
     RETURNING 1
  ) SELECT count(*) INTO v_projects FROM updated;

  WITH updated AS (
    UPDATE public.tasks
       SET source_type = 'internal', integration_connection_id = NULL, updated_at = now()
     WHERE integration_connection_id = p_connection_id
     RETURNING 1
  ) SELECT count(*) INTO v_tasks FROM updated;

  SELECT vault_secret_id INTO v_secret
    FROM private.integration_credentials WHERE integration_connection_id = p_connection_id;
  IF v_secret IS NOT NULL THEN
    DELETE FROM vault.secrets WHERE id = v_secret;
    DELETE FROM private.integration_credentials WHERE integration_connection_id = p_connection_id;
  END IF;

  UPDATE public.integration_connections
     SET status = 'disconnected', updated_at = now()
   WHERE id = p_connection_id;

  INSERT INTO public.audit_logs (organization_id, workspace_id, actor_membership_id,
    entity_type, entity_id, action, new_values)
  VALUES (conn.organization_id, conn.workspace_id,
    private.current_membership_id(conn.organization_id),
    'integration_connection', p_connection_id, 'disconnected',
    jsonb_build_object('projects_released', v_projects, 'tasks_released', v_tasks));

  RETURN jsonb_build_object('projects_released', v_projects, 'tasks_released', v_tasks);
END;
$$;

-- ============================================================
-- sync jobs
-- ============================================================
CREATE OR REPLACE FUNCTION public.start_sync_job(
  p_connection_id uuid,
  p_direction text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  conn public.integration_connections;
  v_id uuid;
BEGIN
  conn := private.require_integration_admin(p_connection_id);
  IF p_direction NOT IN ('pull','push') THEN
    RAISE EXCEPTION 'Direction must be pull or push';
  END IF;
  IF conn.status <> 'connected' THEN
    RAISE EXCEPTION 'Connection is not active';
  END IF;

  INSERT INTO public.sync_jobs (organization_id, workspace_id, integration_connection_id,
    direction, status, triggered_by_membership_id)
  VALUES (conn.organization_id, conn.workspace_id, p_connection_id, p_direction, 'running',
    private.current_membership_id(conn.organization_id))
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_sync_progress(
  p_job_id uuid,
  p_items_processed integer DEFAULT 0,
  p_items_failed integer DEFAULT 0,
  p_error_message text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conn uuid;
BEGIN
  SELECT integration_connection_id INTO v_conn FROM public.sync_jobs WHERE id = p_job_id;
  IF v_conn IS NULL THEN
    RAISE EXCEPTION 'Sync job not found';
  END IF;
  PERFORM private.require_integration_admin(v_conn);

  UPDATE public.sync_jobs
     SET items_processed = items_processed + greatest(coalesce(p_items_processed, 0), 0),
         items_failed = items_failed + greatest(coalesce(p_items_failed, 0), 0),
         error_message = coalesce(p_error_message, error_message),
         updated_at = now()
   WHERE id = p_job_id;

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.complete_sync_job(
  p_job_id uuid,
  p_status text,
  p_error_message text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conn uuid;
BEGIN
  IF p_status NOT IN ('succeeded','failed','partial') THEN
    RAISE EXCEPTION 'Invalid job status';
  END IF;

  SELECT integration_connection_id INTO v_conn FROM public.sync_jobs WHERE id = p_job_id;
  IF v_conn IS NULL THEN
    RAISE EXCEPTION 'Sync job not found';
  END IF;
  PERFORM private.require_integration_admin(v_conn);

  UPDATE public.sync_jobs
     SET status = p_status,
         completed_at = now(),
         error_message = coalesce(p_error_message, error_message),
         updated_at = now()
   WHERE id = p_job_id;

  UPDATE public.integration_connections
     SET last_synced_at = now(),
         status = CASE WHEN p_status = 'failed' THEN 'error'::public.integration_status
                       ELSE status END,
         updated_at = now()
   WHERE id = v_conn;

  RETURN jsonb_build_object('ok', true);
END;
$$;

-- ============================================================
-- entity mapping (marks a project/task as synced from a provider)
-- ============================================================
CREATE OR REPLACE FUNCTION public.upsert_external_mapping(
  p_connection_id uuid,
  p_entity_type text,
  p_internal_entity_id uuid,
  p_external_id text,
  p_external_url text DEFAULT NULL,
  p_sync_hash text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  conn public.integration_connections;
  v_id uuid;
  v_org uuid;
BEGIN
  conn := private.require_integration_admin(p_connection_id);
  IF p_entity_type NOT IN ('project','task') THEN
    RAISE EXCEPTION 'Entity type must be project or task';
  END IF;
  IF coalesce(trim(p_external_id), '') = '' THEN
    RAISE EXCEPTION 'External id is required';
  END IF;

  IF p_entity_type = 'project' THEN
    SELECT organization_id INTO v_org FROM public.projects WHERE id = p_internal_entity_id;
  ELSE
    SELECT organization_id INTO v_org FROM public.tasks WHERE id = p_internal_entity_id;
  END IF;
  IF v_org IS NULL OR v_org <> conn.organization_id THEN
    RAISE EXCEPTION 'Entity does not belong to this connection''s organization';
  END IF;

  INSERT INTO public.external_entity_mappings (
    organization_id, integration_connection_id, entity_type, internal_entity_id,
    external_id, external_url, sync_hash, last_synced_at
  ) VALUES (
    conn.organization_id, p_connection_id, p_entity_type, p_internal_entity_id,
    trim(p_external_id), p_external_url, p_sync_hash, now()
  )
  ON CONFLICT (integration_connection_id, entity_type, external_id)
  DO UPDATE SET internal_entity_id = EXCLUDED.internal_entity_id,
                external_url = EXCLUDED.external_url,
                sync_hash = EXCLUDED.sync_hash,
                last_synced_at = now(),
                updated_at = now()
  RETURNING id INTO v_id;

  IF p_entity_type = 'project' THEN
    UPDATE public.projects
       SET source_type = conn.provider::public.source_type,
           external_id = trim(p_external_id),
           external_url = p_external_url,
           integration_connection_id = p_connection_id,
           updated_at = now()
     WHERE id = p_internal_entity_id;
  ELSE
    UPDATE public.tasks
       SET source_type = conn.provider::public.source_type,
           external_id = trim(p_external_id),
           external_url = p_external_url,
           integration_connection_id = p_connection_id,
           updated_at = now()
     WHERE id = p_internal_entity_id;
  END IF;

  RETURN jsonb_build_object('id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_sync_conflict(
  p_connection_id uuid,
  p_job_id uuid,
  p_entity_type text,
  p_internal_entity_id uuid,
  p_external_id text,
  p_local jsonb,
  p_remote jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  conn public.integration_connections;
  v_id uuid;
BEGIN
  conn := private.require_integration_admin(p_connection_id);
  IF p_entity_type NOT IN ('project','task') THEN
    RAISE EXCEPTION 'Entity type must be project or task';
  END IF;

  INSERT INTO public.sync_conflicts (organization_id, integration_connection_id, sync_job_id,
    entity_type, internal_entity_id, external_id, local_snapshot, remote_snapshot)
  VALUES (conn.organization_id, p_connection_id, p_job_id, p_entity_type, p_internal_entity_id,
    trim(p_external_id), coalesce(p_local, '{}'::jsonb), coalesce(p_remote, '{}'::jsonb))
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.resolve_sync_conflict(
  p_conflict_id uuid,
  p_resolution text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conn uuid;
  v_org uuid;
BEGIN
  IF p_resolution NOT IN ('local','remote','ignored') THEN
    RAISE EXCEPTION 'Invalid resolution';
  END IF;

  SELECT integration_connection_id, organization_id INTO v_conn, v_org
    FROM public.sync_conflicts WHERE id = p_conflict_id;
  IF v_conn IS NULL THEN
    RAISE EXCEPTION 'Conflict not found';
  END IF;
  PERFORM private.require_integration_admin(v_conn);

  UPDATE public.sync_conflicts
     SET resolution = p_resolution,
         resolved_by_membership_id = private.current_membership_id(v_org),
         resolved_at = now(),
         updated_at = now()
   WHERE id = p_conflict_id;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION private.require_integration_admin(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.read_integration_credentials(uuid) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.create_integration_connection(uuid, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_integration_config(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_integration_credentials(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.disconnect_integration(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.start_sync_job(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_sync_progress(uuid, integer, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.complete_sync_job(uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.upsert_external_mapping(uuid, text, uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_sync_conflict(uuid, uuid, text, uuid, text, jsonb, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.resolve_sync_conflict(uuid, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.create_integration_connection(uuid, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_integration_config(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_integration_credentials(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.disconnect_integration(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.start_sync_job(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_sync_progress(uuid, integer, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_sync_job(uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_external_mapping(uuid, text, uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_sync_conflict(uuid, uuid, text, uuid, text, jsonb, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_sync_conflict(uuid, text) TO authenticated;