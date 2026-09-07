CREATE OR REPLACE FUNCTION public.accept_organization_invitation(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  uid uuid := auth.uid();
  v_email text;
  v_inv public.organization_invitations%rowtype;
  v_membership public.organization_memberships%rowtype;
  v_membership_id uuid;
  v_ws uuid;
  v_team uuid;
  v_workspace_ids uuid[];
begin
  if uid is null then raise exception 'Not authenticated' using errcode = '42501'; end if;

  select lower(u.email) into v_email from auth.users u where u.id = uid;
  if v_email is null then raise exception 'Your account has no email address' using errcode = '42501'; end if;

  select * into v_inv from public.organization_invitations
  where token_hash = private.invitation_token_hash(p_token)
  for update;

  if not found then
    raise exception 'This invitation link is not valid' using errcode = '42501';
  end if;

  if lower(v_inv.email) <> v_email then
    raise exception 'This invitation was sent to a different email address' using errcode = '42501';
  end if;

  if v_inv.status = 'accepted' then
    select * into v_membership from public.organization_memberships
    where organization_id = v_inv.organization_id and user_id = uid;
    if v_membership.id is null then
      raise exception 'This invitation has already been used' using errcode = '42501';
    end if;
    return jsonb_build_object('result', 'already_accepted', 'organization_id', v_inv.organization_id,
                              'organization_membership_id', v_membership.id);
  end if;
  if v_inv.status = 'revoked' then raise exception 'This invitation is no longer available' using errcode = '42501'; end if;
  if v_inv.status <> 'pending' or v_inv.expires_at is null or v_inv.expires_at <= now() then
    raise exception 'This invitation has expired' using errcode = '42501';
  end if;

  insert into public.profiles (id, full_name, email)
  select uid,
         coalesce(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''), split_part(v_email, '@', 1)),
         v_email
  from auth.users u where u.id = uid
  on conflict (id) do update set email = coalesce(public.profiles.email, excluded.email);

  select * into v_membership from public.organization_memberships
  where organization_id = v_inv.organization_id and user_id = uid;

  perform set_config('app.membership_role_change', 'on', true);

  if v_membership.id is null then
    insert into public.organization_memberships (
      organization_id, user_id, role, employment_type, status, job_title, joined_at
    ) values (
      v_inv.organization_id, uid, v_inv.role, v_inv.employment_type, 'active', v_inv.job_title, now()
    ) returning id into v_membership_id;
  else
    v_membership_id := v_membership.id;
    if v_membership.role <> 'owner' then
      update public.organization_memberships
      set role = v_inv.role,
          employment_type = v_inv.employment_type,
          job_title = coalesce(v_inv.job_title, job_title),
          status = 'active',
          joined_at = coalesce(joined_at, now())
      where id = v_membership_id;
    end if;
  end if;

  perform set_config('app.membership_role_change', 'off', true);

  select array_agg(workspace_id) into v_workspace_ids
  from public.organization_invitation_workspaces where invitation_id = v_inv.id;

  foreach v_ws in array coalesce(v_workspace_ids, '{}') loop
    insert into public.workspace_memberships (workspace_id, organization_membership_id, status)
    values (v_ws, v_membership_id, 'active')
    on conflict (workspace_id, organization_membership_id)
    do update set status = 'active';
  end loop;

  for v_team in select team_id from public.organization_invitation_teams where invitation_id = v_inv.id loop
    insert into public.team_members (team_id, organization_membership_id)
    values (v_team, v_membership_id)
    on conflict (team_id, organization_membership_id) do nothing;
  end loop;

  insert into public.member_work_settings (organization_membership_id, weekly_capacity_minutes, timezone)
  select v_membership_id,
         coalesce((select s.default_weekly_capacity_minutes from public.organization_settings s
                   where s.organization_id = v_inv.organization_id), 2400),
         (select o.default_timezone from public.organizations o where o.id = v_inv.organization_id)
  on conflict (organization_membership_id) do nothing;

  -- Keep the hash so a repeated visit resolves to "already accepted" instead of
  -- an opaque invalid-link error. The stored value is a one-way hash.
  update public.organization_invitations
  set status = 'accepted', accepted_at = now()
  where id = v_inv.id;

  insert into public.audit_logs (
    organization_id, workspace_id, actor_membership_id, entity_type, entity_id, action, new_values, metadata
  ) values (
    v_inv.organization_id, null, v_membership_id, 'organization_invitation', v_inv.id, 'invitation_accepted',
    jsonb_build_object('role', v_inv.role, 'employment_type', v_inv.employment_type),
    jsonb_build_object('user_id', uid, 'email', v_email)
  );

  return jsonb_build_object('result', 'accepted', 'organization_id', v_inv.organization_id,
                            'organization_membership_id', v_membership_id);
end;
$function$;