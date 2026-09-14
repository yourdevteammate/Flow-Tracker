create table public.time_off_types (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  kind text not null check (kind in ('vacation','sick','personal','holiday')),
  color text,
  paid boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, name)
);
grant select, insert, update, delete on public.time_off_types to authenticated;
grant all on public.time_off_types to service_role;
alter table public.time_off_types enable row level security;
create policy time_off_types_select on public.time_off_types for select to authenticated using (private.is_org_member(organization_id));
create policy time_off_types_insert on public.time_off_types for insert to authenticated with check (private.has_org_role(organization_id, array['owner','admin','manager']) and private.can_access_workspace(workspace_id));
create policy time_off_types_update on public.time_off_types for update to authenticated using (private.has_org_role(organization_id, array['owner','admin','manager'])) with check (private.has_org_role(organization_id, array['owner','admin','manager']) and private.can_access_workspace(workspace_id));
create policy time_off_types_delete on public.time_off_types for delete to authenticated using (private.has_org_role(organization_id, array['owner','admin']));
create trigger set_time_off_types_updated_at before update on public.time_off_types for each row execute function public.set_updated_at();

create table public.time_off_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  organization_membership_id uuid not null references public.organization_memberships(id) on delete cascade,
  time_off_type_id uuid not null references public.time_off_types(id),
  start_date date not null,
  end_date date not null,
  portion text not null default 'full' check (portion in ('full','three_quarter','half','quarter','custom')),
  custom_hours numeric,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  note text not null default '',
  reviewed_by_membership_id uuid references public.organization_memberships(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date),
  check (custom_hours is null or custom_hours > 0)
);
grant select, insert, update, delete on public.time_off_requests to authenticated;
grant all on public.time_off_requests to service_role;
alter table public.time_off_requests enable row level security;
create policy time_off_requests_select on public.time_off_requests for select to authenticated using (private.has_org_role(organization_id, array['owner','admin','manager']) or exists (select 1 from public.organization_memberships m where m.id = organization_membership_id and m.user_id = auth.uid() and m.organization_id = organization_id and m.status = 'active'));
create policy time_off_requests_insert on public.time_off_requests for insert to authenticated with check (exists (select 1 from public.organization_memberships m where m.id = organization_membership_id and m.user_id = auth.uid() and m.organization_id = organization_id and m.status = 'active') and private.can_access_workspace(workspace_id) and status = 'pending');
create policy time_off_requests_update on public.time_off_requests for update to authenticated using (private.has_org_role(organization_id, array['owner','admin','manager']) or (status = 'pending' and exists (select 1 from public.organization_memberships m where m.id = organization_membership_id and m.user_id = auth.uid() and m.organization_id = organization_id and m.status = 'active'))) with check (private.has_org_role(organization_id, array['owner','admin','manager']) or (status = 'pending' and exists (select 1 from public.organization_memberships m where m.id = organization_membership_id and m.user_id = auth.uid() and m.organization_id = organization_id and m.status = 'active')));
create policy time_off_requests_delete on public.time_off_requests for delete to authenticated using ((status = 'pending' and exists (select 1 from public.organization_memberships m where m.id = organization_membership_id and m.user_id = auth.uid() and m.organization_id = organization_id and m.status = 'active')) or private.has_org_role(organization_id, array['owner','admin']));
create trigger set_time_off_requests_updated_at before update on public.time_off_requests for each row execute function public.set_updated_at();

create table public.planner_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  organization_membership_id uuid not null references public.organization_memberships(id) on delete cascade,
  kind text not null default 'project' check (kind in ('project','task','time_off')),
  project_id uuid references public.projects(id),
  task_id uuid references public.tasks(id),
  time_off_type_id uuid references public.time_off_types(id),
  start_date date not null,
  end_date date not null,
  hours_per_day numeric not null default 4 check (hours_per_day > 0 and hours_per_day <= 24),
  note text not null default '',
  created_by_membership_id uuid references public.organization_memberships(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date >= start_date)
);
grant select, insert, update, delete on public.planner_assignments to authenticated;
grant all on public.planner_assignments to service_role;
alter table public.planner_assignments enable row level security;
create policy planner_assignments_select on public.planner_assignments for select to authenticated using (private.has_org_role(organization_id, array['owner','admin','manager']) and private.can_access_workspace(workspace_id));
create policy planner_assignments_insert on public.planner_assignments for insert to authenticated with check (private.has_org_role(organization_id, array['owner','admin','manager']) and private.can_access_workspace(workspace_id));
create policy planner_assignments_update on public.planner_assignments for update to authenticated using (private.has_org_role(organization_id, array['owner','admin','manager'])) with check (private.has_org_role(organization_id, array['owner','admin','manager']) and private.can_access_workspace(workspace_id));
create policy planner_assignments_delete on public.planner_assignments for delete to authenticated using (private.has_org_role(organization_id, array['owner','admin','manager']));
create trigger set_planner_assignments_updated_at before update on public.planner_assignments for each row execute function public.set_updated_at();

create table public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  unit_rate numeric,
  unit_label text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, name)
);
grant select, insert, update, delete on public.expense_categories to authenticated;
grant all on public.expense_categories to service_role;
alter table public.expense_categories enable row level security;
create policy expense_categories_select on public.expense_categories for select to authenticated using (private.has_org_role(organization_id, array['owner','admin']));
create policy expense_categories_insert on public.expense_categories for insert to authenticated with check (private.has_org_role(organization_id, array['owner','admin']) and private.can_access_workspace(workspace_id));
create policy expense_categories_update on public.expense_categories for update to authenticated using (private.has_org_role(organization_id, array['owner','admin'])) with check (private.has_org_role(organization_id, array['owner','admin']) and private.can_access_workspace(workspace_id));
create policy expense_categories_delete on public.expense_categories for delete to authenticated using (private.has_org_role(organization_id, array['owner','admin']));
create trigger set_expense_categories_updated_at before update on public.expense_categories for each row execute function public.set_updated_at();

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  expense_date date not null,
  category_id uuid not null references public.expense_categories(id),
  project_id uuid references public.projects(id),
  organization_membership_id uuid references public.organization_memberships(id),
  description text not null default '',
  amount numeric not null check (amount >= 0),
  quantity numeric,
  unit_rate numeric,
  billable boolean not null default true,
  count_as_cost boolean not null default true,
  invoice_id uuid,
  receipt_name text,
  created_by_membership_id uuid references public.organization_memberships(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.expenses to authenticated;
grant all on public.expenses to service_role;
alter table public.expenses enable row level security;
create policy expenses_select on public.expenses for select to authenticated using (private.has_org_role(organization_id, array['owner','admin']));
create policy expenses_insert on public.expenses for insert to authenticated with check (private.has_org_role(organization_id, array['owner','admin']) and private.can_access_workspace(workspace_id));
create policy expenses_update on public.expenses for update to authenticated using (private.has_org_role(organization_id, array['owner','admin'])) with check (private.has_org_role(organization_id, array['owner','admin']) and private.can_access_workspace(workspace_id));
create policy expenses_delete on public.expenses for delete to authenticated using (private.has_org_role(organization_id, array['owner','admin']) and invoice_id is null);
create trigger set_expenses_updated_at before update on public.expenses for each row execute function public.set_updated_at();

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  invoice_number text not null,
  client_id uuid not null references public.clients(id),
  issue_date date not null,
  due_date date not null,
  period_start date,
  period_end date,
  currency text not null,
  tax_rate numeric not null default 0,
  discount_rate numeric not null default 0,
  reference text not null default '',
  notes text not null default '',
  status text not null default 'draft' check (status in ('draft','sent','paid','partially_paid','void')),
  created_by_membership_id uuid references public.organization_memberships(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, invoice_number),
  check (due_date >= issue_date)
);
grant select, insert, update, delete on public.invoices to authenticated;
grant all on public.invoices to service_role;
alter table public.invoices enable row level security;
create policy invoices_select on public.invoices for select to authenticated using (private.has_org_role(organization_id, array['owner','admin']));
create policy invoices_insert on public.invoices for insert to authenticated with check (private.has_org_role(organization_id, array['owner','admin']) and private.can_access_workspace(workspace_id));
create policy invoices_update on public.invoices for update to authenticated using (private.has_org_role(organization_id, array['owner','admin'])) with check (private.has_org_role(organization_id, array['owner','admin']) and private.can_access_workspace(workspace_id));
create policy invoices_delete on public.invoices for delete to authenticated using (private.has_org_role(organization_id, array['owner','admin']) and status = 'draft');
create trigger set_invoices_updated_at before update on public.invoices for each row execute function public.set_updated_at();

alter table public.expenses add constraint expenses_invoice_id_fkey foreign key (invoice_id) references public.invoices(id) on delete set null;

create table public.invoice_projects (
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  project_id uuid not null references public.projects(id),
  created_at timestamptz not null default now(),
  primary key (invoice_id, project_id)
);
grant select, insert, update, delete on public.invoice_projects to authenticated;
grant all on public.invoice_projects to service_role;
alter table public.invoice_projects enable row level security;
create policy invoice_projects_select on public.invoice_projects for select to authenticated using (exists (select 1 from public.invoices i where i.id = invoice_id and private.has_org_role(i.organization_id, array['owner','admin'])));
create policy invoice_projects_insert on public.invoice_projects for insert to authenticated with check (exists (select 1 from public.invoices i where i.id = invoice_id and private.has_org_role(i.organization_id, array['owner','admin'])));
create policy invoice_projects_update on public.invoice_projects for update to authenticated using (exists (select 1 from public.invoices i where i.id = invoice_id and private.has_org_role(i.organization_id, array['owner','admin']))) with check (exists (select 1 from public.invoices i where i.id = invoice_id and private.has_org_role(i.organization_id, array['owner','admin'])));
create policy invoice_projects_delete on public.invoice_projects for delete to authenticated using (exists (select 1 from public.invoices i where i.id = invoice_id and private.has_org_role(i.organization_id, array['owner','admin'])));

create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  description text not null,
  quantity numeric not null default 1,
  rate numeric not null default 0,
  kind text not null default 'manual' check (kind in ('time','expense','manual')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.invoice_items to authenticated;
grant all on public.invoice_items to service_role;
alter table public.invoice_items enable row level security;
create policy invoice_items_select on public.invoice_items for select to authenticated using (exists (select 1 from public.invoices i where i.id = invoice_id and private.has_org_role(i.organization_id, array['owner','admin'])));
create policy invoice_items_insert on public.invoice_items for insert to authenticated with check (exists (select 1 from public.invoices i where i.id = invoice_id and private.has_org_role(i.organization_id, array['owner','admin'])));
create policy invoice_items_update on public.invoice_items for update to authenticated using (exists (select 1 from public.invoices i where i.id = invoice_id and private.has_org_role(i.organization_id, array['owner','admin']))) with check (exists (select 1 from public.invoices i where i.id = invoice_id and private.has_org_role(i.organization_id, array['owner','admin'])));
create policy invoice_items_delete on public.invoice_items for delete to authenticated using (exists (select 1 from public.invoices i where i.id = invoice_id and private.has_org_role(i.organization_id, array['owner','admin'])));
create trigger set_invoice_items_updated_at before update on public.invoice_items for each row execute function public.set_updated_at();

create table public.invoice_payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  payment_date date not null,
  amount numeric not null check (amount > 0),
  note text not null default '',
  created_at timestamptz not null default now()
);
grant select, insert, update, delete on public.invoice_payments to authenticated;
grant all on public.invoice_payments to service_role;
alter table public.invoice_payments enable row level security;
create policy invoice_payments_select on public.invoice_payments for select to authenticated using (exists (select 1 from public.invoices i where i.id = invoice_id and private.has_org_role(i.organization_id, array['owner','admin'])));
create policy invoice_payments_insert on public.invoice_payments for insert to authenticated with check (exists (select 1 from public.invoices i where i.id = invoice_id and private.has_org_role(i.organization_id, array['owner','admin'])));
create policy invoice_payments_update on public.invoice_payments for update to authenticated using (exists (select 1 from public.invoices i where i.id = invoice_id and private.has_org_role(i.organization_id, array['owner','admin']))) with check (exists (select 1 from public.invoices i where i.id = invoice_id and private.has_org_role(i.organization_id, array['owner','admin'])));
create policy invoice_payments_delete on public.invoice_payments for delete to authenticated using (exists (select 1 from public.invoices i where i.id = invoice_id and private.has_org_role(i.organization_id, array['owner','admin'])));

insert into public.time_off_types (organization_id, workspace_id, name, kind, color, paid)
select w.organization_id, w.id, defaults.name, defaults.kind, defaults.color, defaults.paid
from public.workspaces w
cross join (values ('Vacation','vacation','#22c55e',true),('Sick leave','sick','#ef4444',true),('Personal','personal','#3b82f6',true)) as defaults(name,kind,color,paid)
where w.deleted_at is null
on conflict (workspace_id, name) do nothing;

insert into public.expense_categories (organization_id, workspace_id, name)
select w.organization_id, w.id, defaults.name
from public.workspaces w
cross join (values ('Travel'),('Software'),('Equipment'),('Contractors'),('Other')) as defaults(name)
where w.deleted_at is null
on conflict (workspace_id, name) do nothing;

create index time_off_requests_org_workspace_idx on public.time_off_requests(organization_id, workspace_id, start_date);
create index planner_assignments_org_workspace_dates_idx on public.planner_assignments(organization_id, workspace_id, start_date, end_date);
create index expenses_org_workspace_date_idx on public.expenses(organization_id, workspace_id, expense_date);
create index invoices_org_workspace_date_idx on public.invoices(organization_id, workspace_id, issue_date);