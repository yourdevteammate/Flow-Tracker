create table public.client_status_emails (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  status text not null default 'draft' check (status in ('draft','sent','discarded')),
  trigger text not null default 'manual' check (trigger in ('manual','feature','schedule')),
  subject text not null default '',
  body_text text not null default '',
  recipients text[] not null default '{}',
  period_start timestamptz,
  period_end timestamptz,
  source_task_ids uuid[] not null default '{}',
  source_update_ids uuid[] not null default '{}',
  generated_by uuid,
  sent_by uuid,
  sent_at timestamptz,
  gmail_message_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index client_status_emails_project_idx on public.client_status_emails(project_id, created_at desc);
grant select on public.client_status_emails to authenticated;
grant all on public.client_status_emails to service_role;
alter table public.client_status_emails enable row level security;
create policy "Reviewers read status emails" on public.client_status_emails for select to authenticated
  using (private.can_review_client_requirements(project_id));
create trigger client_status_emails_updated_at before update on public.client_status_emails
  for each row execute function public.set_updated_at();

create table public.client_status_email_settings (
  project_id uuid primary key references public.projects(id) on delete cascade,
  cadence text not null default 'feature' check (cadence in ('feature','weekly','twice_weekly','off')),
  weekdays smallint[] not null default '{1}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.client_status_email_settings to authenticated;
grant all on public.client_status_email_settings to service_role;
alter table public.client_status_email_settings enable row level security;
create policy "Reviewers read status email settings" on public.client_status_email_settings for select to authenticated
  using (private.can_review_client_requirements(project_id));
create trigger client_status_email_settings_updated_at before update on public.client_status_email_settings
  for each row execute function public.set_updated_at();