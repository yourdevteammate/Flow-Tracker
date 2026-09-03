
-- ============================================================
-- Timeflow Pro — production multi-tenant foundation
-- ============================================================

-- ---------- shared helpers ----------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------- enums ----------
create type public.org_status as enum ('active','suspended','cancelled');
create type public.org_role as enum ('owner','admin','manager','member','guest');
create type public.employment_type as enum ('employee','contractor');
create type public.membership_status as enum ('invited','active','suspended','removed');
create type public.workspace_status as enum ('active','archived');
create type public.workspace_membership_status as enum ('active','inactive');
create type public.client_status as enum ('active','archived');
create type public.project_status as enum ('planned','active','on_hold','completed','archived');
create type public.project_visibility as enum ('workspace','private');
create type public.project_member_role as enum ('owner','manager','member');
create type public.source_type as enum (
  'internal','asana','clickup','jira','linear','monday','trello',
  'notion','basecamp','github','gitlab','todoist','other'
);
create type public.task_status as enum ('todo','in_progress','blocked','completed','cancelled');
create type public.task_priority as enum ('low','normal','high','urgent');
create type public.time_source as enum ('timer','manual','integration','admin_adjustment');
create type public.approval_status as enum ('draft','submitted','approved','rejected');
create type public.invitation_status as enum ('pending','accepted','expired','revoked');
create type public.integration_status as enum ('not_connected','connected','error','disconnected');

-- ============================================================
-- profiles
-- ============================================================
create table public.profiles (
  id uuid primary key,
  full_name text not null default '',
  display_name text,
  avatar_url text,
  timezone text,
  locale text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- ============================================================
-- organizations
-- ============================================================
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text unique,
  logo_url text,
  status public.org_status not null default 'active',
  default_timezone text not null default 'UTC',
  default_currency text not null default 'USD',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
grant select, insert, update, delete on public.organizations to authenticated;
grant all on public.organizations to service_role;
alter table public.organizations enable row level security;
create trigger organizations_updated_at before update on public.organizations
  for each row execute function public.set_updated_at();

-- ============================================================
-- organization_memberships
-- ============================================================
create table public.organization_memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.org_role not null default 'member',
  employment_type public.employment_type not null default 'employee',
  status public.membership_status not null default 'invited',
  job_title text,
  joined_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id),
  unique (id, organization_id)
);
grant select, insert, update, delete on public.organization_memberships to authenticated;
grant all on public.organization_memberships to service_role;
alter table public.organization_memberships enable row level security;
create trigger organization_memberships_updated_at before update on public.organization_memberships
  for each row execute function public.set_updated_at();
create index idx_org_memberships_org on public.organization_memberships(organization_id);
create index idx_org_memberships_user on public.organization_memberships(user_id);
create index idx_org_memberships_org_status on public.organization_memberships(organization_id, status);

-- ============================================================
-- workspaces
-- ============================================================
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null,
  slug text,
  description text,
  timezone text not null default 'UTC',
  currency text not null default 'USD',
  week_start smallint not null default 1 check (week_start between 0 and 6),
  status public.workspace_status not null default 'active',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (organization_id, slug),
  unique (id, organization_id)
);
grant select, insert, update, delete on public.workspaces to authenticated;
grant all on public.workspaces to service_role;
alter table public.workspaces enable row level security;
create trigger workspaces_updated_at before update on public.workspaces
  for each row execute function public.set_updated_at();
create index idx_workspaces_org on public.workspaces(organization_id);

-- ============================================================
-- workspace_memberships
-- ============================================================
create table public.workspace_memberships (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  organization_membership_id uuid not null references public.organization_memberships(id) on delete cascade,
  status public.workspace_membership_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, organization_membership_id)
);
grant select, insert, update, delete on public.workspace_memberships to authenticated;
grant all on public.workspace_memberships to service_role;
alter table public.workspace_memberships enable row level security;
create trigger workspace_memberships_updated_at before update on public.workspace_memberships
  for each row execute function public.set_updated_at();
create index idx_workspace_memberships_membership on public.workspace_memberships(organization_membership_id);

-- ============================================================
-- teams
-- ============================================================
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null,
  name text not null,
  description text,
  color text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (workspace_id, organization_id) references public.workspaces(id, organization_id) on delete cascade,
  unique (id, workspace_id),
  unique (id, organization_id)
);
grant select, insert, update, delete on public.teams to authenticated;
grant all on public.teams to service_role;
alter table public.teams enable row level security;
create trigger teams_updated_at before update on public.teams
  for each row execute function public.set_updated_at();
create index idx_teams_org on public.teams(organization_id);
create index idx_teams_workspace on public.teams(workspace_id);

create table public.team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  organization_membership_id uuid not null references public.organization_memberships(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (team_id, organization_membership_id)
);
grant select, insert, update, delete on public.team_members to authenticated;
grant all on public.team_members to service_role;
alter table public.team_members enable row level security;
create index idx_team_members_membership on public.team_members(organization_membership_id);

-- ============================================================
-- clients
-- ============================================================
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null,
  name text not null,
  email text,
  company_name text,
  phone text,
  address text,
  notes text,
  status public.client_status not null default 'active',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (workspace_id, organization_id) references public.workspaces(id, organization_id) on delete cascade,
  unique (id, workspace_id)
);
grant select, insert, update, delete on public.clients to authenticated;
grant all on public.clients to service_role;
alter table public.clients enable row level security;
create trigger clients_updated_at before update on public.clients
  for each row execute function public.set_updated_at();
create index idx_clients_org on public.clients(organization_id);
create index idx_clients_workspace on public.clients(workspace_id);

-- ============================================================
-- integration_connections (declared before projects/tasks reference it)
-- ============================================================
create table public.integration_connections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid,
  provider text not null,
  status public.integration_status not null default 'not_connected',
  external_workspace_id text,
  external_workspace_name text,
  connected_by_membership_id uuid references public.organization_memberships(id) on delete set null,
  metadata jsonb,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, organization_id) references public.workspaces(id, organization_id) on delete set null
);
grant select, insert, update, delete on public.integration_connections to authenticated;
grant all on public.integration_connections to service_role;
alter table public.integration_connections enable row level security;
create trigger integration_connections_updated_at before update on public.integration_connections
  for each row execute function public.set_updated_at();
create index idx_integration_connections_org on public.integration_connections(organization_id);

-- ============================================================
-- projects
-- ============================================================
create table public.projects (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null,
  client_id uuid,
  team_id uuid,
  name text not null,
  description text,
  status public.project_status not null default 'active',
  visibility public.project_visibility not null default 'workspace',
  start_date date,
  due_date date,
  project_owner_membership_id uuid references public.organization_memberships(id) on delete set null,
  color text,
  icon text,
  estimated_minutes bigint check (estimated_minutes is null or estimated_minutes >= 0),
  source_type public.source_type not null default 'internal',
  external_id text,
  external_url text,
  integration_connection_id uuid references public.integration_connections(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (workspace_id, organization_id) references public.workspaces(id, organization_id) on delete cascade,
  foreign key (client_id, workspace_id) references public.clients(id, workspace_id) on delete set null,
  foreign key (team_id, workspace_id) references public.teams(id, workspace_id) on delete set null,
  unique (id, workspace_id),
  unique (id, organization_id)
);
grant select, insert, update, delete on public.projects to authenticated;
grant all on public.projects to service_role;
alter table public.projects enable row level security;
create trigger projects_updated_at before update on public.projects
  for each row execute function public.set_updated_at();
create index idx_projects_org on public.projects(organization_id);
create index idx_projects_workspace on public.projects(workspace_id);
create index idx_projects_status on public.projects(status);
create index idx_projects_client on public.projects(client_id);
create index idx_projects_team on public.projects(team_id);
create index idx_projects_workspace_status on public.projects(workspace_id, status) where deleted_at is null;

create table public.project_members (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  organization_membership_id uuid not null references public.organization_memberships(id) on delete cascade,
  project_role public.project_member_role not null default 'member',
  created_at timestamptz not null default now(),
  unique (project_id, organization_membership_id)
);
grant select, insert, update, delete on public.project_members to authenticated;
grant all on public.project_members to service_role;
alter table public.project_members enable row level security;
create index idx_project_members_project on public.project_members(project_id);
create index idx_project_members_membership on public.project_members(organization_membership_id);

-- ============================================================
-- project_sections
-- ============================================================
create table public.project_sections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  workspace_id uuid not null,
  project_id uuid not null,
  name text not null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (workspace_id, organization_id) references public.workspaces(id, organization_id) on delete cascade,
  foreign key (project_id, workspace_id) references public.projects(id, workspace_id) on delete cascade,
  unique (id, project_id)
);
grant select, insert, update, delete on public.project_sections to authenticated;
grant all on public.project_sections to service_role;
alter table public.project_sections enable row level security;
create trigger project_sections_updated_at before update on public.project_sections
  for each row execute function public.set_updated_at();
create index idx_project_sections_project on public.project_sections(project_id, position);

-- ============================================================
-- tasks
-- ============================================================
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  workspace_id uuid not null,
  project_id uuid not null,
  section_id uuid,
  parent_task_id uuid references public.tasks(id) on delete cascade,
  title text not null,
  description text,
  status public.task_status not null default 'todo',
  priority public.task_priority not null default 'normal',
  start_date date,
  due_date date,
  estimated_minutes bigint check (estimated_minutes is null or estimated_minutes >= 0),
  completed_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  source_type public.source_type not null default 'internal',
  external_id text,
  external_url text,
  integration_connection_id uuid references public.integration_connections(id) on delete set null,
  position numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (workspace_id, organization_id) references public.workspaces(id, organization_id) on delete cascade,
  foreign key (project_id, workspace_id) references public.projects(id, workspace_id) on delete cascade,
  foreign key (section_id, project_id) references public.project_sections(id, project_id) on delete set null,
  check (parent_task_id is null or parent_task_id <> id),
  unique (id, workspace_id),
  unique (id, organization_id)
);
grant select, insert, update, delete on public.tasks to authenticated;
grant all on public.tasks to service_role;
alter table public.tasks enable row level security;
create trigger tasks_updated_at before update on public.tasks
  for each row execute function public.set_updated_at();
create index idx_tasks_org on public.tasks(organization_id);
create index idx_tasks_workspace on public.tasks(workspace_id);
create index idx_tasks_project on public.tasks(project_id);
create index idx_tasks_section on public.tasks(section_id);
create index idx_tasks_parent on public.tasks(parent_task_id);
create index idx_tasks_status on public.tasks(status);
create index idx_tasks_due_date on public.tasks(due_date);
create index idx_tasks_project_status on public.tasks(project_id, status) where deleted_at is null;

create table public.task_assignees (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  organization_membership_id uuid not null references public.organization_memberships(id) on delete cascade,
  assigned_by uuid references public.organization_memberships(id) on delete set null,
  assigned_at timestamptz not null default now(),
  unique (task_id, organization_membership_id)
);
grant select, insert, update, delete on public.task_assignees to authenticated;
grant all on public.task_assignees to service_role;
alter table public.task_assignees enable row level security;
create index idx_task_assignees_task on public.task_assignees(task_id);
create index idx_task_assignees_membership on public.task_assignees(organization_membership_id);

-- ============================================================
-- tags
-- ============================================================
create table public.tags (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  workspace_id uuid not null,
  name text not null,
  color text,
  created_at timestamptz not null default now(),
  foreign key (workspace_id, organization_id) references public.workspaces(id, organization_id) on delete cascade,
  unique (workspace_id, name)
);
grant select, insert, update, delete on public.tags to authenticated;
grant all on public.tags to service_role;
alter table public.tags enable row level security;
create index idx_tags_workspace on public.tags(workspace_id);

create table public.task_tags (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  tag_id uuid not null references public.tags(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (task_id, tag_id)
);
grant select, insert, update, delete on public.task_tags to authenticated;
grant all on public.task_tags to service_role;
alter table public.task_tags enable row level security;
create index idx_task_tags_tag on public.task_tags(tag_id);

-- ============================================================
-- task_dependencies
-- ============================================================
create table public.task_dependencies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  task_id uuid not null references public.tasks(id) on delete cascade,
  depends_on_task_id uuid not null references public.tasks(id) on delete cascade,
  created_at timestamptz not null default now(),
  check (task_id <> depends_on_task_id),
  unique (task_id, depends_on_task_id)
);
grant select, insert, update, delete on public.task_dependencies to authenticated;
grant all on public.task_dependencies to service_role;
alter table public.task_dependencies enable row level security;
create index idx_task_dependencies_depends_on on public.task_dependencies(depends_on_task_id);

-- ============================================================
-- task_comments
-- ============================================================
create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  workspace_id uuid not null,
  task_id uuid not null,
  author_membership_id uuid references public.organization_memberships(id) on delete set null,
  content text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (workspace_id, organization_id) references public.workspaces(id, organization_id) on delete cascade,
  foreign key (task_id, workspace_id) references public.tasks(id, workspace_id) on delete cascade
);
grant select, insert, update, delete on public.task_comments to authenticated;
grant all on public.task_comments to service_role;
alter table public.task_comments enable row level security;
create trigger task_comments_updated_at before update on public.task_comments
  for each row execute function public.set_updated_at();
create index idx_task_comments_task on public.task_comments(task_id, created_at);

-- ============================================================
-- active_timers
-- ============================================================
create table public.active_timers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  workspace_id uuid not null,
  organization_membership_id uuid not null references public.organization_memberships(id) on delete cascade,
  project_id uuid,
  task_id uuid,
  description text,
  note text,
  started_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  foreign key (workspace_id, organization_id) references public.workspaces(id, organization_id) on delete cascade,
  foreign key (project_id, workspace_id) references public.projects(id, workspace_id) on delete cascade,
  foreign key (task_id, workspace_id) references public.tasks(id, workspace_id) on delete cascade
);
grant select, insert, update, delete on public.active_timers to authenticated;
grant all on public.active_timers to service_role;
alter table public.active_timers enable row level security;
create unique index uniq_active_timer_per_member_workspace
  on public.active_timers(workspace_id, organization_membership_id);
create index idx_active_timers_membership on public.active_timers(organization_membership_id);

-- ============================================================
-- time_entries
-- ============================================================
create table public.time_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  workspace_id uuid not null,
  organization_membership_id uuid not null references public.organization_memberships(id) on delete restrict,
  project_id uuid,
  task_id uuid,
  entry_date date not null,
  started_at timestamptz,
  ended_at timestamptz,
  duration_seconds bigint not null default 0 check (duration_seconds >= 0),
  description text,
  note text,
  source public.time_source not null default 'manual',
  billable boolean not null default true,
  approval_status public.approval_status not null default 'draft',
  locked_at timestamptz,
  lock_reason text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  foreign key (workspace_id, organization_id) references public.workspaces(id, organization_id) on delete restrict,
  foreign key (project_id, workspace_id) references public.projects(id, workspace_id) on delete set null,
  foreign key (task_id, workspace_id) references public.tasks(id, workspace_id) on delete set null,
  check (started_at is null or ended_at is null or ended_at >= started_at)
);
grant select, insert, update, delete on public.time_entries to authenticated;
grant all on public.time_entries to service_role;
alter table public.time_entries enable row level security;
create trigger time_entries_updated_at before update on public.time_entries
  for each row execute function public.set_updated_at();
create index idx_time_entries_org on public.time_entries(organization_id);
create index idx_time_entries_workspace on public.time_entries(workspace_id);
create index idx_time_entries_membership on public.time_entries(organization_membership_id);
create index idx_time_entries_project on public.time_entries(project_id);
create index idx_time_entries_task on public.time_entries(task_id);
create index idx_time_entries_date on public.time_entries(entry_date);
create index idx_time_entries_org_date on public.time_entries(organization_id, entry_date) where deleted_at is null;
create index idx_time_entries_member_date on public.time_entries(organization_membership_id, entry_date) where deleted_at is null;

-- ============================================================
-- audit_logs
-- ============================================================
create table public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid,
  actor_membership_id uuid references public.organization_memberships(id) on delete set null,
  entity_type text,
  entity_id uuid,
  action text,
  old_values jsonb,
  new_values jsonb,
  metadata jsonb,
  created_at timestamptz not null default now()
);
grant select, insert on public.audit_logs to authenticated;
grant all on public.audit_logs to service_role;
alter table public.audit_logs enable row level security;
create index idx_audit_logs_org on public.audit_logs(organization_id);
create index idx_audit_logs_created_at on public.audit_logs(created_at desc);
create index idx_audit_logs_org_created on public.audit_logs(organization_id, created_at desc);

-- ============================================================
-- organization_invitations
-- ============================================================
create table public.organization_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid,
  email text not null,
  role public.org_role not null default 'member',
  employment_type public.employment_type not null default 'employee',
  invited_by_membership_id uuid references public.organization_memberships(id) on delete set null,
  token_hash text,
  status public.invitation_status not null default 'pending',
  expires_at timestamptz,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (workspace_id, organization_id) references public.workspaces(id, organization_id) on delete set null
);
grant select, insert, update, delete on public.organization_invitations to authenticated;
grant all on public.organization_invitations to service_role;
alter table public.organization_invitations enable row level security;
create trigger organization_invitations_updated_at before update on public.organization_invitations
  for each row execute function public.set_updated_at();
create index idx_org_invitations_org on public.organization_invitations(organization_id);
create index idx_org_invitations_email on public.organization_invitations(email);
create index idx_org_invitations_org_email on public.organization_invitations(organization_id, email);

-- ============================================================
-- organization_settings
-- ============================================================
create table public.organization_settings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations(id) on delete cascade,
  allow_member_project_creation boolean not null default true,
  allow_manual_time boolean not null default true,
  allow_tracking_without_task boolean not null default false,
  allow_member_time_editing boolean not null default true,
  require_timesheet_approval boolean not null default false,
  default_weekly_capacity_minutes integer not null default 2400,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.organization_settings to authenticated;
grant all on public.organization_settings to service_role;
alter table public.organization_settings enable row level security;
create trigger organization_settings_updated_at before update on public.organization_settings
  for each row execute function public.set_updated_at();

-- ============================================================
-- member_work_settings
-- ============================================================
create table public.member_work_settings (
  id uuid primary key default gen_random_uuid(),
  organization_membership_id uuid not null unique references public.organization_memberships(id) on delete cascade,
  weekly_capacity_minutes integer not null default 2400,
  billable_rate numeric(12,2),
  cost_rate numeric(12,2),
  timezone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.member_work_settings to authenticated;
grant all on public.member_work_settings to service_role;
alter table public.member_work_settings enable row level security;
create trigger member_work_settings_updated_at before update on public.member_work_settings
  for each row execute function public.set_updated_at();

-- ============================================================
-- external_entity_mappings
-- ============================================================
create table public.external_entity_mappings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  integration_connection_id uuid not null references public.integration_connections(id) on delete cascade,
  entity_type text not null,
  internal_entity_id uuid not null,
  external_id text not null,
  external_parent_id text,
  external_url text,
  sync_metadata jsonb,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (integration_connection_id, entity_type, external_id),
  unique (integration_connection_id, entity_type, internal_entity_id)
);
grant select, insert, update, delete on public.external_entity_mappings to authenticated;
grant all on public.external_entity_mappings to service_role;
alter table public.external_entity_mappings enable row level security;
create trigger external_entity_mappings_updated_at before update on public.external_entity_mappings
  for each row execute function public.set_updated_at();
create index idx_external_mappings_org on public.external_entity_mappings(organization_id);

-- ============================================================
-- organization_subscriptions
-- ============================================================
create table public.organization_subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null unique references public.organizations(id) on delete cascade,
  provider text,
  provider_customer_id text,
  provider_subscription_id text,
  plan_key text,
  status text,
  seat_quantity integer,
  current_period_start timestamptz,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.organization_subscriptions to authenticated;
grant all on public.organization_subscriptions to service_role;
alter table public.organization_subscriptions enable row level security;
create trigger organization_subscriptions_updated_at before update on public.organization_subscriptions
  for each row execute function public.set_updated_at();

-- ============================================================
-- demo tenant seed (idempotent)
-- ============================================================
insert into public.organizations (name, slug, status, default_timezone, default_currency)
values ('Timeflow Demo Organization', 'timeflow-demo', 'active', 'UTC', 'USD')
on conflict (slug) do nothing;

insert into public.workspaces (organization_id, name, slug, description, timezone, currency, week_start)
select o.id, 'Main Workspace', 'main', 'Temporary demo workspace until onboarding exists.', 'UTC', 'USD', 1
from public.organizations o
where o.slug = 'timeflow-demo'
on conflict (organization_id, slug) do nothing;

insert into public.organization_settings (organization_id)
select o.id from public.organizations o where o.slug = 'timeflow-demo'
on conflict (organization_id) do nothing;
