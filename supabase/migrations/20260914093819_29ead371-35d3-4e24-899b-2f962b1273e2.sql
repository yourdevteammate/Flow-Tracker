-- 1. Platform admin identity (global, never an organization role)
create type public.platform_admin_role as enum ('super_admin', 'support');
create type public.platform_admin_status as enum ('active', 'suspended');
create type public.billing_type as enum ('stripe', 'internal', 'comped');

create table public.platform_admins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  role public.platform_admin_role not null default 'support',
  status public.platform_admin_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant select on public.platform_admins to authenticated;
grant all on public.platform_admins to service_role;
alter table public.platform_admins enable row level security;

create table public.platform_admin_invites (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  role public.platform_admin_role not null default 'support',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

grant select on public.platform_admin_invites to authenticated;
grant all on public.platform_admin_invites to service_role;
alter table public.platform_admin_invites enable row level security;

create trigger set_platform_admins_updated_at
  before update on public.platform_admins
  for each row execute function public.set_updated_at();

create trigger set_platform_admin_invites_updated_at
  before update on public.platform_admin_invites
  for each row execute function public.set_updated_at();

-- 2. Security-definer helper: the single source of truth for platform access
create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.platform_admins pa
    where pa.user_id = auth.uid() and pa.status = 'active'
  )
$$;

create or replace function private.platform_admin_role()
returns public.platform_admin_role
language sql
stable
security definer
set search_path = ''
as $$
  select pa.role from public.platform_admins pa
  where pa.user_id = auth.uid() and pa.status = 'active'
  limit 1
$$;

create policy "Platform admins read platform admins"
  on public.platform_admins for select to authenticated
  using (private.is_platform_admin());

create policy "Platform admins read platform invites"
  on public.platform_admin_invites for select to authenticated
  using (private.is_platform_admin());

-- UI-facing status probe (returns nothing for customers)
create or replace function public.my_platform_admin()
returns table (role public.platform_admin_role, status public.platform_admin_status)
language sql
stable
security definer
set search_path = ''
as $$
  select pa.role, pa.status
  from public.platform_admins pa
  where pa.user_id = auth.uid() and pa.status = 'active'
  limit 1
$$;

grant execute on function public.my_platform_admin() to authenticated;

-- 3. Promote pending platform admins on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare _invite record;
begin
  insert into public.profiles (id, full_name, display_name, timezone, locale, email)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
      split_part(coalesce(new.email, 'member@unknown'), '@', 1)
    ),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'timezone', '')), ''),
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'locale', '')), ''),
    lower(nullif(trim(coalesce(new.email, '')), ''))
  )
  on conflict (id) do update set email = coalesce(public.profiles.email, excluded.email);

  select * into _invite from public.platform_admin_invites
   where email = lower(nullif(trim(coalesce(new.email, '')), ''));

  if _invite.id is not null then
    insert into public.platform_admins (user_id, role, status)
    values (new.id, _invite.role, 'active')
    on conflict (user_id) do nothing;
  end if;

  return new;
end;
$function$;

insert into public.platform_admin_invites (email, role)
values ('aliyannshahh@gmail.com', 'super_admin')
on conflict (email) do update set role = excluded.role;

-- Promote already-existing accounts that match a pending invite
insert into public.platform_admins (user_id, role, status)
select u.id, i.role, 'active'
from auth.users u
join public.platform_admin_invites i on i.email = lower(u.email)
on conflict (user_id) do nothing;

-- 4. Subscription architecture: internal / comped organizations need no Stripe
alter table public.organization_subscriptions
  add column if not exists billing_type public.billing_type not null default 'stripe',
  add column if not exists last_payment_status text,
  add column if not exists last_payment_at timestamptz,
  add column if not exists trial_ends_at timestamptz;

-- 5. Platform-admin read surface (guarded inside every function)
create or replace function public.platform_list_organizations()
returns table (
  id uuid,
  name text,
  status public.org_status,
  created_at timestamptz,
  owner_name text,
  owner_email text,
  member_count bigint,
  workspace_count bigint,
  plan_key text,
  subscription_status text,
  billing_type public.billing_type,
  seat_quantity integer,
  current_period_start timestamptz,
  current_period_end timestamptz,
  last_payment_status text,
  last_payment_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  return query
  select o.id,
         o.name,
         o.status,
         o.created_at,
         owner_p.full_name,
         owner_p.email,
         (select count(*) from public.organization_memberships m
           where m.organization_id = o.id and m.status = 'active'),
         (select count(*) from public.workspaces w
           where w.organization_id = o.id and w.deleted_at is null),
         s.plan_key,
         s.status,
         s.billing_type,
         s.seat_quantity,
         s.current_period_start,
         s.current_period_end,
         s.last_payment_status,
         s.last_payment_at
    from public.organizations o
    left join lateral (
      select p.full_name, p.email
        from public.organization_memberships m
        join public.profiles p on p.id = m.user_id
       where m.organization_id = o.id and m.role = 'owner'
       order by m.created_at
       limit 1
    ) owner_p on true
    left join public.organization_subscriptions s on s.organization_id = o.id
   where o.deleted_at is null
   order by o.created_at desc;
end;
$$;

grant execute on function public.platform_list_organizations() to authenticated;

create or replace function public.platform_list_customers()
returns table (
  user_id uuid,
  full_name text,
  email text,
  organization_id uuid,
  organization_name text,
  role public.org_role,
  status public.membership_status,
  joined_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  return query
  select p.id, p.full_name, p.email, o.id, o.name, m.role, m.status, m.joined_at
    from public.organization_memberships m
    join public.profiles p on p.id = m.user_id
    join public.organizations o on o.id = m.organization_id
   order by o.name, p.full_name;
end;
$$;

grant execute on function public.platform_list_customers() to authenticated;

create or replace function public.platform_list_admins()
returns table (
  id uuid,
  user_id uuid,
  full_name text,
  email text,
  role public.platform_admin_role,
  status public.platform_admin_status,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_platform_admin() then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  return query
  select pa.id, pa.user_id, p.full_name, p.email, pa.role, pa.status, pa.created_at
    from public.platform_admins pa
    left join public.profiles p on p.id = pa.user_id
   order by pa.created_at;
end;
$$;

grant execute on function public.platform_list_admins() to authenticated;

-- 6. Safe operational action: suspend / reactivate an organization
create or replace function public.platform_set_organization_status(
  _organization_id uuid,
  _status public.org_status
)
returns public.organizations
language plpgsql
security definer
set search_path = ''
as $$
declare _old public.org_status; _row public.organizations;
begin
  if private.platform_admin_role() is distinct from 'super_admin' then
    raise exception 'not authorized' using errcode = '42501';
  end if;

  select status into _old from public.organizations where id = _organization_id;
  if _old is null then
    raise exception 'organization not found' using errcode = 'P0002';
  end if;

  update public.organizations
     set status = _status, updated_at = now()
   where id = _organization_id
   returning * into _row;

  insert into public.audit_logs (organization_id, entity_type, entity_id, action, old_values, new_values, metadata)
  values (
    _organization_id,
    'organization',
    _organization_id,
    'platform.organization.status_changed',
    jsonb_build_object('status', _old),
    jsonb_build_object('status', _status),
    jsonb_build_object('actor_user_id', auth.uid(), 'source', 'platform_admin_portal')
  );

  return _row;
end;
$$;

grant execute on function public.platform_set_organization_status(uuid, public.org_status) to authenticated;