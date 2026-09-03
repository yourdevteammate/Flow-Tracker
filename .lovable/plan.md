# Stage 2 — Production RLS, Tenant Isolation & Database Authorization

## What I verified first

- 26 tables exist in `public`; RLS is already **enabled on all 26**, with **0 policies** — currently deny-by-default for everyone except the service role.
- There is **no `private` schema** yet.
- Grants: `anon` currently holds SELECT/INSERT (and more) on every business table. RLS blocks rows today, but these grants are wider than they should be and will be tightened.
- No frontend code queries Supabase yet — the app still reads its local demo store, so no data-access code needs rewriting in this stage.
- The service-role key is only read from `process.env` inside `src/integrations/supabase/client.server.ts` (server-only, `.server.ts` is blocked from client bundles). No service-role credential appears in browser code.
- Data present: 1 organization (Stage-1 demo org), 0 time entries.

## One forward migration: `production_rls_and_tenant_security`

Nothing in the Stage-1 migration is modified.

### 1. `private` helper schema (SECURITY DEFINER, fixed `search_path`, no EXECUTE for `anon`/`authenticated` where not needed)

`is_org_member`, `current_org_role`, `has_org_role`, `can_access_workspace`, `is_project_member`, `can_view_project`, `can_manage_project`, `can_view_task`, `can_view_member_time`, plus small consistency helpers (`workspace_in_org`, `project_matches`, `membership_is_self`). Every function derives the caller from `auth.uid()` — none accepts a caller-supplied user id. All are `STABLE`, return only booleans/role enums, and never leak row data.

### 2. Policies per table

Written against the real column names confirmed in the schema (`organization_memberships.status = 'active'`, `workspace_memberships.status = 'active'`, `projects.visibility`, `tasks.section_id`/`parent_task_id`, `time_entries.approval_status`/`locked_at`/`deleted_at`, etc.). Named descriptively, e.g. `time_entries_select_self_or_manager`.

Summary of the access matrix being implemented:

| Area | SELECT | INSERT / UPDATE | DELETE |
|---|---|---|---|
| profiles | self + shared-org members | self only (update); insert self-bootstrap | none |
| organizations | active members | owner/admin update | none (soft) |
| organization_memberships | same-org directory | owner/admin only; self-role escalation blocked | none (status = removed) |
| workspaces / workspace_memberships | `can_access_workspace` | owner/admin | none |
| teams / team_members / clients | workspace-accessible users | owner/admin/manager | none (soft) |
| projects | visibility model (workspace vs private, guests explicit only) | owner/admin/manager; members only when `organization_settings.allow_member_project_creation` | none (soft) |
| project_members / sections | project viewers | project managers (+ members for sections) | soft where supported |
| tasks / assignees / tags / task_tags / dependencies / comments | `can_view_project` chain | project collaborators, with tenant-consistency WITH CHECKs | soft |
| active_timers | self; manager/admin view in scope | self only insert/update; owner/admin administrative stop | self or owner/admin |
| **time_entries** | **self only** for member/guest; manager within accessible workspace; owner/admin org-wide | insert own membership only; update own only when editing allowed, unlocked, `draft`/`rejected`, not deleted; owner/admin org-wide update | **no client DELETE** |
| member_work_settings | self; owner/admin org-wide (managers excluded — rate data) | owner/admin | none |
| organization_settings | active members | owner/admin | none |
| organization_invitations | owner/admin | owner/admin | none |
| audit_logs | owner/admin/manager | none from client (server/trigger only) | none |
| integration_connections | owner/admin | owner/admin | owner/admin |
| external_entity_mappings | owner/admin/manager | server-side/owner-admin | none |
| organization_subscriptions | owner/admin | none from client (service role only) | none |

Every SELECT policy on a soft-deletable table filters `deleted_at IS NULL`. Every policy is `TO authenticated`; nothing is granted to `anon`.

### 3. Tenant-spoofing protection

All INSERT/UPDATE `WITH CHECK` clauses derive the tenant from membership, not from the payload, and assert parent/child consistency (workspace belongs to org, project belongs to workspace, task belongs to project, tag/task same workspace, assignee membership same org, comment author = caller's membership). Stage 1's composite foreign keys already make several of these structurally impossible; the policies cover the rest. A `BEFORE INSERT/UPDATE` trigger enforces same-workspace, non-self task dependencies.

### 4. Grants

`REVOKE ALL ... FROM anon` on all 26 business tables; keep `authenticated` limited to the verbs its policies actually need (no DELETE on `time_entries`, `audit_logs`, `organization_subscriptions`); `service_role` keeps full access. No changes to Supabase-internal schemas.

### 5. Recursion safety

`organization_memberships` and `workspace_memberships` policies call only `private.*` SECURITY DEFINER helpers, never a direct sub-select on the same table, so no `infinite recursion detected in policy`.

## Verification (run after the migration, results reported per test)

A repeatable SQL test harness that creates two disposable organizations (A: owner/admin/manager/Alice/Bob/guest; B: owner/Charlie) with workspaces, workspace/private projects, and time entries, then impersonates each user with `set local role authenticated` + `request.jwt.claims`, runs all 15 required tests, and rolls everything back so no fixture data persists. Test 11 additionally runs as `anon`. Each test reports PASS/FAIL; recursion errors count as failure.

## Out of scope (explicitly not touched)

Auth screens, onboarding/org-creation RPC, invitations/email, Stripe, integrations, approval UI, and any UI redesign. The prototype UI keeps running on its local store; unauthenticated Supabase access returning nothing is the expected, accepted outcome.

## Final report

On completion: migration name, RLS coverage, helper functions, role/visibility/time-privacy behavior, read-only/server-only tables, grants tightened, PASS/FAIL for all 15 tests, anything not safely implementable, and confirmation that no service-role secret exists in browser code.
