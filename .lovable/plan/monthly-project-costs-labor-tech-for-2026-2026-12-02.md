# Monthly project costs (labor + tech) for 2026

## Current state (confirmed)

- There is no monthly rate or rate history today. `member_work_settings` has an hourly `cost_rate`, readable by the member themself and by owner/admin, and the dashboard uses it for its profitability panel. It is left untouched; the new costs feature uses only the new `member_rates` table.
- Currency: `workspaces.currency` already exists, so it becomes the workspace currency (no new setting).
- Expenses: the `expenses` table already has `project_id`, `expense_date`, `amount`, `category_id`, `description`, `count_as_cost`, and Owner/Manager access rules. It has 0 rows today and no vendor field.

## Decision: extend Expenses for tech costs (no new table)

Tech costs are project expenses with `count_as_cost = true`, so they're one record type. They also show up in the existing Expenses page and budgets, and access rules are already Owner/Manager.
- Add a nullable `vendor` column to `expenses`.
- A tech cost's month is the month of its `expense_date`. The project entry form picks a month and stores its 1st.
- Category uses existing expense categories. A "Tech" category is offered by default but not forced.
- Notes use the existing `description` field.
- Before building: check that the current insert policy allows managers. If it is owner/admin-only, widen inserts to owner/manager for project-linked expenses only.

## Formula

For project P and month M:

```text
labor(P, M) = Σ over members m:  rate(m, M) × hours(m, P, M) / hours(m, all projects, M)
tech(P, M)  = Σ expenses on P with count_as_cost and expense_date in M
cost(P, M)  = labor(P, M) + tech(P, M)
```

- `hours` = all logged time (any approval status, entries not deleted, running timers excluded), bucketed by `entry_date`.
- A member's total hours count across **all workspaces** in the organization, so a rate is never allocated twice. Each workspace's report shows only its own projects' share.
- Time with no project counts in the total but allocates to no project. That share shows as "Unallocated (no project)" so totals reconcile.
- A member with 0 hours in M allocates nothing.
- `rate(m, M)` is the rate whose `effective_from ≤ first day of M` and (`effective_to` is null or ≥ last day of M). Dates are stored as whole months (from = 1st, to = last day), checked by a trigger, and ranges for a member can't overlap. A rate effective from April applies from April's column onward.
- Rates in a currency other than the workspace currency are skipped and counted in a warning banner ("2 rates not in USD were skipped").
- Internal projects get costs exactly like client projects.

## Worked example (March 2026, workspace currency USD)

```text
Rates:  Alice 6,000/mo   Bob 4,000/mo (5,000 from 2026-04-01)   Cara 5,000/mo
March hours:
  Alice  P1 100h, P2 60h, Internal 40h      total 200h
  Bob    P1 80h                             total 80h
  Cara   none                               total 0h
Tech:   P1 hosting 500,  P2 API licence 250

Alice:  P1 6000×100/200 = 3,000   P2 6000×60/200 = 1,800   Internal 6000×40/200 = 1,200
Bob:    P1 4000×80/80   = 4,000
Cara:   0h → allocates nothing

P1        labor 7,000 + tech 500 = 7,500
P2        labor 1,800 + tech 250 = 2,050
Internal  labor 1,200 + tech 0   = 1,200
Total labor 10,000 = Alice 6,000 + Bob 4,000 (fully allocated)

April: Bob with the same 80h on P1 → P1 labor from Bob = 5,000 (new rate)
```

These numbers become the unit test for the formula mirror.

## Data and security

- New table `member_rates(id, organization_id, membership_id, monthly_rate numeric > 0, currency text, effective_from date, effective_to date null, created_by, timestamps)`.
- Grants go to `authenticated` and `service_role` only. RLS for SELECT/INSERT/UPDATE/DELETE: `private.has_org_role(organization_id, ['owner'])` only, so managers, members and guests get zero rows.
- Rates never leave the database except to owners:
  - `project_costs` and `project_cost_breakdown` are definer RPCs that raise "permission denied" unless the caller is an org owner.
  - `report_hours`, the CSVs, `member_monthly_hours` and every other existing RPC never read `member_rates`. A test greps migrations and `src/` to guard this.
  - Member and project APIs never join it.

## RPC signatures

```text
project_costs(p_workspace_id uuid, p_year int)
  returns table(project_id uuid, project_name text, project_type project_type,
                project_archived boolean, client_id uuid, client_name text,
                month date, labor_cost numeric, tech_cost numeric, total_cost numeric,
                currency text, skipped_rate_count int)
  -- owner only; one row per project × month with any cost; includes archived/deleted projects

project_cost_breakdown(p_workspace_id uuid, p_project_id uuid, p_month date)
  returns table(membership_id uuid, member_name text, monthly_rate numeric,
                project_hours numeric, total_hours numeric, fraction numeric,
                labor_cost numeric)
  -- owner only; the drill-down that explains each labor number
```

## UI

- **Settings → Members (owner only):** a "Monthly rate" section in the member detail with a rate history list and an "Add rate" form (amount, effective month, optional end month). Hidden entirely for everyone else.
- **Project page → new "Costs" tab (Owner/Manager):** tech-cost list for the project plus an Add/Edit/Delete form (month, amount, category, vendor, notes) with the existing confirmation dialog for deletes. Managers see only tech costs, never labor.
- **Finance → "Project costs" report (owner only):**
  - Year selector (default 2026); rows = projects, 12 month columns plus a total; labor/tech toggle (Total / Labor / Tech); a totals row.
  - A "By client" rollup (client projects grouped by client, internal projects grouped under "Internal").
  - Clicking a cell opens a drawer with the per-member breakdown (rate, hours on project, total hours, fraction, cost) plus the tech items for that month.
  - Owner-only CSV export from the same RPC rows.
  - Loading and explanatory empty states ("No rates set — add monthly rates in Settings → Members").
- Navigation entry and route are hidden for non-owners. A direct visit shows the existing no-permission state.

## Technical details

- One migration:
  - `member_rates` + grants + RLS + month/overlap validation trigger.
  - `expenses.vendor`.
  - The manager insert policy change for project expenses, only if needed.
  - The `project_costs` and `project_cost_breakdown` functions.
  - An index on `member_rates(membership_id, effective_from)`.
- New `src/lib/costs/api.ts`: rates CRUD (owner), tech costs on top of the expenses API, both RPCs, and a pure `allocateLabor()` mirror for tests.
- New route `src/routes/finance.costs.tsx`; edits to the project page (Costs tab), member detail (rates), nav config (owner-only entry) and the expense form (vendor field).
- Tests:
  - the worked example;
  - a mid-year rate change;
  - a member with zero hours;
  - unallocated no-project time;
  - a currency mismatch is skipped;
  - a guard test that no other migration or `src` file reads `member_rates`.
- AGENTS.md: rates are owner-only in `member_rates`, and costs come only from the two owner-only RPCs, never stored.

## Manual verification

1. As the owner: add the example rates and hours, and confirm March P1 = 7,500, P2 = 2,050, Internal = 1,200.
2. Bob's April rate change shows from April.
3. As a manager: no Project costs page, no rate fields; the project Costs tab shows tech costs only; calling `project_costs` returns permission denied.
4. As a member: none of it is visible.
5. Report CSVs don't include any rate column.
