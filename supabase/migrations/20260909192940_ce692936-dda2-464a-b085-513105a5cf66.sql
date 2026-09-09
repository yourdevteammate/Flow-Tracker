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
  v_source public.source_type;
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

  -- Providers without a dedicated source label fall back to 'other'.
  IF conn.provider = ANY (enum_range(NULL::public.source_type)::text[]) THEN
    v_source := conn.provider::public.source_type;
  ELSE
    v_source := 'other'::public.source_type;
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
       SET source_type = v_source,
           external_id = trim(p_external_id),
           external_url = p_external_url,
           integration_connection_id = p_connection_id,
           updated_at = now()
     WHERE id = p_internal_entity_id;
  ELSE
    UPDATE public.tasks
       SET source_type = v_source,
           external_id = trim(p_external_id),
           external_url = p_external_url,
           integration_connection_id = p_connection_id,
           updated_at = now()
     WHERE id = p_internal_entity_id;
  END IF;

  RETURN jsonb_build_object('id', v_id);
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_external_mapping(uuid, text, uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_external_mapping(uuid, text, uuid, text, text, text) TO authenticated;