CREATE TABLE public.revenue_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  amount numeric(14,2) NOT NULL,
  currency text NOT NULL DEFAULT 'USD',
  revenue_date date NOT NULL DEFAULT current_date,
  client_id uuid REFERENCES public.clients(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'one_off',
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.revenue_project_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  revenue_entry_id uuid NOT NULL REFERENCES public.revenue_entries(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES public.projects(id) ON DELETE CASCADE,
  percent numeric(7,3) NOT NULL,
  amount numeric(14,2) NOT NULL,
  people_method text NOT NULL DEFAULT 'none',
  period_start date,
  period_end date,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.revenue_person_shares (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_share_id uuid NOT NULL REFERENCES public.revenue_project_shares(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  organization_membership_id uuid NOT NULL REFERENCES public.organization_memberships(id) ON DELETE CASCADE,
  percent numeric(7,3) NOT NULL,
  amount numeric(14,2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.revenue_entries(workspace_id, revenue_date);
CREATE INDEX ON public.revenue_project_shares(revenue_entry_id);
CREATE INDEX ON public.revenue_person_shares(project_share_id);

GRANT SELECT ON public.revenue_entries, public.revenue_project_shares, public.revenue_person_shares TO authenticated;
GRANT ALL ON public.revenue_entries, public.revenue_project_shares, public.revenue_person_shares TO service_role;

ALTER TABLE public.revenue_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.revenue_project_shares ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.revenue_person_shares ENABLE ROW LEVEL SECURITY;

CREATE POLICY revenue_entries_select ON public.revenue_entries FOR SELECT TO authenticated
  USING (private.has_org_role(organization_id, ARRAY['owner','admin','manager']) AND private.can_access_workspace(workspace_id));
CREATE POLICY revenue_project_shares_select ON public.revenue_project_shares FOR SELECT TO authenticated
  USING (private.has_org_role(organization_id, ARRAY['owner','admin','manager']));
CREATE POLICY revenue_person_shares_select ON public.revenue_person_shares FOR SELECT TO authenticated
  USING (private.has_org_role(organization_id, ARRAY['owner','admin','manager']));

CREATE TRIGGER revenue_entries_updated_at BEFORE UPDATE ON public.revenue_entries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- payload: {id?, organization_id, workspace_id, name, description, amount, currency, revenue_date, client_id, source,
--   projects: [{project_id, percent, people_method, period_start, period_end, people: [{membership_id, percent}]}]}
CREATE OR REPLACE FUNCTION public.save_revenue_entry(payload jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_id uuid := nullif(payload->>'id','')::uuid;
  v_org uuid := (payload->>'organization_id')::uuid;
  v_ws uuid := (payload->>'workspace_id')::uuid;
  v_amount numeric := round((payload->>'amount')::numeric, 2);
  v_proj jsonb; v_person jsonb; v_share_id uuid;
  v_total_pct numeric := 0; v_people_pct numeric; v_share_amt numeric; v_alloc numeric := 0;
  v_n int; v_i int := 0; v_method text;
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_org_role(v_org, ARRAY['owner','admin','manager']) OR NOT private.can_access_workspace(v_ws) THEN
    RAISE EXCEPTION 'Not allowed';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM workspaces WHERE id = v_ws AND organization_id = v_org) THEN RAISE EXCEPTION 'Invalid workspace'; END IF;
  IF coalesce(trim(payload->>'name'),'') = '' THEN RAISE EXCEPTION 'Name is required'; END IF;
  IF v_amount IS NULL OR v_amount <= 0 THEN RAISE EXCEPTION 'Amount must be greater than zero'; END IF;
  v_n := jsonb_array_length(coalesce(payload->'projects','[]'::jsonb));
  IF v_n = 0 THEN RAISE EXCEPTION 'Choose at least one project'; END IF;
  SELECT coalesce(sum((p->>'percent')::numeric),0) INTO v_total_pct FROM jsonb_array_elements(payload->'projects') p;
  IF abs(v_total_pct - 100) > 0.01 THEN RAISE EXCEPTION 'Project percentages must add up to 100%%'; END IF;
  IF (payload->>'client_id') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM clients WHERE id = (payload->>'client_id')::uuid AND organization_id = v_org) THEN
    RAISE EXCEPTION 'Invalid client'; END IF;

  IF v_id IS NULL THEN
    INSERT INTO revenue_entries(organization_id, workspace_id, name, description, amount, currency, revenue_date, client_id, source, created_by)
    VALUES (v_org, v_ws, trim(payload->>'name'), coalesce(payload->>'description',''), v_amount, coalesce(payload->>'currency','USD'),
      coalesce((payload->>'revenue_date')::date, current_date), nullif(payload->>'client_id','')::uuid, coalesce(payload->>'source','one_off'), auth.uid())
    RETURNING id INTO v_id;
  ELSE
    UPDATE revenue_entries SET name = trim(payload->>'name'), description = coalesce(payload->>'description',''), amount = v_amount,
      currency = coalesce(payload->>'currency', currency), revenue_date = coalesce((payload->>'revenue_date')::date, revenue_date),
      client_id = nullif(payload->>'client_id','')::uuid, source = coalesce(payload->>'source', source)
    WHERE id = v_id AND organization_id = v_org AND workspace_id = v_ws;
    IF NOT FOUND THEN RAISE EXCEPTION 'Revenue not found'; END IF;
    DELETE FROM revenue_project_shares WHERE revenue_entry_id = v_id;
  END IF;

  FOR v_proj IN SELECT * FROM jsonb_array_elements(payload->'projects') LOOP
    v_i := v_i + 1;
    IF NOT EXISTS (SELECT 1 FROM projects WHERE id = (v_proj->>'project_id')::uuid AND organization_id = v_org AND workspace_id = v_ws) THEN
      RAISE EXCEPTION 'Invalid project'; END IF;
    v_share_amt := CASE WHEN v_i = v_n THEN v_amount - v_alloc ELSE round(v_amount * (v_proj->>'percent')::numeric / 100, 2) END;
    v_alloc := v_alloc + v_share_amt;
    v_method := coalesce(v_proj->>'people_method','none');
    IF v_method NOT IN ('none','fixed','hours') THEN RAISE EXCEPTION 'Invalid people method'; END IF;
    INSERT INTO revenue_project_shares(revenue_entry_id, organization_id, project_id, percent, amount, people_method, period_start, period_end)
    VALUES (v_id, v_org, (v_proj->>'project_id')::uuid, (v_proj->>'percent')::numeric, v_share_amt, v_method,
      nullif(v_proj->>'period_start','')::date, nullif(v_proj->>'period_end','')::date)
    RETURNING id INTO v_share_id;
    IF v_method = 'fixed' THEN
      SELECT coalesce(sum((x->>'percent')::numeric),0) INTO v_people_pct FROM jsonb_array_elements(coalesce(v_proj->'people','[]'::jsonb)) x;
      IF abs(v_people_pct - 100) > 0.01 THEN RAISE EXCEPTION 'People shares must add up to 100%%'; END IF;
      FOR v_person IN SELECT * FROM jsonb_array_elements(v_proj->'people') LOOP
        IF NOT EXISTS (SELECT 1 FROM organization_memberships WHERE id = (v_person->>'membership_id')::uuid AND organization_id = v_org) THEN
          RAISE EXCEPTION 'Invalid person'; END IF;
        INSERT INTO revenue_person_shares(project_share_id, organization_id, organization_membership_id, percent, amount)
        VALUES (v_share_id, v_org, (v_person->>'membership_id')::uuid, (v_person->>'percent')::numeric,
          round(v_share_amt * (v_person->>'percent')::numeric / 100, 2));
      END LOOP;
    END IF;
  END LOOP;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.delete_revenue_entry(p_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_org uuid; v_ws uuid;
BEGIN
  SELECT organization_id, workspace_id INTO v_org, v_ws FROM revenue_entries WHERE id = p_id;
  IF v_org IS NULL THEN RAISE EXCEPTION 'Revenue not found'; END IF;
  IF auth.uid() IS NULL OR NOT private.has_org_role(v_org, ARRAY['owner','admin','manager']) OR NOT private.can_access_workspace(v_ws) THEN
    RAISE EXCEPTION 'Not allowed'; END IF;
  DELETE FROM revenue_entries WHERE id = p_id;
END $$;

REVOKE ALL ON FUNCTION public.save_revenue_entry(jsonb) FROM public, anon;
REVOKE ALL ON FUNCTION public.delete_revenue_entry(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.save_revenue_entry(jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_revenue_entry(uuid) TO authenticated;