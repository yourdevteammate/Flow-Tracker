CREATE TABLE public.integration_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES public.workspaces(id) ON DELETE CASCADE,
 requester_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE DEFAULT auth.uid(),
 integration_name text NOT NULL CHECK (length(btrim(integration_name)) BETWEEN 1 AND 120),
 note text CHECK (note IS NULL OR length(note) <= 2000),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.integration_requests TO authenticated;
GRANT ALL ON public.integration_requests TO service_role;
ALTER TABLE public.integration_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY integration_requests_insert ON public.integration_requests FOR INSERT TO authenticated WITH CHECK (requester_id = auth.uid() AND private.can_access_workspace(workspace_id));
CREATE POLICY integration_requests_select ON public.integration_requests FOR SELECT TO authenticated USING (private.can_access_workspace(workspace_id) AND (requester_id = auth.uid() OR EXISTS (SELECT 1 FROM public.workspaces w WHERE w.id = workspace_id AND private.has_org_role(w.organization_id, ARRAY['owner','manager']))));
CREATE INDEX integration_requests_workspace_created_idx ON public.integration_requests(workspace_id, created_at DESC);
CREATE FUNCTION public.integration_request_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
CREATE TRIGGER integration_request_updated_at BEFORE UPDATE ON public.integration_requests FOR EACH ROW EXECUTE FUNCTION public.integration_request_updated_at();