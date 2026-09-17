# Finance area: split expenses, invoices, and moving Reports out

## Navigation

- The **Insights** area becomes **Finance**, containing only **Expenses** and **Invoices**.
- **Reports** becomes its own item in the left rail, with Reports as its single page. It stays time-only — no money figures added.
- `/reports`, `/expenses` and `/invoices` keep their current addresses, so existing links still work. Who can see each area is unchanged (Reports and Finance stay manager/owner level as today).

## Expenses: one cost, many projects

New "Add expense" window, in the order you described:

1. **Name** of the expense
2. **Description**
3. **Amount** (plus date, category, who paid, billable toggle — as today)
4. **Projects** — tick one or several projects
5. **How it splits** — shown as soon as two or more projects are ticked:
   - **Split equally** (default): amount divided evenly
   - **By percentage**: a percentage box per project, with a live running total that must reach 100% before saving
6. A preview line shows each project and the money it will carry before you save.

With a single project ticked, the split step is hidden and it behaves exactly as now.

**Editing:** reopening an expense reopens the whole split — you can change the amount, add or remove projects, and change percentages. If any project's share has already been invoiced, that share is locked and the window says so; the rest stays editable.

## Expenses page: per-project view

The page gains two views on top of the existing summary:

- **By project** (new default): every project in the workspace listed with its expense total, billable amount, uninvoiced amount and entry count. Expanding a project reveals the individual costs charged to it, with split costs marked (e.g. "Team offsite — 40% of $2,000"). Projects with no expenses are still listed at $0 so nothing looks missing.
- **All expenses**: today's flat list, with split costs grouped under one heading so a single cost does not look like several.

## Invoices

The invoice flow already covers most of what a billing page needs — creating an invoice for a client and period, pulling in unbilled tracked time and billable expenses, editing lines, tax and discount, recording payments, and marking sent/paid/void. Split expenses will flow in correctly because each project's share is its own billable amount.

Additions to complete it:

- A **printable / PDF-ready invoice view** (clean layout, company and client details, line items, totals, amount due) openable from an invoice.
- **Status clarity**: overdue highlighted in the list, and a partial-payment balance shown on the invoice.
- An empty-state shortcut: "Create an invoice from unbilled work" pointing at the client with the most uninvoiced value.

No card payments or payment provider are involved — invoices are records of money owed and received.

## Technical notes

- Migration (forward-only) adds `split_group_id uuid` and `split_percent numeric` to `public.expenses`. A split cost is stored as one row per project sharing a `split_group_id`, each holding its own share of the amount. Existing rows keep `split_group_id = null` and behave as before. No new table, no RLS changes — rows stay organization/workspace scoped exactly as today, so project reports, profitability and invoice matching keep working without changes.
- `src/lib/expenses/api.ts` gains `createExpenseSplit` / `updateExpenseSplit` / `deleteExpenseSplit` that write all sibling rows in one operation and refuse to touch rows already stamped with an `invoice_id`.
- `src/routes/expenses.tsx`: new dialog with project multi-select and percentage inputs, plus the By project / All expenses views.
- `src/components/app/nav/nav-config.ts`: `insights` section renamed to `finance` (Expenses, Invoices) and a new `reports` rail section; nav preference keys handled so a saved "insights" selection falls back cleanly.
- `src/routes/invoices.tsx`: printable view and status/empty-state polish.
- Verified after the work: typecheck, build, and a walkthrough creating a split expense across projects, checking the per-project totals, then invoicing one of those projects.
