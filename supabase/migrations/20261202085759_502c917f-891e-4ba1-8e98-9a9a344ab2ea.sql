create or replace function public.transfer_organization_ownership(target_membership_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid uuid := auth.uid();
  v_target public.organization_memberships%rowtype;
  v_actor public.organization_memberships%rowtype;
begin
  if uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  select * into v_target from public.organization_memberships where id = target_membership_id;
  if not found then
    raise exception 'Membership not found' using errcode = '42501';
  end if;
  perform 1 from public.organization_memberships
    where organization_id = v_target.organization_id for update;
  select * into v_actor from public.organization_memberships
    where organization_id = v_target.organization_id and user_id = uid and status = 'active';
  if not found or v_actor.role not in ('owner','admin') then
    raise exception 'Only the organization owner can transfer ownership' using errcode = '42501';
  end if;
  if v_actor.id = v_target.id then
    raise exception 'You already own this organization' using errcode = '42501';
  end if;
  if v_target.status <> 'active' then
    raise exception 'Ownership can only be transferred to an active member' using errcode = '42501';
  end if;

  perform pg_catalog.set_config('app.membership_role_change', 'on', true);
  update public.organization_memberships set role = 'owner', updated_at = now() where id = v_target.id;
  update public.organization_memberships set role = 'manager', updated_at = now() where id = v_actor.id;
  perform pg_catalog.set_config('app.membership_role_change', 'off', true);

  insert into public.audit_logs (organization_id, actor_membership_id, entity_type, entity_id, action, old_values, new_values)
  values (v_target.organization_id, v_actor.id, 'organization_membership', v_target.id, 'ownership.transferred',
    jsonb_build_object('owner_membership_id', v_actor.id),
    jsonb_build_object('owner_membership_id', v_target.id, 'previous_owner_role', 'manager'));

  return jsonb_build_object('new_owner_membership_id', v_target.id, 'previous_owner_membership_id', v_actor.id);
end;
$$;
revoke all on function public.transfer_organization_ownership(uuid) from public, anon;
grant execute on function public.transfer_organization_ownership(uuid) to authenticated;

create or replace function public.ensure_organization_has_owner()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_org uuid := old.organization_id;
begin
  if not exists (select 1 from public.organizations where id = v_org) then
    return null;
  end if;
  if not exists (
    select 1 from public.organization_memberships
    where organization_id = v_org and role in ('owner','admin') and status = 'active'
  ) then
    raise exception 'An organization must always have an active owner' using errcode = '42501';
  end if;
  return null;
end;
$$;
revoke all on function public.ensure_organization_has_owner() from public, anon, authenticated;

drop trigger if exists organization_memberships_keep_owner on public.organization_memberships;
create constraint trigger organization_memberships_keep_owner
after update or delete on public.organization_memberships
deferrable initially deferred
for each row
when (old.role in ('owner','admin') and old.status = 'active')
execute function public.ensure_organization_has_owner();