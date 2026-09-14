# Role architecture: platform admin portal + simplified client roles

Two separate permission worlds. Internal Timeflow staff get their own portal; customer organizations keep Owner / Manager / Member / Guest. No Stripe, no RLS weakening, no database rebuild.

## 1. Platform admin identity

New table `platform_admins` (user, role `super_admin` | `support`, status, timestamps). Platform status is global and never lives in organization memberships.

Because `aliyannshahh@gmail.com` has no account yet, a small `platform_admin_invites` table is seeded with that email and role `super_admin`; the existing new-user trigger promotes the account to a platform admin the moment it signs up. No hardcoded user or organization IDs anywhere.

Access is enforced in the database with a security-definer `is_platform_admin()` helper used by new policies, not by hiding the `/admin` routes. A customer typing `/admin` gets no data even if they bypass the UI.

## 2. Admin portal

New route group under `/admin`, gated by a platform check on the layout and by RLS underneath:

- `/admin` — Overview: total, active, trial, paid, past due, cancelled organizations
- `/admin/organizations` — list: company, owner, plan, subscription status, seats, created, next billing, last payment status, organization status
- `/admin/organizations/$id` — detail: company, owner, member count, workspaces, plan, subscription status, billing period, next renewal, created, last payment, current seats; Suspend / Reactivate actions
- `/admin/subscriptions` — subscription list grouped by status
- `/admin/customers` — people across organizations (no passwords, no auth secrets)
- `/admin/settings` — platform admin list and roles

Fields that will later come from Stripe render as "Not connected" — never fabricated payments. No impersonation.

## 3. Client organization roles

Only Owner, Manager, Member, Guest are offered anywhere in the product. The retired `admin` value stays in the database (forward-only) and is treated as Owner if it ever appears; nobody holds it today.

- **Owner** — everything inside their organization: workspaces, people, roles, teams, projects, permitted time, approvals, integrations, settings, billing.
- **Manager** — projects, tasks, teams, project/team membership from existing workspace users, Team Time, approvals, reports. No workspace creation, no billing, no org-level changes.
- **Member** — own workspace projects and tasks, project/team collaboration, own time, own timesheet. Never another person's time, never Team Time, never billing, never workspace creation.
- **Guest** — only explicitly shared projects and their own time. No teams, reports, billing or org browsing.

Project collaboration never exposes anyone else's time.

## 4. Permission engine

Two contexts, both centralized — no scattered role checks:

- `OrganizationPermission` (existing engine): role matrix reduced to the four roles, `admin` aliased to owner, new `billing.view` capability (Owner only), `workspace.manage` limited to Owner.
- `PlatformPermission` (new): `platform.organizations.view`, `platform.organizations.suspend`, `platform.subscriptions.view`, `platform.customers.view`, `platform.settings.manage`, resolved from `platform_admins` via a new provider/hook.

## 5. Billing and internal organizations

`organization_subscriptions` gains `billing_type` (`stripe` | `internal` | `comped`) and `last_payment_status`. New organizations get no subscription row at all; billing appears only once a plan is attached. Internal/comped organizations work fully without Stripe checkout.

Client Billing page is Owner-only and shows plan, status, period, renewal, seats, with payment history/invoices as placeholders until Stripe exists.

## 6. Navigation

- Owner: Home, My Tasks, Projects, My Time, Team Time, Reports, People, Teams, Integrations, Settings, Billing
- Manager: Home, My Tasks, Projects, My Time, Team Time, Reports, People, Teams
- Member: Home, My Tasks, Projects, My Time
- Guest: Home, Projects, My Time
- Platform admin: separate portal nav — Overview, Organizations, Subscriptions, Customers, Platform Settings, plus a discreet entry point from the client app for platform admins only

Rows are hidden, not disabled.

## Technical notes

One forward-only migration: `platform_admins`, `platform_admin_invites`, `is_platform_admin()` security-definer helper, trigger promotion on signup, grants + RLS on the new tables, additive platform-admin read policies on organizations / memberships / workspaces / subscriptions, `organization_subscriptions` columns, and an admin-only suspend/reactivate RPC that writes to `audit_logs`. Existing tenant policies are untouched, so cross-tenant isolation is unchanged.

Frontend: new `src/lib/platform/` permission module and provider, `src/routes/admin*` pages, updates to `matrix.ts` / `types.ts` / `checks.ts` / `use-permissions.ts`, `nav-config.ts`, invite dialog and member role pickers (drop Admin), settings/billing gating.

## Verification

Manual checks for each of the 16 required tests, including: platform admin reaches `/admin`; an Owner without a platform record gets nothing (checked at the data layer, not just the route); Org A cannot read Org B; only Owner creates workspaces and sees Billing; Manager sees Team Time, Member does not; Member with workspace access can create a project without gaining time visibility; an internal organization works with no payment provider; and a clean typecheck/build. Results reported as PASS/FAIL, with anything not verifiable end-to-end called out explicitly.
