CREATE OR REPLACE FUNCTION public.create_workspace(
  p_organization_id uuid,
  p_name text,
  p_description text DEFAULT NULL,
  p_timezone text DEFAULT NULL,
  p_currency text DEFAULT NULL,
  p_week_start smallint DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_membership public.organization_memberships%ROWTYPE;
  v_org public.organizations%ROWTYPE;
  v_name text;
  v_description text;
  v_timezone text;
  v_currency text;
  v_week_start smallint;
  v_slug_base text;
  v_slug text;
  v_suffix integer := 1;
  v_workspace_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Not authenticated' USING errcode = '42501';
  END IF;

  SELECT * INTO v_membership
  FROM public.organization_memberships
  WHERE organization_id = p_organization_id
    AND user_id = v_uid
    AND status = 'active';

  IF NOT FOUND OR v_membership.role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION 'Only organization owners and admins can create workspaces'
      USING errcode = '42501';
  END IF;

  SELECT * INTO v_org
  FROM public.organizations
  WHERE id = p_organization_id
    AND status = 'active'
    AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Organization not found or inactive';
  END IF;

  v_name := trim(coalesce(p_name, ''));
  IF length(v_name) < 2 OR length(v_name) > 120 THEN
    RAISE EXCEPTION 'Workspace name must be between 2 and 120 characters';
  END IF;

  v_description := nullif(trim(coalesce(p_description, '')), '');
  IF v_description IS NOT NULL AND length(v_description) > 500 THEN
    RAISE EXCEPTION 'Workspace description must be 500 characters or fewer';
  END IF;

  v_timezone := coalesce(nullif(trim(coalesce(p_timezone, '')), ''), v_org.default_timezone, 'UTC');
  IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names t WHERE t.name = v_timezone) THEN
    RAISE EXCEPTION 'Invalid timezone';
  END IF;

  v_currency := upper(coalesce(nullif(trim(coalesce(p_currency, '')), ''), v_org.default_currency, 'USD'));
  IF v_currency !~ '^[A-Z]{3}$' THEN
    RAISE EXCEPTION 'Currency must be a three-letter code';
  END IF;

  v_week_start := coalesce(p_week_start, 1);
  IF v_week_start NOT IN (0, 1) THEN
    RAISE EXCEPTION 'Week start must be Sunday or Monday';
  END IF;

  v_slug_base := lower(regexp_replace(v_name, '[^a-zA-Z0-9]+', '-', 'g'));
  v_slug_base := trim(both '-' from v_slug_base);
  IF v_slug_base = '' THEN
    v_slug_base := 'workspace';
  END IF;
  v_slug := left(v_slug_base, 80);

  WHILE EXISTS (
    SELECT 1 FROM public.workspaces
    WHERE organization_id = p_organization_id AND slug = v_slug
  ) LOOP
    v_suffix := v_suffix + 1;
    v_slug := left(v_slug_base, 72) || '-' || v_suffix::text;
  END LOOP;

  INSERT INTO public.workspaces (
    organization_id, name, slug, description, timezone, currency,
    week_start, status, created_by
  )
  VALUES (
    p_organization_id, v_name, v_slug, v_description, v_timezone, v_currency,
    v_week_start, 'active', v_uid
  )
  RETURNING id INTO v_workspace_id;

  INSERT INTO public.workspace_memberships (
    workspace_id, organization_membership_id, status
  )
  VALUES (v_workspace_id, v_membership.id, 'active')
  ON CONFLICT DO NOTHING;

  INSERT INTO public.audit_logs (
    organization_id, workspace_id, actor_membership_id,
    entity_type, entity_id, action, new_values
  )
  VALUES (
    p_organization_id, v_workspace_id, v_membership.id,
    'workspace', v_workspace_id, 'workspace.created',
    jsonb_build_object(
      'name', v_name,
      'slug', v_slug,
      'timezone', v_timezone,
      'currency', v_currency,
      'week_start', v_week_start
    )
  );

  RETURN jsonb_build_object(
    'workspace_id', v_workspace_id,
    'organization_id', p_organization_id,
    'name', v_name,
    'slug', v_slug
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_workspace(uuid, text, text, text, text, smallint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_workspace(uuid, text, text, text, text, smallint) FROM anon;
GRANT EXECUTE ON FUNCTION public.create_workspace(uuid, text, text, text, text, smallint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_workspace(uuid, text, text, text, text, smallint) TO service_role;