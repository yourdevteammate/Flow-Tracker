REVOKE ALL ON FUNCTION public.set_member_status(uuid, public.membership_status) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_member_status(uuid, public.membership_status) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.set_member_workspace_access(uuid, uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_member_workspace_access(uuid, uuid[]) TO authenticated, service_role;