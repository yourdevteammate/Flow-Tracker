create or replace function public.set_mimas_id(p_entity text, p_id uuid, p_mimas_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_ws uuid; v_val text := nullif(btrim(coalesce(p_mimas_id, '')), '');
begin
  if v_val is not null and char_length(v_val) > 100 then raise exception 'Mimas ID is too long' using errcode = '22023'; end if;
  if p_entity = 'project' then
    if not private.can_manage_project(p_id) then raise exception 'You cannot edit this project' using errcode = '42501'; end if;
    update public.projects set mimas_id = v_val, updated_at = now() where id = p_id;
  elsif p_entity = 'client' then
    select organization_id, workspace_id into v_org, v_ws from public.clients where id = p_id and deleted_at is null;
    if v_org is null or not private.has_org_role(v_org, array['owner','manager']) or not private.can_access_workspace(v_ws) then
      raise exception 'Only owners and managers can edit clients' using errcode = '42501';
    end if;
    update public.clients set mimas_id = v_val, updated_at = now() where id = p_id;
  else
    raise exception 'Invalid entity' using errcode = '22023';
  end if;
exception when unique_violation then
  raise exception 'Another record in this workspace already uses this Mimas ID' using errcode = '23505';
end $$;
revoke all on function public.set_mimas_id(text, uuid, text) from public, anon;
grant execute on function public.set_mimas_id(text, uuid, text) to authenticated, service_role;