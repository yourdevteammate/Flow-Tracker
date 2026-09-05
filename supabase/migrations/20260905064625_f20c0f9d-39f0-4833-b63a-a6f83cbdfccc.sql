create or replace function public.change_organization_member_role(
  membership_id uuid,
  new_role public.org_role
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  v_target public.organization_memberships%rowtype;
  v_actor public.organization_memberships%rowtype;
  v_old public.org_role;
begin
  if uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  select * into v_target from public.organization_memberships where id = membership_id;
  if not found then
    raise exception 'Membership not found' using errcode = '42501';
  end if;

  select * into v_actor
  from public.organization_memberships
  where organization_id = v_target.organization_id
    and user_id = uid
    and status = 'active';
  if not found then
    raise exception 'You do not have permission to perform this action' using errcode = '42501';
  end if;

  if v_actor.id = v_target.id then
    raise exception 'You cannot change your own role' using errcode = '42501';
  end if;

  if v_actor.role not in ('owner', 'admin') then
    raise exception 'You do not have permission to perform this action' using errcode = '42501';
  end if;

  if v_target.role = 'owner' then
    raise exception 'The organization owner role cannot be changed' using errcode = '42501';
  end if;

  if new_role = 'owner' then
    raise exception 'Ownership transfer is not supported' using errcode = '42501';
  end if;

  if v_actor.role = 'admin' then
    if v_target.role = 'admin' then
      raise exception 'Admins cannot change another admin role' using errcode = '42501';
    end if;
    if new_role = 'admin' then
      raise exception 'Admins cannot grant the admin role' using errcode = '42501';
    end if;
  end if;

  v_old := v_target.role;
  if v_old = new_role then
    return jsonb_build_object('membership_id', v_target.id, 'role', new_role, 'changed', false);
  end if;

  update public.organization_memberships
  set role = new_role
  where id = v_target.id;

  insert into public.audit_logs (
    organization_id, workspace_id, actor_membership_id, entity_type, entity_id, action,
    old_values, new_values, metadata
  )
  values (
    v_target.organization_id, null, v_actor.id, 'organization_membership', v_target.id,
    'member_role_changed',
    jsonb_build_object('role', v_old),
    jsonb_build_object('role', new_role),
    jsonb_build_object('actor_user_id', uid)
  );

  return jsonb_build_object('membership_id', v_target.id, 'role', new_role, 'changed', true);
end;
$$;

revoke all on function public.change_organization_member_role(uuid, public.org_role) from public, anon;
grant execute on function public.change_organization_member_role(uuid, public.org_role) to authenticated;

-- Safeguard: role changes and owner demotion/removal must go through the RPC above.
create or replace function public.protect_membership_role_changes()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  -- The RPC runs as the function owner; direct Data API calls run as authenticated/anon.
  if pg_catalog.current_setting('role', true) is distinct from 'none'
     and pg_catalog.current_user in ('authenticated', 'anon') then
    if tg_op = 'UPDATE' then
      if new.role is distinct from old.role then
        raise exception 'Role changes must go through change_organization_member_role' using errcode = '42501';
      end if;
      if old.role = 'owner' and new.status is distinct from old.status then
        raise exception 'The organization owner membership cannot be suspended or removed' using errcode = '42501';
      end if;
    elsif tg_op = 'DELETE' then
      if old.role = 'owner' then
        raise exception 'The organization owner membership cannot be removed' using errcode = '42501';
      end if;
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.protect_membership_role_changes() from public, anon, authenticated, service_role;

drop trigger if exists protect_membership_role_changes on public.organization_memberships;
create trigger protect_membership_role_changes
before update or delete on public.organization_memberships
for each row execute function public.protect_membership_role_changes();