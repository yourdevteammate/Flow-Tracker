-- Phase A: card statement staging
create table public.card_statement_imports (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  file_name text not null default '',
  column_mapping jsonb not null default '{}'::jsonb,
  row_count int not null default 0,
  inserted_count int not null default 0,
  duplicate_count int not null default 0,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index card_statement_imports_ws_idx on public.card_statement_imports (workspace_id, created_at desc);
create index card_statement_imports_org_idx on public.card_statement_imports (organization_id);

create table public.card_statement_transactions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  import_id uuid not null references public.card_statement_imports(id) on delete cascade,
  txn_date date not null,
  description text not null,
  vendor text,
  amount numeric(14,2) not null,
  currency text,
  dedupe_hash text not null,
  status text not null default 'pending' check (status in ('pending','assigned','non_project','ignored')),
  expense_ids uuid[] not null default '{}',
  assigned_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, dedupe_hash)
);
create index card_txn_ws_status_idx on public.card_statement_transactions (workspace_id, status, txn_date);
create index card_txn_import_idx on public.card_statement_transactions (import_id);

create table public.card_assignment_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  match_type text not null check (match_type in ('vendor_equals','description_contains')),
  pattern text not null check (char_length(pattern) between 2 and 200),
  allocations jsonb not null,
  category_id uuid not null references public.expense_categories(id) on delete cascade,
  count_as_cost boolean not null default true,
  priority int not null default 0,
  times_used int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, match_type, pattern)
);
create index card_rules_org_idx on public.card_assignment_rules (organization_id);
create index card_rules_cat_idx on public.card_assignment_rules (category_id);

grant select on public.card_statement_imports, public.card_statement_transactions to authenticated;
grant select, delete on public.card_assignment_rules to authenticated;
grant all on public.card_statement_imports, public.card_statement_transactions, public.card_assignment_rules to service_role;
alter table public.card_statement_imports enable row level security;
alter table public.card_statement_transactions enable row level security;
alter table public.card_assignment_rules enable row level security;
create policy card_imports_owner_select on public.card_statement_imports for select to authenticated
  using (private.has_org_role(organization_id, array['owner']));
create policy card_txn_owner_select on public.card_statement_transactions for select to authenticated
  using (private.has_org_role(organization_id, array['owner']));
create policy card_rules_owner_select on public.card_assignment_rules for select to authenticated
  using (private.has_org_role(organization_id, array['owner']));
create policy card_rules_owner_delete on public.card_assignment_rules for delete to authenticated
  using (private.has_org_role(organization_id, array['owner']));

-- Client on expenses (client-only assignments)
alter table public.expenses add column if not exists client_id uuid references public.clients(id) on delete set null;
create index if not exists expenses_client_idx on public.expenses (client_id);

create or replace function private.validate_expense_client()
returns trigger language plpgsql set search_path = '' as $$
declare v_pc uuid;
begin
  if new.client_id is null then return new; end if;
  if not exists (select 1 from public.clients c where c.id = new.client_id and c.workspace_id = new.workspace_id) then
    raise exception 'Client is not in this workspace' using errcode = '22023';
  end if;
  if new.project_id is not null then
    select p.client_id into v_pc from public.projects p where p.id = new.project_id;
    if v_pc is distinct from new.client_id then
      raise exception 'Client must match the project''s client' using errcode = '22023';
    end if;
  end if;
  return new;
end $$;
create trigger expenses_validate_client before insert or update of client_id, project_id on public.expenses
  for each row execute function private.validate_expense_client();

create or replace function private.card_norm(_t text)
returns text language sql immutable set search_path = '' as $$
  select lower(regexp_replace(btrim(coalesce(_t, '')), '\s+', ' ', 'g'))
$$;

create or replace function private.card_hash(_d date, _amount numeric, _desc text)
returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(_d::text || '|' || round(_amount, 2)::text || '|' || private.card_norm(_desc), 'UTF8')), 'hex')
$$;

create or replace function public.import_card_transactions(p_workspace_id uuid, p_file_name text, p_mapping jsonb, p_rows jsonb)
returns table(import_id uuid, inserted int, duplicates int)
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_import uuid; v_total int; v_ins int;
begin
  v_org := private.cost_owner_org(p_workspace_id);
  if jsonb_typeof(p_rows) <> 'array' then raise exception 'Rows must be a list' using errcode = '22023'; end if;
  v_total := jsonb_array_length(p_rows);
  if v_total = 0 or v_total > 5000 then raise exception 'Import between 1 and 5000 rows' using errcode = '22023'; end if;
  insert into public.card_statement_imports (organization_id, workspace_id, file_name, column_mapping, row_count)
  values (v_org, p_workspace_id, left(coalesce(p_file_name, ''), 200), coalesce(p_mapping, '{}'::jsonb), v_total)
  returning id into v_import;
  insert into public.card_statement_transactions (organization_id, workspace_id, import_id, txn_date, description, vendor, amount, currency, dedupe_hash)
  select v_org, p_workspace_id, v_import, (r->>'date')::date, left(btrim(r->>'description'), 500),
    nullif(left(btrim(coalesce(r->>'vendor', '')), 200), ''), round((r->>'amount')::numeric, 2),
    nullif(upper(btrim(coalesce(r->>'currency', ''))), ''),
    private.card_hash((r->>'date')::date, (r->>'amount')::numeric, r->>'description')
  from jsonb_array_elements(p_rows) r
  where coalesce(btrim(r->>'description'), '') <> ''
  on conflict (organization_id, dedupe_hash) do nothing;
  get diagnostics v_ins = row_count;
  update public.card_statement_imports set inserted_count = v_ins, duplicate_count = v_total - v_ins where id = v_import;
  return query select v_import, v_ins, v_total - v_ins;
end $$;

create or replace function public.assign_card_transaction(p_transaction_id uuid, p_allocations jsonb, p_category_id uuid,
  p_count_as_cost boolean default true, p_remember boolean default false, p_rule_id uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare t record; v_mid uuid; v_n int; v_total numeric := 0; v_group uuid; v_ids uuid[] := '{}';
  v_alloc jsonb; v_i int := 0; v_share numeric; v_used numeric := 0; v_pid uuid; v_cid uuid; v_pct numeric; v_id uuid;
begin
  select * into t from public.card_statement_transactions where id = p_transaction_id for update;
  if t.id is null then raise exception 'Transaction not found' using errcode = '22023'; end if;
  perform private.cost_owner_org(t.workspace_id);
  if t.status = 'assigned' then raise exception 'Transaction is already assigned; unassign it first' using errcode = '22023'; end if;
  if t.amount <= 0 then raise exception 'Only charges (positive amounts) can be assigned' using errcode = '22023'; end if;
  if not exists (select 1 from public.expense_categories c where c.id = p_category_id and c.workspace_id = t.workspace_id) then
    raise exception 'Choose an expense category' using errcode = '22023';
  end if;
  if jsonb_typeof(p_allocations) <> 'array' then raise exception 'Allocations must be a list' using errcode = '22023'; end if;
  v_n := jsonb_array_length(p_allocations);
  if v_n < 1 or v_n > 20 then raise exception 'Use 1 to 20 allocations' using errcode = '22023'; end if;
  for v_alloc in select * from jsonb_array_elements(p_allocations) loop
    v_pct := (v_alloc->>'percent')::numeric;
    if v_pct is null or v_pct <= 0 or v_pct > 100 then raise exception 'Each split must be above 0%% and at most 100%%' using errcode = '22023'; end if;
    if nullif(v_alloc->>'project_id', '') is null and nullif(v_alloc->>'client_id', '') is null then
      raise exception 'Each split needs a client or a project' using errcode = '22023';
    end if;
    v_total := v_total + v_pct;
  end loop;
  if abs(v_total - 100) > 0.01 then raise exception 'Splits must total 100%%' using errcode = '22023'; end if;
  v_mid := private.current_membership_id(t.organization_id);
  v_group := case when v_n > 1 then gen_random_uuid() else null end;
  for v_alloc in select * from jsonb_array_elements(p_allocations) loop
    v_i := v_i + 1;
    v_pct := (v_alloc->>'percent')::numeric;
    v_pid := nullif(v_alloc->>'project_id', '')::uuid;
    v_cid := nullif(v_alloc->>'client_id', '')::uuid;
    if v_pid is not null then
      select p.client_id into v_cid from public.projects p where p.id = v_pid and p.workspace_id = t.workspace_id and p.deleted_at is null;
      if not found then raise exception 'Project is not in this workspace' using errcode = '22023'; end if;
    end if;
    v_share := case when v_i = v_n then t.amount - v_used else round(t.amount * v_pct / 100, 2) end;
    v_used := v_used + v_share;
    insert into public.expenses (organization_id, workspace_id, expense_date, category_id, project_id, client_id,
      organization_membership_id, created_by_membership_id, name, description, vendor, amount, quantity, billable,
      count_as_cost, split_group_id, split_percent)
    values (t.organization_id, t.workspace_id, t.txn_date, p_category_id, v_pid, v_cid, v_mid, v_mid,
      left(coalesce(t.vendor, t.description), 200), t.description, t.vendor, v_share, 1, false,
      coalesce(p_count_as_cost, true), v_group, case when v_n > 1 then v_pct else null end)
    returning id into v_id;
    v_ids := v_ids || v_id;
  end loop;
  update public.card_statement_transactions set status = 'assigned', expense_ids = v_ids, assigned_at = now(), updated_at = now()
   where id = t.id;
  if p_rule_id is not null then
    update public.card_assignment_rules set times_used = times_used + 1, updated_at = now()
     where id = p_rule_id and workspace_id = t.workspace_id;
  end if;
  if p_remember then
    insert into public.card_assignment_rules (organization_id, workspace_id, match_type, pattern, allocations, category_id, count_as_cost, times_used)
    values (t.organization_id, t.workspace_id, 'vendor_equals', left(private.card_norm(coalesce(t.vendor, t.description)), 200),
      p_allocations, p_category_id, coalesce(p_count_as_cost, true), 1)
    on conflict (workspace_id, match_type, pattern) do update set allocations = excluded.allocations,
      category_id = excluded.category_id, count_as_cost = excluded.count_as_cost, updated_at = now();
  end if;
end $$;

create or replace function public.set_card_transaction_status(p_transaction_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare t record;
begin
  select * into t from public.card_statement_transactions where id = p_transaction_id for update;
  if t.id is null then raise exception 'Transaction not found' using errcode = '22023'; end if;
  perform private.cost_owner_org(t.workspace_id);
  if p_status not in ('pending','non_project','ignored') then raise exception 'Invalid status' using errcode = '22023'; end if;
  if t.status = 'assigned' then
    delete from public.expenses where id = any(t.expense_ids) and workspace_id = t.workspace_id;
  end if;
  update public.card_statement_transactions set status = p_status, expense_ids = '{}',
    assigned_at = case when p_status = 'pending' then null else now() end, updated_at = now()
   where id = t.id;
end $$;

create or replace function public.save_card_rule(p_workspace_id uuid, p_rule_id uuid, p_match_type text, p_pattern text,
  p_allocations jsonb, p_category_id uuid, p_count_as_cost boolean, p_priority int)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_id uuid; v_total numeric;
begin
  v_org := private.cost_owner_org(p_workspace_id);
  select coalesce(sum((a->>'percent')::numeric), 0) into v_total from jsonb_array_elements(p_allocations) a;
  if abs(v_total - 100) > 0.01 then raise exception 'Splits must total 100%%' using errcode = '22023'; end if;
  if not exists (select 1 from public.expense_categories c where c.id = p_category_id and c.workspace_id = p_workspace_id) then
    raise exception 'Choose an expense category' using errcode = '22023';
  end if;
  if p_rule_id is null then
    insert into public.card_assignment_rules (organization_id, workspace_id, match_type, pattern, allocations, category_id, count_as_cost, priority)
    values (v_org, p_workspace_id, p_match_type, private.card_norm(p_pattern), p_allocations, p_category_id, coalesce(p_count_as_cost, true), coalesce(p_priority, 0))
    returning id into v_id;
  else
    update public.card_assignment_rules set match_type = p_match_type, pattern = private.card_norm(p_pattern),
      allocations = p_allocations, category_id = p_category_id, count_as_cost = coalesce(p_count_as_cost, true),
      priority = coalesce(p_priority, 0), updated_at = now()
     where id = p_rule_id and workspace_id = p_workspace_id returning id into v_id;
  end if;
  return v_id;
end $$;

create or replace function public.suggest_card_assignments(p_workspace_id uuid)
returns table(transaction_id uuid, rule_id uuid, match_type text, pattern text, allocations jsonb, category_id uuid, count_as_cost boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.cost_owner_org(p_workspace_id);
  return query
  select t.id, r.id, r.match_type, r.pattern, r.allocations, r.category_id, r.count_as_cost
  from public.card_statement_transactions t
  cross join lateral (
    select * from public.card_assignment_rules r
    where r.workspace_id = t.workspace_id
      and ((r.match_type = 'vendor_equals' and r.pattern = private.card_norm(coalesce(t.vendor, t.description)))
        or (r.match_type = 'description_contains' and position(r.pattern in private.card_norm(t.description)) > 0))
    order by r.priority desc, (r.match_type = 'vendor_equals') desc, r.times_used desc, r.created_at
    limit 1) r
  where t.workspace_id = p_workspace_id and t.status = 'pending' and t.amount > 0;
end $$;

-- Phase C: Stripe (read-only mirror)
create table public.stripe_sync_state (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  last_synced_at timestamptz,
  last_error text,
  customer_count int not null default 0,
  charge_count int not null default 0,
  updated_at timestamptz not null default now()
);
create index stripe_sync_state_ws_idx on public.stripe_sync_state (workspace_id);

create table public.stripe_customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  stripe_customer_id text not null,
  name text,
  email text,
  client_id uuid references public.clients(id) on delete set null,
  synced_at timestamptz not null default now(),
  unique (organization_id, stripe_customer_id)
);
create index stripe_customers_ws_idx on public.stripe_customers (workspace_id);
create index stripe_customers_client_idx on public.stripe_customers (client_id);

create table public.stripe_charges (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  stripe_charge_id text not null,
  stripe_customer_id text,
  amount numeric(14,2) not null,
  currency text not null,
  paid_at timestamptz not null,
  status text not null,
  paid boolean not null default false,
  refunded boolean not null default false,
  synced_at timestamptz not null default now(),
  unique (organization_id, stripe_charge_id)
);
create index stripe_charges_customer_idx on public.stripe_charges (organization_id, stripe_customer_id, paid_at);

grant select on public.stripe_sync_state, public.stripe_customers, public.stripe_charges to authenticated;
grant all on public.stripe_sync_state, public.stripe_customers, public.stripe_charges to service_role;
alter table public.stripe_sync_state enable row level security;
alter table public.stripe_customers enable row level security;
alter table public.stripe_charges enable row level security;
create policy stripe_state_owner_select on public.stripe_sync_state for select to authenticated
  using (private.has_org_role(organization_id, array['owner']));
create policy stripe_customers_owner_select on public.stripe_customers for select to authenticated
  using (private.has_org_role(organization_id, array['owner']));
create policy stripe_charges_owner_select on public.stripe_charges for select to authenticated
  using (private.has_org_role(organization_id, array['owner']));

alter table public.projects add column if not exists start_date_source text check (start_date_source in ('manual','stripe'));
alter table public.projects add column if not exists stripe_suggestion_excluded boolean not null default false;
alter table public.projects add column if not exists stripe_exception_reason text;
update public.projects set start_date_source = 'manual' where start_date is not null and start_date_source is null;

create or replace function private.track_project_start_source()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.start_date is distinct from old.start_date then
    if new.start_date is null then new.start_date_source := null;
    elsif current_setting('app.start_date_source', true) = 'stripe' then new.start_date_source := 'stripe';
    else new.start_date_source := 'manual';
    end if;
  end if;
  return new;
end $$;
create trigger projects_track_start_source before insert or update of start_date on public.projects
  for each row execute function private.track_project_start_source();

create or replace function public.assert_finance_owner(p_workspace_id uuid)
returns uuid language plpgsql stable security definer set search_path = '' as $$
begin return private.cost_owner_org(p_workspace_id); end $$;

create or replace function public.set_stripe_customer_client(p_customer_id uuid, p_client_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  select * into c from public.stripe_customers where id = p_customer_id;
  if c.id is null then raise exception 'Stripe customer not found' using errcode = '22023'; end if;
  perform private.cost_owner_org(c.workspace_id);
  if p_client_id is not null and not exists (select 1 from public.clients k where k.id = p_client_id and k.workspace_id = c.workspace_id) then
    raise exception 'Client is not in this workspace' using errcode = '22023';
  end if;
  update public.stripe_customers set client_id = p_client_id where id = c.id;
end $$;

create or replace function public.project_start_suggestions(p_workspace_id uuid)
returns table(project_id uuid, project_name text, client_id uuid, client_name text, suggested_start date,
  current_start date, start_date_source text, excluded boolean, exception_reason text)
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid;
begin
  v_org := private.cost_owner_org(p_workspace_id);
  return query
  select p.id, p.name, c.id, c.name,
    (select min((ch.paid_at at time zone 'UTC')::date) from public.stripe_charges ch
       join public.stripe_customers sc on sc.organization_id = ch.organization_id and sc.stripe_customer_id = ch.stripe_customer_id
      where ch.organization_id = v_org and sc.client_id = p.client_id and ch.paid and ch.status = 'succeeded' and not ch.refunded),
    p.start_date, p.start_date_source, p.stripe_suggestion_excluded, p.stripe_exception_reason
  from public.projects p join public.clients c on c.id = p.client_id
  where p.workspace_id = p_workspace_id and p.deleted_at is null and p.project_type = 'client';
end $$;

create or replace function public.accept_start_suggestion(p_project_id uuid)
returns date language plpgsql security definer set search_path = '' as $$
declare p record; v_date date; v_org uuid;
begin
  select * into p from public.projects where id = p_project_id and deleted_at is null for update;
  if p.id is null then raise exception 'Project not found' using errcode = '22023'; end if;
  v_org := private.cost_owner_org(p.workspace_id);
  if p.stripe_suggestion_excluded then raise exception 'This project is excluded from Stripe suggestions' using errcode = '22023'; end if;
  if p.start_date_source = 'manual' then raise exception 'A manually set start date always wins; clear it first to accept a suggestion' using errcode = '22023'; end if;
  select min((ch.paid_at at time zone 'UTC')::date) into v_date from public.stripe_charges ch
    join public.stripe_customers sc on sc.organization_id = ch.organization_id and sc.stripe_customer_id = ch.stripe_customer_id
   where ch.organization_id = v_org and sc.client_id = p.client_id and ch.paid and ch.status = 'succeeded' and not ch.refunded;
  if v_date is null then raise exception 'No Stripe payment found for this client' using errcode = '22023'; end if;
  perform set_config('app.start_date_source', 'stripe', true);
  update public.projects set start_date = v_date, updated_at = now() where id = p.id;
  perform set_config('app.start_date_source', '', true);
  perform private.project_audit(p.id, 'project_start_from_stripe', jsonb_build_object('start_date', p.start_date), jsonb_build_object('start_date', v_date));
  return v_date;
end $$;

create or replace function public.set_project_start_exception(p_project_id uuid, p_excluded boolean, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare p record;
begin
  select * into p from public.projects where id = p_project_id and deleted_at is null;
  if p.id is null then raise exception 'Project not found' using errcode = '22023'; end if;
  perform private.cost_owner_org(p.workspace_id);
  if p_excluded and char_length(btrim(coalesce(p_reason, ''))) not between 1 and 200 then
    raise exception 'Give a short reason (up to 200 characters)' using errcode = '22023';
  end if;
  update public.projects set stripe_suggestion_excluded = p_excluded,
    stripe_exception_reason = case when p_excluded then btrim(p_reason) else null end, updated_at = now()
   where id = p.id;
  perform private.project_audit(p.id, 'project_start_exception',
    jsonb_build_object('excluded', p.stripe_suggestion_excluded, 'reason', p.stripe_exception_reason),
    jsonb_build_object('excluded', p_excluded, 'reason', case when p_excluded then btrim(p_reason) end));
end $$;

revoke all on function public.import_card_transactions(uuid, text, jsonb, jsonb) from public, anon;
revoke all on function public.assign_card_transaction(uuid, jsonb, uuid, boolean, boolean, uuid) from public, anon;
revoke all on function public.set_card_transaction_status(uuid, text) from public, anon;
revoke all on function public.save_card_rule(uuid, uuid, text, text, jsonb, uuid, boolean, int) from public, anon;
revoke all on function public.suggest_card_assignments(uuid) from public, anon;
revoke all on function public.assert_finance_owner(uuid) from public, anon;
revoke all on function public.set_stripe_customer_client(uuid, uuid) from public, anon;
revoke all on function public.project_start_suggestions(uuid) from public, anon;
revoke all on function public.accept_start_suggestion(uuid) from public, anon;
revoke all on function public.set_project_start_exception(uuid, boolean, text) from public, anon;
grant execute on function public.import_card_transactions(uuid, text, jsonb, jsonb), public.assign_card_transaction(uuid, jsonb, uuid, boolean, boolean, uuid),
  public.set_card_transaction_status(uuid, text), public.save_card_rule(uuid, uuid, text, text, jsonb, uuid, boolean, int),
  public.suggest_card_assignments(uuid), public.assert_finance_owner(uuid), public.set_stripe_customer_client(uuid, uuid),
  public.project_start_suggestions(uuid), public.accept_start_suggestion(uuid), public.set_project_start_exception(uuid, boolean, text)
  to authenticated, service_role;