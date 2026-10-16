create table public.task_email_notifications (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  organization_membership_id uuid not null references public.organization_memberships(id) on delete cascade,
  kind text not null check (kind in ('assigned','due_24h','due_today')),
  due_date date,
  sent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
grant all on public.task_email_notifications to service_role;
alter table public.task_email_notifications enable row level security;
create unique index task_email_notifications_once
  on public.task_email_notifications (task_id, organization_membership_id, kind, coalesce(due_date, '1970-01-01'::date));

create or replace function public.pending_task_due_reminders(p_limit int default 200)
returns table (task_id uuid, organization_membership_id uuid, kind text, due_date date, title text,
  project_id uuid, project_name text, email text, full_name text)
language sql stable security definer set search_path to ''
as $$
  with base as (
    select t.id, t.title, t.due_date, t.project_id, p.name as project_name, a.organization_membership_id,
      (now() at time zone coalesce(w.timezone, 'UTC')) as local_now
    from public.tasks t
    join public.projects p on p.id = t.project_id
    join public.workspaces w on w.id = t.workspace_id
    join public.task_assignees a on a.task_id = t.id
    where t.deleted_at is null and t.due_date is not null
      and t.status not in ('completed','cancelled')
      and t.due_date between current_date - 1 and current_date + 2
  ), k as (
    select b.*, case
      when b.local_now::date = b.due_date and extract(hour from b.local_now) >= 8 then 'due_today'
      when b.local_now::date = b.due_date - 1 and extract(hour from b.local_now) >= 8 then 'due_24h'
    end as kind
    from base b
  )
  select k.id, k.organization_membership_id, k.kind, k.due_date, k.title, k.project_id, k.project_name,
    pr.email, pr.full_name
  from k
  join public.organization_memberships m on m.id = k.organization_membership_id and m.status = 'active'
  join public.profiles pr on pr.id = m.user_id
  where k.kind is not null and pr.email is not null
    and not exists (select 1 from public.task_email_notifications n
      where n.task_id = k.id and n.organization_membership_id = k.organization_membership_id
        and n.kind = k.kind and n.due_date = k.due_date)
  limit p_limit;
$$;
revoke all on function public.pending_task_due_reminders(int) from public, anon, authenticated;
grant execute on function public.pending_task_due_reminders(int) to service_role;