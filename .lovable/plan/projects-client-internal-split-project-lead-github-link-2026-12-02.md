# Projects: Client/Internal split, project lead, GitHub link

## Current state (confirmed)
- `projects` has `client_id`, `project_owner_membership_id`, `source_type`; no type, lead or GitHub columns.
- Live data: 20 active projects, none linked to a client, 8 synced from Asana. After backfill all 20 become Internal.
- Projects list: `src/routes/projects.index.tsx`; detail/settings: `src/routes/projects.$id.tsx`; sidebar: `src/components/app/shell.tsx` + `nav/nav-config.ts`; data layer: `src/lib/projects/api.ts`.
- There is no per-user preferences table; UI preferences today live in browser storage.

## 1. Database (one new migration)
- Enum `project_type` ('client','internal'); column `projects.project_type NOT NULL DEFAULT 'internal'`.
- Backfill: `client_id IS NOT NULL` → 'client', else 'internal'.
- Validation trigger: client ⇒ `client_id` required and in same organization; internal ⇒ `client_id` must be null. Converting type is done through the update RPC, which sets/clears the client in the same statement.
- `lead_membership_id uuid NULL` → FK `organization_memberships(id) ON DELETE SET NULL`; trigger checks the membership is active and has access to the project's workspace.
- `github_url text NULL`, `github_owner text NULL`, `github_repo text NULL`. Trigger validates `^https://github\.com/<owner>/<repo>/?$` (optional `.git` stripped), and derives owner/repo server-side so they can't drift.
- New table `user_ui_preferences` (user_id, organization_id, workspace_id, key, value jsonb, timestamps), unique per user+workspace+key; RLS: user reads/writes only own rows in orgs they belong to; GRANTs to authenticated/service_role.
- Extend create/update project RPCs (new forward signatures, old ones kept compatible) with `p_project_type`, `p_lead_membership_id`, `p_github_url`. Lead and GitHub edits allowed only for Owner/Manager (existing `can_manage` checks); RLS unchanged.
- Asana/sync project inserts: rely on column default 'internal' (no client is set by sync); verify the service functions don't pass a client.

## 2. Data layer (`src/lib/projects/api.ts`)
- Map `projectType`, `leadMembershipId`, lead name (via `personName()`), `githubUrl/Owner/Repo`.
- Shared `parseGithubRepoUrl()` in `src/lib/projects/github.ts` used for client-side validation (same rule as DB).
- Shared `sortProjects(list, sortKey)`: lead A–Z (unassigned last, ties by name), name, status (workflow order), due date (empty last).
- Preference hooks `useUiPreference(key, default)` backed by `user_ui_preferences` for: projects sort, collapsed sections (list), collapsed sections (sidebar).

## 3. Projects list
- Two collapsible sections "Client (n)" and "Internal (n)", using existing section/collapsible patterns. Archived filter and favorites apply inside each section.
- Sort select (Lead, Name, Status, Due date) next to existing filters; choice saved per user.
- Rows show lead name (or "No lead") and a GitHub icon link (opens in new tab, `rel="noopener noreferrer"`) when set.

## 4. Sidebar
- Projects area split into Client / Internal groups with counts, collapsible, state saved per user; Favorites group stays on top unchanged; active-route highlight unchanged.
- Tooltip on each project shows its lead.

## 5. Project header and settings
- Header: type badge, lead name, GitHub icon link.
- Settings: Type toggle (Client/Internal); choosing Client requires a client picker, choosing Internal clears the client (confirmation if a client was set). Lead picker limited to members of the workspace; GitHub URL field with inline validation. Owner/Manager only; hidden for others.
- Create-project dialog gains the Type choice with the same client rule.

## 6. Impact checks
- Dashboard, reports, planner, my-tasks: they read projects by id/name and are unaffected; confirm queries selecting `*` still type-check and that report "client" grouping still treats internal projects as "No client".
- Templates (`create_project_from_template`): default 'internal' unless a client is passed, then 'client'.
- Asana-synced projects: remain 'internal'; resync doesn't overwrite type, lead or GitHub fields.

## Technical details
- Tests (Vitest): GitHub URL parse/validate; sort comparator (lead A–Z, unassigned last); type/client rule helper.
- Live DB checks: client without client_id rejected; internal with client_id rejected; lead from another workspace rejected; invalid GitHub URL rejected; owner/repo derived.
- Record in AGENTS.md: project type rule, preference table usage, GitHub parsing in DB trigger.

## Open note
- `project_owner_membership_id` already exists; the new lead is a separate field as specified. Owner stays as-is.
