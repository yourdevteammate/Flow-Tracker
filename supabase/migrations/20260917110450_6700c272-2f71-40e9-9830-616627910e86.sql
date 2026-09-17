create table public.shared_expenses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  title text not null,
  note text,
  amount numeric(14,2) not null check (amount > 0),
  currency text not null default 'USD',
  spent_on date not null default current_date,
  paid_by_membership_id uuid not null references public.organization_memberships(id) on delete cascade,
  created_by_membership_id uuid not null references public.organization_memberships(id) on delete cascade,
  split_method text not null default 'equal' check (split_method in ('equal','amount','percent')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index shared_expenses_workspace_idx on public.shared_expenses(workspace_id, spent_on desc);

create table public.shared_expense_shares (
  id uuid primary key default gen_random_uuid(),
  shared_expense_id uuid not null references public.shared_expenses(id) on delete cascade,
  organization_membership_id uuid not null references public.organization_memberships(id) on delete cascade,
  share_amount numeric(14,2) not null check (share_amount >= 0),
  share_percent numeric(6,3),
  created_at timestamptz not null default now(),
  unique (shared_expense_id, organization_membership_id)
);

create index shared_expense_shares_expense_idx on public.shared_expense_shares(shared_expense_id);

create table public.shared_settlements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  from_membership_id uuid not null references public.organization_memberships(id) on delete cascade,
  to_membership_id uuid not null references public.organization_memberships(id) on delete cascade,
  amount numeric(14,2) not null check (amount > 0),
  settled_on date not null default current_date,
  note text,
  created_by_membership_id uuid not null references public.organization_memberships(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (from_membership_id <> to_membership_id)
);

create index shared_settlements_workspace_idx on public.shared_settlements(workspace_id, settled_on desc);

grant select, insert, update, delete on public.shared_expenses to authenticated;
grant all on public.shared_expenses to service_role;
grant select, insert, update, delete on public.shared_expense_shares to authenticated;
grant all on public.shared_expense_shares to service_role;
grant select, insert, update, delete on public.shared_settlements to authenticated;
grant all on public.shared_settlements to service_role;

alter table public.shared_expenses enable row level security;
alter table public.shared_expense_shares enable row level security;
alter table public.shared_settlements enable row level security;

create trigger shared_expenses_set_updated_at
before update on public.shared_expenses
for each row execute function public.set_updated_at();

create trigger shared_settlements_set_updated_at
before update on public.shared_settlements
for each row execute function public.set_updated_at();

create policy "shared_expenses_select" on public.shared_expenses
for select to authenticated
using (private.can_access_workspace(workspace_id));

create policy "shared_expenses_insert" on public.shared_expenses
for insert to authenticated
with check (
  private.can_access_workspace(workspace_id)
  and created_by_membership_id = private.current_membership_id(organization_id)
);

create policy "shared_expenses_update" on public.shared_expenses
for update to authenticated
using (
  private.can_access_workspace(workspace_id)
  and (
    private.membership_is_self(created_by_membership_id)
    or private.membership_is_self(paid_by_membership_id)
    or private.has_org_role(organization_id, array['owner','admin','manager'])
  )
)
with check (
  private.can_access_workspace(workspace_id)
  and (
    private.membership_is_self(created_by_membership_id)
    or private.membership_is_self(paid_by_membership_id)
    or private.has_org_role(organization_id, array['owner','admin','manager'])
  )
);

create policy "shared_expenses_delete" on public.shared_expenses
for delete to authenticated
using (
  private.can_access_workspace(workspace_id)
  and (
    private.membership_is_self(created_by_membership_id)
    or private.membership_is_self(paid_by_membership_id)
    or private.has_org_role(organization_id, array['owner','admin','manager'])
  )
);

create policy "shared_expense_shares_select" on public.shared_expense_shares
for select to authenticated
using (exists (
  select 1 from public.shared_expenses e
  where e.id = shared_expense_id and private.can_access_workspace(e.workspace_id)
));

create policy "shared_expense_shares_write" on public.shared_expense_shares
for all to authenticated
using (exists (
  select 1 from public.shared_expenses e
  where e.id = shared_expense_id
    and private.can_access_workspace(e.workspace_id)
    and (
      private.membership_is_self(e.created_by_membership_id)
      or private.membership_is_self(e.paid_by_membership_id)
      or private.has_org_role(e.organization_id, array['owner','admin','manager'])
    )
))
with check (exists (
  select 1 from public.shared_expenses e
  where e.id = shared_expense_id
    and private.can_access_workspace(e.workspace_id)
    and (
      private.membership_is_self(e.created_by_membership_id)
      or private.membership_is_self(e.paid_by_membership_id)
      or private.has_org_role(e.organization_id, array['owner','admin','manager'])
    )
));

create policy "shared_settlements_select" on public.shared_settlements
for select to authenticated
using (private.can_access_workspace(workspace_id));

create policy "shared_settlements_insert" on public.shared_settlements
for insert to authenticated
with check (
  private.can_access_workspace(workspace_id)
  and created_by_membership_id = private.current_membership_id(organization_id)
  and (
    private.membership_is_self(from_membership_id)
    or private.membership_is_self(to_membership_id)
    or private.has_org_role(organization_id, array['owner','admin','manager'])
  )
);

create policy "shared_settlements_update" on public.shared_settlements
for update to authenticated
using (
  private.can_access_workspace(workspace_id)
  and (
    private.membership_is_self(created_by_membership_id)
    or private.has_org_role(organization_id, array['owner','admin','manager'])
  )
)
with check (
  private.can_access_workspace(workspace_id)
  and (
    private.membership_is_self(created_by_membership_id)
    or private.has_org_role(organization_id, array['owner','admin','manager'])
  )
);

create policy "shared_settlements_delete" on public.shared_settlements
for delete to authenticated
using (
  private.can_access_workspace(workspace_id)
  and (
    private.membership_is_self(created_by_membership_id)
    or private.has_org_role(organization_id, array['owner','admin','manager'])
  )
);

create or replace function public.save_shared_expense(p_expense jsonb, p_shares jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid := nullif(p_expense->>'id','')::uuid;
  v_org uuid := (p_expense->>'organization_id')::uuid;
  v_workspace uuid := (p_expense->>'workspace_id')::uuid;
  v_amount numeric(14,2) := round((p_expense->>'amount')::numeric, 2);
  v_method text := coalesce(p_expense->>'split_method','equal');
  v_paid_by uuid := (p_expense->>'paid_by_membership_id')::uuid;
  v_me uuid := private.current_membership_id(v_org);
  v_total numeric(14,2);
  v_bad int;
begin
  if v_me is null then
    raise exception 'Not a member of this organization';
  end if;
  if not private.can_access_workspace(v_workspace) then
    raise exception 'No access to this workspace';
  end if;
  if v_amount is null or v_amount <= 0 then
    raise exception 'Amount must be greater than zero';
  end if;
  if v_method not in ('equal','amount','percent') then
    raise exception 'Unknown split method';
  end if;
  if jsonb_array_length(p_shares) = 0 then
    raise exception 'Select at least one person';
  end if;

  select count(*) into v_bad
  from jsonb_array_elements(p_shares) s
  where not exists (
    select 1 from public.organization_memberships m
    where m.id = (s->>'organization_membership_id')::uuid
      and m.organization_id = v_org
      and m.status = 'active'
  );
  if v_bad > 0 then
    raise exception 'One or more selected people are not active in this organization';
  end if;

  if not exists (
    select 1 from public.organization_memberships m
    where m.id = v_paid_by and m.organization_id = v_org and m.status = 'active'
  ) then
    raise exception 'The payer is not an active member';
  end if;

  select round(sum((s->>'share_amount')::numeric), 2) into v_total
  from jsonb_array_elements(p_shares) s;

  if abs(coalesce(v_total,0) - v_amount) > 0.01 then
    raise exception 'Shares must add up to the total amount';
  end if;

  if v_id is null then
    insert into public.shared_expenses (
      organization_id, workspace_id, title, note, amount, currency, spent_on,
      paid_by_membership_id, created_by_membership_id, split_method
    ) values (
      v_org, v_workspace,
      coalesce(nullif(p_expense->>'title',''), 'Shared expense'),
      nullif(p_expense->>'note',''),
      v_amount,
      coalesce(nullif(p_expense->>'currency',''), 'USD'),
      coalesce((p_expense->>'spent_on')::date, current_date),
      v_paid_by, v_me, v_method
    ) returning id into v_id;
  else
    if not exists (
      select 1 from public.shared_expenses e
      where e.id = v_id
        and e.organization_id = v_org
        and private.can_access_workspace(e.workspace_id)
        and (
          private.membership_is_self(e.created_by_membership_id)
          or private.membership_is_self(e.paid_by_membership_id)
          or private.has_org_role(e.organization_id, array['owner','admin','manager'])
        )
    ) then
      raise exception 'You cannot edit this expense';
    end if;

    update public.shared_expenses set
      workspace_id = v_workspace,
      title = coalesce(nullif(p_expense->>'title',''), 'Shared expense'),
      note = nullif(p_expense->>'note',''),
      amount = v_amount,
      currency = coalesce(nullif(p_expense->>'currency',''), 'USD'),
      spent_on = coalesce((p_expense->>'spent_on')::date, current_date),
      paid_by_membership_id = v_paid_by,
      split_method = v_method
    where id = v_id;

    delete from public.shared_expense_shares where shared_expense_id = v_id;
  end if;

  insert into public.shared_expense_shares (
    shared_expense_id, organization_membership_id, share_amount, share_percent
  )
  select v_id,
         (s->>'organization_membership_id')::uuid,
         round((s->>'share_amount')::numeric, 2),
         nullif(s->>'share_percent','')::numeric
  from jsonb_array_elements(p_shares) s;

  return v_id;
end;
$$;

revoke all on function public.save_shared_expense(jsonb, jsonb) from public, anon;
grant execute on function public.save_shared_expense(jsonb, jsonb) to authenticated;