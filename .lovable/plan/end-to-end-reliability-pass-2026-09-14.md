# End-to-end reliability pass

## Goal
Make the complete customer workflow reliable before real use, beginning with invitations and continuing through daily work, review, finance, reporting, and integrations. Preserve the current organization/workspace architecture, roles, RLS, routes, dark theme, and Asana safety rules.

## Confirmed issues
- Creating an invitation succeeds in the database, but the Invitations tab is not refreshed because its refresh value never changes.
- The one-time link is confined to the creation dialog, so closing it can make the successful action appear lost.
- A signed-out recipient cannot open an invitation normally: the access gate redirects `/invite/<token>` to sign-in and drops the token.
- Dashboard, Planner, parts of Team, Expenses, Invoices, and workspace settings still use browser-only records. Those records are not shared with invited teammates and can differ between devices, so the full workflow is not yet genuinely connected end to end.
- A disabled Time Off feature can leave a direct `#time-off` link showing a blank tab.
- Subscription is intentionally read-only because payments are out of scope; no Stripe work will be added.

## Implementation

### 1. Repair invitations completely
- Keep the successful invitation and raw one-time link in shared People-page state.
- After creation, switch to Invitations, refresh the list immediately, and keep the copyable link visible until the owner deliberately dismisses or replaces it.
- Rename “Resend” to language appropriate for link-only invitations, while continuing to rotate and invalidate the previous token securely.
- Allow `/invite/<token>` as a public entry page. Preserve the token and invited email through sign-up or sign-in.
- Verify correct-email acceptance, wrong-account handling, expiry, revocation, repeated acceptance, workspace access, team assignment, and role assignment.
- Show explicit success and actionable errors; no silent failures.

### 2. Replace browser-only business records with shared company data
Add forward-only schema and secure functions only where the existing database has no equivalent. Do not rebuild or weaken existing tables.

Move these remaining areas to the authenticated shared data model:
- Dashboard summaries, live timers, time off, and financial summaries.
- Planner assignments and member capacity.
- Time-off types, allowances, requests, approvals, and balances.
- Expenses and expense categories.
- Invoices, invoice items, payments, statuses, and links to billable time/expenses.
- Workspace settings currently stored only in the browser.

For every new table:
- Add explicit authenticated/service grants, tenant-scoped RLS, indexes, timestamps, and audit coverage.
- Enforce owner/manager/member/guest capabilities on the server, including member-only access to their own time.
- Keep `time_entries` as the single source of truth for tracked time.
- Preserve invoice/time locking and timesheet locking rules.

Remove the “Load example data / Clear example data” browser controls from the real workspace flow so real users cannot create a private, misleading parallel dataset.

### 3. Verify the already shared core workflow
Exercise and repair each connected path rather than only checking that pages open:
1. Sign up/sign in, onboarding, organization, and first workspace.
2. Create invitation, copy link, recipient sign-up/sign-in, accept, and membership appearance.
3. Create client, team, project, sections, members, tasks, subtasks, dependencies, tags, comments, and attachments.
4. Start, edit, stop, and discard timers; add/edit/delete manual time; enforce task/project and budget rules.
5. Submit a timesheet; approve, reject, reopen, and verify locked entries.
6. Plan work and verify capacity calculations.
7. Request/review time off and verify planning/capacity effects.
8. Add expenses, create an invoice from eligible time/expenses, record payment, void/duplicate, and verify totals.
9. Confirm Reports use the same shared time/project/client/member data and respect role visibility.
10. Confirm settings, workspace switching, navigation, mobile drawer, profile, password change, and light/dark preference.
11. Confirm Asana connection/status, pull sync, queued processing, templates, and push-create while proving no outbound delete path exists.

### 4. Role and isolation QA
Run the workflow separately as Owner, Manager, Member, and Guest:
- Owner sees and can manage permitted administration, finance, workspaces, and invitations.
- Manager can operate team workflows but cannot access owner-only subscription/workspace controls.
- Member sees only personal time plus explicitly available work and never receives another member’s time.
- Guest sees only explicitly shared projects.
- Client roles never grant Platform Admin access; Platform Admin remains globally and server-protected separately.
- Cross-organization reads and writes are rejected.

### 5. Regression coverage and final verification
- Add automated coverage for invitation creation/refresh/link retention and signed-out acceptance.
- Add focused tests for each new shared-data service, role boundary, locking rule, and calculation.
- Check every client route and primary action for useful loading, empty, success, and failure states.
- Check direct links, refreshes, browser back/forward, desktop, and mobile.
- Verify network failures are surfaced, and finish with tests, build checks, runtime/console review, and database security checks.
- Remove temporary QA accounts and records after testing, leaving the customer’s real organizations and data untouched.

## Completion report
Provide:
- What was fixed, including the invitation root causes.
- The exact workflow verified for each role.
- Which records are now shared across users/devices.
- Any limitation requiring an external decision or account authorization.
- A concise start-to-finish usage sequence for the owner and invited team members.

## Constraints
- No database rebuild, destructive reset, weakened RLS, or hardcoded organization IDs.
- No Stripe or payment checkout implementation.
- No automatic invitation email; invitations remain copyable links unless a sender domain is later connected.
- No outbound Asana deletes; retain pull sync and create-only outbound behavior.
- No redesign of the established navigation or dark theme.
