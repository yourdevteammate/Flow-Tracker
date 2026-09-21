REVOKE ALL ON FUNCTION public.create_workspace(uuid, text, text, text, text, smallint) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_workspace(uuid, text, text, text, text, smallint) FROM anon;
GRANT EXECUTE ON FUNCTION public.create_workspace(uuid, text, text, text, text, smallint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_workspace(uuid, text, text, text, text, smallint) TO service_role;