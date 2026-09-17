DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename, policyname FROM pg_policies
    WHERE schemaname='public' AND tablename IN ('expenses','expense_categories','invoices','invoice_items','invoice_projects','invoice_payments')
  LOOP
    EXECUTE format('DROP POLICY %I ON public.%I', r.policyname, r.tablename);
  END LOOP;
END $$;

-- expense_categories
CREATE POLICY expense_categories_select ON public.expense_categories FOR SELECT TO authenticated
  USING (private.has_org_role(organization_id, ARRAY['owner','admin','manager']));
CREATE POLICY expense_categories_insert ON public.expense_categories FOR INSERT TO authenticated
  WITH CHECK (private.has_org_role(organization_id, ARRAY['owner','admin','manager']) AND private.can_access_workspace(workspace_id));
CREATE POLICY expense_categories_update ON public.expense_categories FOR UPDATE TO authenticated
  USING (private.has_org_role(organization_id, ARRAY['owner','admin','manager']))
  WITH CHECK (private.has_org_role(organization_id, ARRAY['owner','admin','manager']) AND private.can_access_workspace(workspace_id));
CREATE POLICY expense_categories_delete ON public.expense_categories FOR DELETE TO authenticated
  USING (private.has_org_role(organization_id, ARRAY['owner','admin','manager']));

-- expenses
CREATE POLICY expenses_select ON public.expenses FOR SELECT TO authenticated
  USING (private.has_org_role(organization_id, ARRAY['owner','admin','manager']));
CREATE POLICY expenses_insert ON public.expenses FOR INSERT TO authenticated
  WITH CHECK (private.has_org_role(organization_id, ARRAY['owner','admin','manager']) AND private.can_access_workspace(workspace_id));
CREATE POLICY expenses_update ON public.expenses FOR UPDATE TO authenticated
  USING (private.has_org_role(organization_id, ARRAY['owner','admin','manager']))
  WITH CHECK (private.has_org_role(organization_id, ARRAY['owner','admin','manager']) AND private.can_access_workspace(workspace_id));
CREATE POLICY expenses_delete ON public.expenses FOR DELETE TO authenticated
  USING (private.has_org_role(organization_id, ARRAY['owner','admin','manager']) AND invoice_id IS NULL);

-- invoices
CREATE POLICY invoices_select ON public.invoices FOR SELECT TO authenticated
  USING (private.has_org_role(organization_id, ARRAY['owner','admin','manager']));
CREATE POLICY invoices_insert ON public.invoices FOR INSERT TO authenticated
  WITH CHECK (private.has_org_role(organization_id, ARRAY['owner','admin','manager']) AND private.can_access_workspace(workspace_id));
CREATE POLICY invoices_update ON public.invoices FOR UPDATE TO authenticated
  USING (private.has_org_role(organization_id, ARRAY['owner','admin','manager']))
  WITH CHECK (private.has_org_role(organization_id, ARRAY['owner','admin','manager']) AND private.can_access_workspace(workspace_id));
CREATE POLICY invoices_delete ON public.invoices FOR DELETE TO authenticated
  USING (private.has_org_role(organization_id, ARRAY['owner','admin','manager']) AND status = 'draft');

-- invoice_items
CREATE POLICY invoice_items_select ON public.invoice_items FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_items.invoice_id AND private.has_org_role(i.organization_id, ARRAY['owner','admin','manager'])));
CREATE POLICY invoice_items_insert ON public.invoice_items FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_items.invoice_id AND private.has_org_role(i.organization_id, ARRAY['owner','admin','manager'])));
CREATE POLICY invoice_items_update ON public.invoice_items FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_items.invoice_id AND private.has_org_role(i.organization_id, ARRAY['owner','admin','manager'])))
  WITH CHECK (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_items.invoice_id AND private.has_org_role(i.organization_id, ARRAY['owner','admin','manager'])));
CREATE POLICY invoice_items_delete ON public.invoice_items FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_items.invoice_id AND private.has_org_role(i.organization_id, ARRAY['owner','admin','manager'])));

-- invoice_projects
CREATE POLICY invoice_projects_select ON public.invoice_projects FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_projects.invoice_id AND private.has_org_role(i.organization_id, ARRAY['owner','admin','manager'])));
CREATE POLICY invoice_projects_insert ON public.invoice_projects FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_projects.invoice_id AND private.has_org_role(i.organization_id, ARRAY['owner','admin','manager'])));
CREATE POLICY invoice_projects_update ON public.invoice_projects FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_projects.invoice_id AND private.has_org_role(i.organization_id, ARRAY['owner','admin','manager'])))
  WITH CHECK (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_projects.invoice_id AND private.has_org_role(i.organization_id, ARRAY['owner','admin','manager'])));
CREATE POLICY invoice_projects_delete ON public.invoice_projects FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_projects.invoice_id AND private.has_org_role(i.organization_id, ARRAY['owner','admin','manager'])));

-- invoice_payments
CREATE POLICY invoice_payments_select ON public.invoice_payments FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_payments.invoice_id AND private.has_org_role(i.organization_id, ARRAY['owner','admin','manager'])));
CREATE POLICY invoice_payments_insert ON public.invoice_payments FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_payments.invoice_id AND private.has_org_role(i.organization_id, ARRAY['owner','admin','manager'])));
CREATE POLICY invoice_payments_update ON public.invoice_payments FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_payments.invoice_id AND private.has_org_role(i.organization_id, ARRAY['owner','admin','manager'])))
  WITH CHECK (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_payments.invoice_id AND private.has_org_role(i.organization_id, ARRAY['owner','admin','manager'])));
CREATE POLICY invoice_payments_delete ON public.invoice_payments FOR DELETE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_payments.invoice_id AND private.has_org_role(i.organization_id, ARRAY['owner','admin','manager'])));