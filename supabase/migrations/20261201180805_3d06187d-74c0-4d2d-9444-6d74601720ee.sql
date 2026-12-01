REVOKE ALL ON public.integration_requests FROM anon, authenticated;
GRANT SELECT, INSERT ON public.integration_requests TO authenticated;
GRANT ALL ON public.integration_requests TO service_role;