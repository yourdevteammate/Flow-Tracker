create table public.app_user_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  connector_id text not null,
  connection_key_ciphertext text not null,
  account_email text,
  reconnect_required boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, connector_id)
);
grant select, insert, update, delete on public.app_user_connections to service_role;
alter table public.app_user_connections enable row level security;

create or replace function private.project_owner_user(_project uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select coalesce(m.user_id, p.created_by)
  from public.projects p
  left join public.organization_memberships m on m.id = p.project_owner_membership_id
  where p.id = _project
$$;

create or replace function private.can_review_client_requirements(_project uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare p record; r public.org_role;
begin
  select id, organization_id into p from public.projects where id = _project and deleted_at is null;
  if p.id is null then return false; end if;
  r := private.current_org_role(p.organization_id);
  if r is null then return false; end if;
  if r in ('owner','admin') then return true; end if;
  return private.project_owner_user(_project) = auth.uid();
end;
$$;

create table public.project_client_emails (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (project_id, email)
);
grant select on public.project_client_emails to authenticated;
grant all on public.project_client_emails to service_role;
alter table public.project_client_emails enable row level security;
create policy "View client emails of visible projects" on public.project_client_emails
  for select to authenticated using (private.can_view_project(project_id));

create table public.client_email_watch (
  project_id uuid primary key references public.projects(id) on delete cascade,
  last_checked_at timestamptz,
  last_error text,
  updated_at timestamptz not null default now()
);
grant select on public.client_email_watch to authenticated;
grant all on public.client_email_watch to service_role;
alter table public.client_email_watch enable row level security;
create policy "View email check status of visible projects" on public.client_email_watch
  for select to authenticated using (private.can_view_project(project_id));

create table public.client_requirement_sources (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  gmail_message_id text not null,
  gmail_thread_id text,
  from_email text not null,
  subject text,
  received_at timestamptz not null,
  excerpt text,
  created_at timestamptz not null default now(),
  unique (project_id, gmail_message_id)
);
grant select on public.client_requirement_sources to authenticated;
grant all on public.client_requirement_sources to service_role;
alter table public.client_requirement_sources enable row level security;
create policy "View client email sources of visible projects" on public.client_requirement_sources
  for select to authenticated using (private.can_view_project(project_id));

create table public.client_requirements (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  source_id uuid not null references public.client_requirement_sources(id) on delete cascade,
  group_key uuid not null default gen_random_uuid(),
  kind text not null check (kind in ('feature','bug','feedback','change','question')),
  title text not null check (length(title) between 1 and 300),
  summary text not null default '',
  quote text not null default '',
  status text not null default 'new' check (status in ('new','accepted','merged','dismissed')),
  needs_sorting boolean not null default false,
  task_id uuid references public.tasks(id) on delete set null,
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index client_requirements_project_status on public.client_requirements(project_id, status);
create index client_requirements_group on public.client_requirements(group_key);
grant select on public.client_requirements to authenticated;
grant all on public.client_requirements to service_role;
alter table public.client_requirements enable row level security;
create policy "View client requirements of visible projects" on public.client_requirements
  for select to authenticated using (private.can_view_project(project_id));

create or replace function public.set_project_client_emails(p_project_id uuid, p_emails text[])
returns void language plpgsql security definer set search_path = '' as $$
declare cleaned text[];
begin
  if not private.can_review_client_requirements(p_project_id) then
    raise exception 'Only the project owner can change client emails' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct lower(trim(e))), '{}') into cleaned
    from unnest(coalesce(p_emails, '{}')) e where trim(e) <> '';
  if array_length(cleaned, 1) > 3 then
    raise exception 'A project can have at most 3 client emails' using errcode = '22023';
  end if;
  delete from public.project_client_emails where project_id = p_project_id and not (email = any(cleaned));
  insert into public.project_client_emails(project_id, email, created_by)
    select p_project_id, e, auth.uid() from unnest(cleaned) e
    on conflict (project_id, email) do nothing;
end;
$$;
revoke execute on function public.set_project_client_emails(uuid, text[]) from public, anon;
grant execute on function public.set_project_client_emails(uuid, text[]) to authenticated;

create or replace function public.resolve_client_requirement(p_id uuid, p_status text, p_task_id uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select * into r from public.client_requirements where id = p_id for update;
  if r.id is null then raise exception 'Requirement not found' using errcode = 'P0002'; end if;
  if not private.can_review_client_requirements(r.project_id) then
    raise exception 'Only the project owner can review client requirements' using errcode = '42501';
  end if;
  if p_status not in ('accepted','merged','dismissed','new') then
    raise exception 'Invalid status' using errcode = '22023';
  end if;
  if p_status in ('accepted','merged') then
    if p_task_id is null or not exists (
      select 1 from public.tasks t where t.id = p_task_id and t.project_id = r.project_id and t.deleted_at is null
    ) then
      raise exception 'Task must belong to this project' using errcode = '22023';
    end if;
  end if;
  update public.client_requirements
     set status = p_status,
         task_id = case when p_status in ('accepted','merged') then p_task_id else null end,
         needs_sorting = false,
         reviewed_by = case when p_status = 'new' then null else auth.uid() end,
         reviewed_at = case when p_status = 'new' then null else now() end,
         updated_at = now()
   where id = p_id;
  -- An unsorted item copied to several projects is settled once it is accepted or merged in one.
  if p_status in ('accepted','merged') and r.needs_sorting then
    update public.client_requirements
       set status = 'dismissed', needs_sorting = false, reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
     where group_key = r.group_key and id <> p_id and status = 'new';
  end if;
end;
$$;
revoke execute on function public.resolve_client_requirement(uuid, text, uuid) from public, anon;
grant execute on function public.resolve_client_requirement(uuid, text, uuid) to authenticated;

create or replace function public.can_review_client_requirements(p_project_id uuid)
returns boolean language sql stable security invoker set search_path = '' as $$
  select private.can_review_client_requirements(p_project_id)
$$;
revoke execute on function public.can_review_client_requirements(uuid) from public, anon;
grant execute on function public.can_review_client_requirements(uuid) to authenticated;

create or replace function public.my_new_client_requirements()
returns table(project_id uuid, project_name text, new_count bigint, latest_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select r.project_id, p.name, count(*), max(r.created_at)
  from public.client_requirements r
  join public.projects p on p.id = r.project_id and p.deleted_at is null
  where r.status = 'new' and private.can_review_client_requirements(r.project_id)
    and private.project_owner_user(r.project_id) = auth.uid()
  group by r.project_id, p.name
  order by max(r.created_at) desc
$$;
revoke execute on function public.my_new_client_requirements() from public, anon;
grant execute on function public.my_new_client_requirements() to authenticated;