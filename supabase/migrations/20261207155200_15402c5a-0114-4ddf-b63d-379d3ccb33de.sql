CREATE OR REPLACE FUNCTION public.set_project_category(p_project_id uuid, p_project_type public.project_type, p_client_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
declare p record;
begin
  select * into p from public.projects where id = p_project_id and deleted_at is null;
  if p.id is null then raise exception 'Project not found' using errcode = '22023'; end if;
  if not private.can_manage_project(p_project_id) then
    raise exception 'You do not have permission to edit this project' using errcode = '42501';
  end if;
  if p_project_type = 'client' and p_client_id is null then
    raise exception 'A client project must have a client selected' using errcode = '22023';
  end if;
  update public.projects
     set project_type = p_project_type,
         client_id = case when p_project_type = 'internal' then null else p_client_id end,
         updated_at = now()
   where id = p_project_id;
end; $$;
REVOKE EXECUTE ON FUNCTION public.set_project_category(uuid, public.project_type, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_project_category(uuid, public.project_type, uuid) TO authenticated, service_role;