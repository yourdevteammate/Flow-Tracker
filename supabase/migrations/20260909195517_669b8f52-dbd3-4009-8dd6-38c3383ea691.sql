-- Stage 15: service-role-only entry points used by server functions and the
-- OAuth callback. Signed-in users keep using the Stage 14 RPCs; these exist
-- because the OAuth callback and the scheduled sync run without auth.uid().

CREATE OR REPLACE FUNCTION public.service_connect_integration(
  p_organization_id uuid,
  p_workspace_id uuid,
  p_provider text,
  p_membership_id uuid,
  p_config jsonb DEFAULT '{}'::jsonb,
  p_credentials jsonb DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid;
  v_provider text := lower(trim(p_provider));
  v_secret uuid;
  v_existing uuid;
BEGIN
  IF v_provider = '' THEN RAISE EXCEPTION 'Provider is required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.workspaces
                  WHERE id = p_workspace_id AND organization_id = p_organization_id
                    AND deleted_at IS NULL) THEN
    RAISE EXCEPTION 'Workspace does not belong to organization';
  END IF;

  SELECT id INTO v_id FROM public.integration_connections
   WHERE organization_id = p_organization_id AND workspace_id = p_workspace_id
     AND provider = v_provider AND deleted_at IS NULL
   ORDER BY created_at DESC LIMIT 1;

  IF v_id IS NULL THEN
    INSERT INTO public.integration_connections (
      organization_id, workspace_id, provider, status, config,
      connected_by_membership_id, connected_at
    ) VALUES (
      p_organization_id, p_workspace_id, v_provider, 'connected',
      coalesce(p_config, '{}'::jsonb), p_membership_id, now()
    ) RETURNING id INTO v_id;
  ELSE
    UPDATE public.integration_connections
       SET status = 'connected',
           config = coalesce(config, '{}'::jsonb) || coalesce(p_config, '{}'::jsonb),
           connected_by_membership_id = coalesce(p_membership_id, connected_by_membership_id),
           connected_at = now(),
           updated_at = now()
     WHERE id = v_id;
  END IF;

  IF p_credentials IS NOT NULL AND p_credentials <> '{}'::jsonb THEN
    SELECT vault_secret_id INTO v_existing
      FROM private.integration_credentials WHERE integration_connection_id = v_id;
    IF v_existing IS NULL THEN
      v_secret := vault.create_secret(
        p_credentials::text,
        'integration_' || v_id::text,
        'Integration credentials for connection ' || v_id::text
      );
      INSERT INTO private.integration_credentials (integration_connection_id, organization_id, vault_secret_id)
      VALUES (v_id, p_organization_id, v_secret);
    ELSE
      PERFORM vault.update_secret(v_existing, p_credentials::text);
      UPDATE private.integration_credentials SET updated_at = now()
       WHERE integration_connection_id = v_id;
    END IF;
  END IF;

  INSERT INTO public.audit_logs (organization_id, workspace_id, actor_membership_id,
    entity_type, entity_id, action, new_values)
  VALUES (p_organization_id, p_workspace_id, p_membership_id,
    'integration_connection', v_id, 'connected', jsonb_build_object('provider', v_provider));

  RETURN jsonb_build_object('id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.service_read_integration_credentials(p_connection_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_secret uuid;
  v_value text;
BEGIN
  SELECT vault_secret_id INTO v_secret
    FROM private.integration_credentials WHERE integration_connection_id = p_connection_id;
  IF v_secret IS NULL THEN RETURN NULL; END IF;
  SELECT decrypted_secret INTO v_value FROM vault.decrypted_secrets WHERE id = v_secret;
  IF v_value IS NULL THEN RETURN NULL; END IF;
  RETURN v_value::jsonb;
END;
$$;

CREATE OR REPLACE FUNCTION public.service_write_integration_credentials(
  p_connection_id uuid,
  p_credentials jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_existing uuid;
  v_org uuid;
  v_secret uuid;
BEGIN
  SELECT organization_id INTO v_org FROM public.integration_connections WHERE id = p_connection_id;
  IF v_org IS NULL THEN RAISE EXCEPTION 'Integration connection not found'; END IF;

  SELECT vault_secret_id INTO v_existing
    FROM private.integration_credentials WHERE integration_connection_id = p_connection_id;
  IF v_existing IS NULL THEN
    v_secret := vault.create_secret(
      p_credentials::text,
      'integration_' || p_connection_id::text,
      'Integration credentials for connection ' || p_connection_id::text
    );
    INSERT INTO private.integration_credentials (integration_connection_id, organization_id, vault_secret_id)
    VALUES (p_connection_id, v_org, v_secret);
  ELSE
    PERFORM vault.update_secret(v_existing, p_credentials::text);
    UPDATE private.integration_credentials SET updated_at = now()
     WHERE integration_connection_id = p_connection_id;
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.service_set_connection_state(
  p_connection_id uuid,
  p_status text DEFAULT NULL,
  p_config jsonb DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_status IS NOT NULL AND p_status NOT IN ('connected','disconnected','error','expired','not_connected') THEN
    RAISE EXCEPTION 'Invalid connection status';
  END IF;
  UPDATE public.integration_connections
     SET status = coalesce(p_status::public.integration_status, status),
         config = CASE WHEN p_config IS NULL THEN config
                       ELSE coalesce(config, '{}'::jsonb) || p_config END,
         updated_at = now()
   WHERE id = p_connection_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.service_start_sync_job(
  p_connection_id uuid,
  p_direction text,
  p_membership_id uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  conn public.integration_connections;
  v_id uuid;
BEGIN
  SELECT * INTO conn FROM public.integration_connections WHERE id = p_connection_id;
  IF conn.id IS NULL THEN RAISE EXCEPTION 'Integration connection not found'; END IF;
  IF p_direction NOT IN ('pull','push') THEN RAISE EXCEPTION 'Direction must be pull or push'; END IF;

  INSERT INTO public.sync_jobs (organization_id, workspace_id, integration_connection_id,
    direction, status, triggered_by_membership_id)
  VALUES (conn.organization_id, conn.workspace_id, p_connection_id, p_direction, 'running', p_membership_id)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.service_record_sync_progress(
  p_job_id uuid,
  p_items_processed integer DEFAULT 0,
  p_items_failed integer DEFAULT 0,
  p_error_message text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  UPDATE public.sync_jobs
     SET items_processed = items_processed + greatest(coalesce(p_items_processed,0),0),
         items_failed = items_failed + greatest(coalesce(p_items_failed,0),0),
         error_message = coalesce(p_error_message, error_message),
         updated_at = now()
   WHERE id = p_job_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.service_complete_sync_job(
  p_job_id uuid,
  p_status text,
  p_error_message text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_conn uuid;
BEGIN
  IF p_status NOT IN ('succeeded','failed','partial') THEN
    RAISE EXCEPTION 'Invalid job status';
  END IF;
  SELECT integration_connection_id INTO v_conn FROM public.sync_jobs WHERE id = p_job_id;
  IF v_conn IS NULL THEN RAISE EXCEPTION 'Sync job not found'; END IF;

  UPDATE public.sync_jobs
     SET status = p_status, completed_at = now(),
         error_message = coalesce(p_error_message, error_message), updated_at = now()
   WHERE id = p_job_id;

  UPDATE public.integration_connections
     SET last_synced_at = now(),
         status = CASE WHEN p_status = 'failed' THEN 'error'::public.integration_status ELSE status END,
         updated_at = now()
   WHERE id = v_conn;

  RETURN jsonb_build_object('ok', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.service_upsert_external_mapping(
  p_connection_id uuid,
  p_entity_type text,
  p_internal_entity_id uuid,
  p_external_id text,
  p_external_url text DEFAULT NULL,
  p_sync_hash text DEFAULT NULL,
  p_external_parent_id text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  conn public.integration_connections;
  v_id uuid;
  v_org uuid;
  v_source public.source_type;
BEGIN
  SELECT * INTO conn FROM public.integration_connections WHERE id = p_connection_id;
  IF conn.id IS NULL THEN RAISE EXCEPTION 'Integration connection not found'; END IF;
  IF p_entity_type NOT IN ('project','task') THEN RAISE EXCEPTION 'Entity type must be project or task'; END IF;
  IF coalesce(trim(p_external_id), '') = '' THEN RAISE EXCEPTION 'External id is required'; END IF;

  IF p_entity_type = 'project' THEN
    SELECT organization_id INTO v_org FROM public.projects WHERE id = p_internal_entity_id;
  ELSE
    SELECT organization_id INTO v_org FROM public.tasks WHERE id = p_internal_entity_id;
  END IF;
  IF v_org IS NULL OR v_org <> conn.organization_id THEN
    RAISE EXCEPTION 'Entity does not belong to this connection''s organization';
  END IF;

  IF conn.provider = ANY (enum_range(NULL::public.source_type)::text[]) THEN
    v_source := conn.provider::public.source_type;
  ELSE
    v_source := 'other'::public.source_type;
  END IF;

  INSERT INTO public.external_entity_mappings (
    organization_id, integration_connection_id, entity_type, internal_entity_id,
    external_id, external_parent_id, external_url, sync_hash, last_synced_at
  ) VALUES (
    conn.organization_id, p_connection_id, p_entity_type, p_internal_entity_id,
    trim(p_external_id), p_external_parent_id, p_external_url, p_sync_hash, now()
  )
  ON CONFLICT (integration_connection_id, entity_type, external_id)
  DO UPDATE SET internal_entity_id = EXCLUDED.internal_entity_id,
                external_parent_id = EXCLUDED.external_parent_id,
                external_url = EXCLUDED.external_url,
                sync_hash = EXCLUDED.sync_hash,
                last_synced_at = now(),
                updated_at = now()
  RETURNING id INTO v_id;

  IF p_entity_type = 'project' THEN
    UPDATE public.projects
       SET source_type = v_source, external_id = trim(p_external_id),
           external_url = p_external_url, integration_connection_id = p_connection_id,
           updated_at = now()
     WHERE id = p_internal_entity_id;
  ELSE
    UPDATE public.tasks
       SET source_type = v_source, external_id = trim(p_external_id),
           external_url = p_external_url, integration_connection_id = p_connection_id,
           updated_at = now()
     WHERE id = p_internal_entity_id;
  END IF;

  RETURN jsonb_build_object('id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.service_record_sync_conflict(
  p_connection_id uuid,
  p_job_id uuid,
  p_entity_type text,
  p_internal_entity_id uuid,
  p_external_id text,
  p_local jsonb,
  p_remote jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  conn public.integration_connections;
  v_id uuid;
BEGIN
  SELECT * INTO conn FROM public.integration_connections WHERE id = p_connection_id;
  IF conn.id IS NULL THEN RAISE EXCEPTION 'Integration connection not found'; END IF;
  IF p_entity_type NOT IN ('project','task') THEN RAISE EXCEPTION 'Entity type must be project or task'; END IF;

  INSERT INTO public.sync_conflicts (organization_id, integration_connection_id, sync_job_id,
    entity_type, internal_entity_id, external_id, local_snapshot, remote_snapshot)
  VALUES (conn.organization_id, p_connection_id, p_job_id, p_entity_type, p_internal_entity_id,
    trim(p_external_id), coalesce(p_local,'{}'::jsonb), coalesce(p_remote,'{}'::jsonb))
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('id', v_id);
END;
$$;

-- Backend identity only: no anon, no signed-in users.
DO $$
DECLARE fn text;
BEGIN
  FOR fn IN
    SELECT format('%I.%I(%s)', n.nspname, p.proname, pg_get_function_identity_arguments(p.oid))
      FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname LIKE 'service\_%'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn);
  END LOOP;
END $$;