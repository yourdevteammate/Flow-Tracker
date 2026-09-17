# Splitwise — shared expenses between people

A new page under Finance where an expense is split between people instead of projects, with a clear "you are owed" / "you owe" picture for every person.

## What people will see

**Finance → Splitwise**, open to everyone in the workspace (not just Owner/Manager).

Top of the page — your own summary:

- **You are owed** — total, with a line per person who owes you.
- **You owe** — total, with a line per person you owe.
- **Net balance** — one number, green when positive, red when negative.

Below that, two tabs:

- **Activity** — every shared expense in this workspace: title, who paid, total, date, and your share ("you owe 1,000" / "you get back 2,000"). Opening one shows the full breakdown per person. The person who added it, plus Owner/Manager, can edit or delete it.
- **Balances** — everyone in the workspace with their net position, so it is easy to see who is square and who is not.

Adding an expense:

1. Title, optional note, amount, date.
2. Who paid (defaults to you).
3. Tick the people involved (yourself included by default).
4. Choose how to split: **Equally**, **By amount**, or **By percentage**. A live preview shows each person's share, and the form only saves when the shares add up to the total (or to 100%).

Settling up:

- A **Settle up** button records "I paid X to Y" (amount, date, optional note). It reduces both people's balances and appears in Activity as a payment.
- Each person can record their own payments; Owner/Manager can record on anyone's behalf.
- Payments can be deleted by the person who recorded them or by Owner/Manager.

Everything is per workspace: switching workspace shows that workspace's expenses and balances only.

## Technical notes

New forward-only migration, following the existing organization/workspace + RLS patterns:

- `shared_expenses` — organization_id, workspace_id, title, note, amount numeric(14,2), currency, spent_on date, paid_by_membership_id, created_by_membership_id, split_method text check in (`equal`,`amount`,`percent`), created_at/updated_at + `set_updated_at` trigger.
- `shared_expense_shares` — shared_expense_id (cascade), organization_membership_id, share_amount numeric(14,2), share_percent numeric(6,3) nullable, unique (expense, membership).
- `shared_settlements` — organization_id, workspace_id, from_membership_id, to_membership_id, amount, settled_on, note, created_by_membership_id, timestamps; check from ≠ to.

Grants on each: `SELECT, INSERT, UPDATE, DELETE` to `authenticated`, `ALL` to `service_role`. RLS enabled on all three.

Policies use the existing helpers `private.can_access_workspace(workspace_id)` and `private.has_org_role(...)`:

- SELECT: any active member with access to the workspace.
- INSERT: same, and the row's `created_by_membership_id` must be the caller's own membership in that organization.
- UPDATE/DELETE: creator (or payer) of the row, or `owner`/`admin`/`manager`.
- Shares inherit their parent expense's access via an `EXISTS` on `shared_expenses`.

A `SECURITY DEFINER` RPC `save_shared_expense(p_expense jsonb, p_shares jsonb)` (search_path=public, EXECUTE revoked from public/anon, granted to authenticated) writes the expense and replaces its shares in one transaction, validating that shares sum to the amount (±0.01), that every membership is active in the organization and has access to the workspace, and that the caller may write the row. A matching `delete_shared_expense(id)` handles removal.

Frontend:

- `src/lib/splitwise/api.ts` — typed fetch/create/update/delete for expenses, shares and settlements, plus `computeBalances()` (pure, unit-tested: nets pairwise debts and applies settlements, returning per-person owed/owing lines for the current membership).
- `src/routes/splitwise.tsx` — the page, using React Query with keys scoped by `organizationId` + `workspaceId`, loading/empty/error states, and reusing the existing dialog, tabs, badge and currency-format helpers.
- New capability `splitwise.view` in `src/lib/permissions/matrix.ts`, granted to owner, admin, manager, member and guest; `splitwise.manage_all` (edit/delete anyone's rows) for owner/admin/manager.
- `src/components/app/nav/nav-config.ts` — add a **Splitwise** row to the Finance section with `capability: "splitwise.view"`, and relax that section's `roles` so members reach Splitwise while Expenses/Invoices stay capability-gated as they are today.
- Money formatting reuses the workspace currency setting already used by Expenses.

Verification: `bunx tsgo --noEmit`, `bun test` (including the new balance-calculation tests), a clean build, and a click-through of add → split preview → balances → settle up.
