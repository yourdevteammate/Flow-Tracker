DO $migration$
DECLARE
  v_org uuid := 'e540d05d-a557-4241-b6c0-cc3235f0925d';
  v_target uuid := '54860e6a-bf84-47ed-b86b-40d3fbdb2e03';
  v_alice uuid := '33b18294-8927-48cb-955e-8c0c3679f6ea';
  v_old public.org_role;
  v_others jsonb;
BEGIN
  PERFORM 1 FROM public.organizations WHERE id = v_org FOR UPDATE;
  PERFORM 1 FROM public.organization_memberships WHERE organization_id = v_org FOR UPDATE;
  IF NOT EXISTS (
    SELECT 1 FROM public.organization_memberships m JOIN public.profiles p ON p.id=m.user_id
    WHERE m.id=v_target AND m.organization_id=v_org AND m.status='active'
      AND lower(p.email)='tech@youraiteammates.com'
  ) THEN RAISE EXCEPTION 'Expected active testing membership not found'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.organization_memberships m JOIN public.profiles p ON p.id=m.user_id
    WHERE m.id=v_alice AND m.organization_id=v_org AND m.status='active' AND m.role='owner'
      AND lower(p.email)='alice@youraiteammates.com'
  ) THEN RAISE EXCEPTION 'Alice must remain an active Owner'; END IF;
  SELECT jsonb_agg(to_jsonb(m) ORDER BY m.id) INTO v_others
    FROM public.organization_memberships m WHERE m.organization_id=v_org AND m.id<>v_target;
  SELECT role INTO v_old FROM public.organization_memberships WHERE id=v_target;
  IF v_old<>'owner' THEN
    PERFORM set_config('app.membership_role_change','on',true);
    UPDATE public.organization_memberships SET role='owner' WHERE id=v_target;
    PERFORM set_config('app.membership_role_change','off',true);
    INSERT INTO public.audit_logs (organization_id,workspace_id,actor_membership_id,entity_type,entity_id,action,old_values,new_values,metadata)
    VALUES (v_org,NULL,NULL,'organization_membership',v_target,'member_role_changed',
      jsonb_build_object('role',v_old),jsonb_build_object('role','owner'),
      jsonb_build_object('reason','User-requested additional Owner access for testing','source','migration'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.organization_memberships WHERE id=v_target AND role='owner' AND status='active') THEN
    RAISE EXCEPTION 'Testing account promotion failed';
  END IF;
  IF v_others IS DISTINCT FROM (SELECT jsonb_agg(to_jsonb(m) ORDER BY m.id) FROM public.organization_memberships m WHERE m.organization_id=v_org AND m.id<>v_target) THEN
    RAISE EXCEPTION 'Other memberships must remain unchanged';
  END IF;
END;
$migration$;