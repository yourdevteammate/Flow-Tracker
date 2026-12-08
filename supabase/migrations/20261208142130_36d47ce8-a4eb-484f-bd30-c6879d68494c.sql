alter function public.set_project_client_emails(uuid, text[]) set schema private;
alter function private.set_project_client_emails(uuid, text[]) rename to set_project_client_emails_impl;
alter function public.resolve_client_requirement(uuid, text, uuid) set schema private;
alter function private.resolve_client_requirement(uuid, text, uuid) rename to resolve_client_requirement_impl;

create function public.set_project_client_emails(p_project_id uuid, p_emails text[])
returns void language sql security invoker set search_path = '' as $$
  select private.set_project_client_emails_impl(p_project_id, p_emails)
$$;
revoke execute on function public.set_project_client_emails(uuid, text[]) from public, anon;
grant execute on function public.set_project_client_emails(uuid, text[]) to authenticated;

create function public.resolve_client_requirement(p_id uuid, p_status text, p_task_id uuid default null)
returns void language sql security invoker set search_path = '' as $$
  select private.resolve_client_requirement_impl(p_id, p_status, p_task_id)
$$;
revoke execute on function public.resolve_client_requirement(uuid, text, uuid) from public, anon;
grant execute on function public.resolve_client_requirement(uuid, text, uuid) to authenticated;

create policy "No direct access to email connections" on public.app_user_connections
  for all to authenticated using (false) with check (false);

create index client_requirements_source on public.client_requirements(source_id);
create index client_requirements_task on public.client_requirements(task_id);