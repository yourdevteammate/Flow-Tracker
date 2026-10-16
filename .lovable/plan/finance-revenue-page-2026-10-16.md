# Finance: Revenue page

## Navigation
- New **Revenue** item under Finance, next to Expenses, Invoices and Splitwise, at `/revenue`.
- Only owners and managers can see it, the same as the rest of Finance.

## Where revenue comes from
1. **Invoice payments (automatic):** each payment recorded on an invoice counts as revenue. It is shared across that invoice's projects based on each project's share of the invoice lines. These entries are read-only and change only when the invoice changes.
2. **Manual revenue:** an "Add revenue" window with name, description, amount, date, client (optional) and source (e.g. retainer, one-off payment).

## Sharing across projects (manual revenue)
- **Single project:** pick one project.
- **Split equally:** tick several projects and the amount is divided evenly.
- **By percentage:** a percentage per project, with a running total that must reach 100%.
- A preview shows each project's share before you save.

## Sharing with people
You choose the method for each revenue item (or each project share):
- **Fixed shares:** a percentage or amount per person, e.g. partners. Must add up to the full amount.
- **By hours worked:** credited by each person's logged time on the project during a period you choose (defaults to the revenue month).
- **None:** revenue counted for the project only.

## Revenue page views
- **Summary cards:** total revenue for the period, from invoices vs manual, and the top project.
- **By project:** each project's revenue with the items behind it. Split items are labelled, e.g. "Retainer — 40% of $5,000".
- **By person:** each person's credited revenue and where it came from (fixed share or hours).
- **All revenue:** a flat list you can filter by period, client, project and source, with edit and delete for manual items.
- Period picker: this month, last month, this quarter, this year or custom. Everything is limited to the active workspace.

## Technical details
- Migration (forward-only):
  - `revenue_entries`: org/workspace, name, description, amount, currency, date, client_id, source, `kind` (manual).
  - `revenue_project_shares`: entry, project_id, percent, amount, `people_method` (none | fixed | hours), period start and end.
  - `revenue_person_shares`: project share, membership_id, percent, amount (fixed method only).
  - GRANTs to authenticated/service_role. RLS uses the existing Finance capability helpers, so owners and managers in the workspace can read and write.
  - RPC `save_revenue_entry(payload)` validates that totals reach 100% or the full amount and writes all rows atomically. `delete_revenue_entry` handles deletes.
- Invoice-payment revenue and hours-based people shares are calculated when the page reads them (from `invoice_payments`, `invoice_items` and `time_entries`), so they always match the source data and are never stored twice.
- `src/lib/revenue/api.ts` handles fetching, the save/delete RPC calls and pure allocation helpers, with unit tests for equal, percentage, fixed and hours allocation and rounding.
- `src/routes/revenue.tsx`: page, dialog and views. The nav config gets a Finance entry, and the permission matrix gets `revenue.view` / `revenue.manage` for owner and manager.
- Checks: typecheck, tests, build, and a walkthrough adding split revenue and confirming the per-project and per-person totals.
