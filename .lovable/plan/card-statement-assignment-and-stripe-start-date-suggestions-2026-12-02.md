# Card statement assignment and Stripe start-date suggestions

## What exists today (checked)
- `expenses` already has project, date, amount, category, vendor, description, `count_as_cost`, and split fields (`split_group_id`, `split_percent`). Expenses with `count_as_cost` are the project tech costs used by `project_costs` (Module 6). There is no client column on expenses.
- `projects.start_date` exists; there is no Stripe link, no exception flag and no record of where a start date came from.
- Invoices and `invoice_payments` are internal records only; no Stripe customer data exists. Stripe code in the app is only the platform subscription admin screens, not a customer's own Stripe account.
- Expense splitting validation exists in `src/lib/expenses/validation.ts` and split tests.

## Access (all phases)
- Owner-only by default: new tables get RLS checking the caller is an active owner of the organization (same owner check as `member_rates`). Managers, members and guests get no rows and see no navigation entry.
- Created expenses follow the existing Expenses rules, so the resulting tech costs show in the project Costs tab and the owner-only cost report.

## Phase A — Statement import and review
User flow: Finance → Card statements → Upload CSV → map columns (date, description, amount, optional vendor/reference; debit/credit sign choice; date format) → preview → import into staging. Duplicates are skipped and counted. Review list per statement: for each transaction choose client and/or project, split across several clients/projects (percent or amount, must total 100%), or mark Non-project. Confirming creates expenses.

Build order:
1. Migration: `card_statement_imports` (file name, column mapping, counts, created by) and `card_statement_transactions` (date, description, vendor, amount, currency, `dedupe_hash` unique per organization, status pending/assigned/non_project/ignored, links to created expenses). Owner-only RLS and grants.
2. Migration: add nullable `client_id` to `expenses` (same-workspace check in trigger; when a project is set, client must match the project's client or be empty) so client-only assignments are possible. Existing rows untouched.
3. RPC `import_card_transactions(workspace, import_meta, rows jsonb)`: hashes date + amount + normalized description server-side, inserts with ON CONFLICT DO NOTHING, returns inserted/duplicate counts.
4. RPC `assign_card_transaction(txn, allocations jsonb, category, count_as_cost)`: owner check, validates totals (reuse existing split tolerance), creates expense rows in one split group, marks transaction assigned. `unassign` reverses it (deletes those expenses) with confirmation. `mark_non_project`.
5. UI: upload + column mapping (browser CSV parsing, existing components), preview with duplicate flags, review table with filters (pending/assigned/non-project), split dialog reusing expense split validation.
6. Tests: hash normalization/dedupe, split totals, client/project consistency, owner-only access (manager denied).

## Phase B — Rules and suggestions
User flow: after the first manual assignment, Alice is offered "Remember for vendor X". Pending transactions matching a rule show a suggested client/project chip; nothing is applied until she clicks Accept (single or bulk-select Accept). Rules are listed and editable/deletable in the same Finance area.

Build order:
1. Migration: `card_assignment_rules` (match type: vendor equals / description contains, pattern normalized, allocations jsonb, category, priority, times used). Owner-only RLS.
2. RPC `suggest_card_assignments(import or workspace)`: returns best rule per pending transaction; read-only.
3. Accept calls the Phase A assign RPC, so all writes go through one path; rule usage count updated.
4. UI: "Remember" prompt, suggestion chips, bulk accept with confirmation, rules manager.
5. Tests: matching priority, normalization, suggestions never write.

## Phase C — Stripe read-only and start-date suggestions
User flow: Settings → Integrations → Stripe: owner adds a restricted read-only key (Customers read, Charges read). Sync pulls customers and successful charges. Owner maps each Stripe customer to a client. On client projects, the header/settings show "Suggested start date: first payment on <date>" with Accept. A manually set start date always wins and is never replaced; a project can be marked "Exception — exclude from Stripe suggestions" with a reason (e.g. EOSV).

Build order:
1. Secret: owner enters the key via the secure secret form (`STRIPE_READONLY_KEY`); it is never stored in a table, sent to the browser, or logged. Only one organization is served per key, so the integration record stores which organization it belongs to.
2. Migration: `stripe_customers` (stripe customer id, name, email, mapped `client_id`), `stripe_charges` (charge id unique, customer, amount, currency, paid date, status) — owner-only RLS, written only by the server sync with service role. Add to `projects`: `start_date_source` (manual/stripe/null), `stripe_suggestion_excluded` boolean, `stripe_exception_reason` text.
3. Server-only sync function: verifies the caller is an owner, reads the secret, pages through Stripe customers and charges (read-only calls), upserts, records progress in existing `sync_jobs`. No write calls to Stripe exist in code.
4. RPC `project_start_suggestions(workspace)`: for client projects whose client is mapped, earliest successful charge date; excludes exception projects and projects with `start_date_source = 'manual'`.
5. RPCs `accept_start_suggestion(project)` (sets date, source stripe), `set_project_start_exception(project, excluded, reason)`; any manual edit of start date sets source manual. Audit-logged.
6. UI: Stripe connection card, customer→client mapping table, suggestion badge with Accept, exception toggle with reason.
7. Tests: manual wins, exceptions excluded, earliest successful charge only (refunded/failed ignored), owner-only.

## Technical details
- Dedupe hash: sha256 of `date|amount(2dp)|lower(trim(collapsed whitespace description))`, unique (organization_id, dedupe_hash). Identical genuine charges on the same day collapse; review screen shows the duplicate count so Alice can see it.
- Calendar dates parsed with the existing local date helpers (`toISODate`), never UTC slicing.
- Server code: the stack's server functions are server-only, equivalent to an edge function for keeping the key off the client; the plan uses them unless the team requires a Supabase Edge Function specifically.
- Tech costs: assigned card expenses default to `count_as_cost = true` and require a category (existing constraint), so they flow into `project_costs` unchanged. Client-only (no project) allocations are recorded but are not project tech costs.
- No Stripe payments/checkout integration is added; this is read-only data import.
