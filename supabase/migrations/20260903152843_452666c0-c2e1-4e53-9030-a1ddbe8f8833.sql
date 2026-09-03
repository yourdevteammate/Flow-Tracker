-- 1. Automatic profile creation for new auth users
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, display_name, timezone, locale)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      split_part(coalesce(new.email, 'member@unknown'), '@', 1)
    ),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'timezone', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'locale', '')), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill profiles for existing auth users
insert into public.profiles (id, full_name)
select u.id,
       coalesce(
         nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
         split_part(coalesce(u.email, 'member@unknown'), '@', 1)
       )
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id);

-- 2. Slug helper
create or replace function private.generate_org_slug(_name text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  base text;
  candidate text;
  n int := 1;
begin
  base := lower(regexp_replace(trim(coalesce(_name, '')), '[^a-zA-Z0-9]+', '-', 'g'));
  base := trim(both '-' from base);
  if base is null or base = '' then
    base := 'org';
  end if;
  base := left(base, 48);
  candidate := base;
  while exists (select 1 from public.organizations o where o.slug = candidate) loop
    n := n + 1;
    candidate := base || '-' || n::text;
  end loop;
  return candidate;
end;
$$;

revoke all on function private.generate_org_slug(text) from public, anon, authenticated;

-- 3. Atomic initial organization bootstrap
create or replace function public.create_initial_organization(
  org_name text,
  workspace_name text default 'Main Workspace',
  org_timezone text default 'UTC',
  org_currency text default 'USD',
  week_start smallint default 1
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  v_org_name text;
  v_ws_name text;
  v_tz text;
  v_currency text;
  v_week smallint;
  v_slug text;
  v_org_id uuid;
  v_ws_id uuid;
  v_membership_id uuid;
begin
  if uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  v_org_name := trim(coalesce(org_name, ''));
  if length(v_org_name) < 2 or length(v_org_name) > 120 then
    raise exception 'Organization name must be between 2 and 120 characters';
  end if;

  v_ws_name := trim(coalesce(workspace_name, ''));
  if v_ws_name = '' then
    v_ws_name := 'Main Workspace';
  end if;
  if length(v_ws_name) > 120 then
    raise exception 'Workspace name must be 120 characters or fewer';
  end if;

  v_tz := trim(coalesce(org_timezone, ''));
  if v_tz = '' or not exists (select 1 from pg_catalog.pg_timezone_names t where t.name = v_tz) then
    v_tz := 'UTC';
  end if;

  v_currency := upper(trim(coalesce(org_currency, '')));
  if v_currency !~ '^[A-Z]{3}$' then
    v_currency := 'USD';
  end if;

  v_week := coalesce(week_start, 1);
  if v_week not in (0, 1) then
    v_week := 1;
  end if;

  -- Ensure the profile exists (trigger fallback)
  insert into public.profiles (id, full_name)
  select uid, coalesce(
           nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
           split_part(coalesce(u.email, 'member@unknown'), '@', 1)
         )
  from auth.users u
  where u.id = uid
  on conflict (id) do nothing;

  if not exists (select 1 from public.profiles p where p.id = uid) then
    raise exception 'Profile not found for the current user';
  end if;

  v_slug := private.generate_org_slug(v_org_name);

  insert into public.organizations (name, slug, status, default_timezone, default_currency, created_by)
  values (v_org_name, v_slug, 'active', v_tz, v_currency, uid)
  returning id into v_org_id;

  insert into public.organization_memberships (organization_id, user_id, role, employment_type, status, joined_at)
  values (v_org_id, uid, 'owner', 'employee', 'active', now())
  returning id into v_membership_id;

  insert into public.workspaces (organization_id, name, slug, timezone, currency, week_start, status, created_by)
  values (v_org_id, v_ws_name, 'main', v_tz, v_currency, v_week, 'active', uid)
  returning id into v_ws_id;

  insert into public.workspace_memberships (workspace_id, organization_membership_id, status)
  values (v_ws_id, v_membership_id, 'active');

  insert into public.organization_settings (
    organization_id, allow_member_project_creation, allow_manual_time,
    allow_tracking_without_task, allow_member_time_editing,
    require_timesheet_approval, default_weekly_capacity_minutes
  )
  values (v_org_id, true, true, false, true, false, 2400);

  insert into public.member_work_settings (organization_membership_id, weekly_capacity_minutes, billable_rate, cost_rate, timezone)
  values (v_membership_id, 2400, null, null, v_tz);

  insert into public.audit_logs (organization_id, workspace_id, actor_membership_id, entity_type, entity_id, action, new_values, metadata)
  values (
    v_org_id, v_ws_id, v_membership_id, 'organization', v_org_id, 'organization_created',
    jsonb_build_object('name', v_org_name, 'slug', v_slug),
    jsonb_build_object('workspace_id', v_ws_id)
  );

  return jsonb_build_object(
    'organization_id', v_org_id,
    'workspace_id', v_ws_id,
    'organization_membership_id', v_membership_id
  );
end;
$$;

revoke all on function public.create_initial_organization(text, text, text, text, smallint) from public, anon;
grant execute on function public.create_initial_organization(text, text, text, text, smallint) to authenticated;