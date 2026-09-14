# Client portal navigation and information architecture cleanup

Keep the existing dark two-sidebar experience, but replace the overlapping client navigation with one consistent six-area model. This is a frontend-only reorganization: existing permissions, guards, data access, routes, and the separate platform-admin portal remain unchanged.

## Primary rail and contextual sidebars

Use only these primary areas, filtered by the existing organization capabilities:

| Area | Context sidebar | Visibility |
| --- | --- | --- |
| Home | Dashboard; Recent Projects (maximum 5, deduplicated); View all projects | Owner, Manager, Member, Guest |
| My Work | My Tasks; My Time | Owner, Manager, Member, Guest |
| Projects | All Projects; Clients when permitted; Recent / Starred Projects (maximum 5); View all projects | Owner, Manager, Member, Guest |
| Team | Team Time; Timesheet Approvals when permitted; People; Teams; Planner when enabled/permitted | Owner, Manager |
| Insights | Reports; Finance heading; Expenses; Invoices when enabled/permitted | Owner, Manager gets Reports; Owner gets finance items |
| Admin | Integrations; Settings; Subscription | Owner only |

- Rename `Work` to `Projects`, `Analyze` to `Insights`, and client `Billing` to `Subscription`.
- Remove `Workspace`, `People`, and `More` as primary rail areas.
- Remove Reports from Team and Teams from Projects so every destination has one navigation home.
- Do not show Apps as a navigation destination.
- Keep platform administration entirely outside this rail; remove its shortcut from the client sidebar while preserving direct access to the separate `/admin` portal for authorized staff.
- Keep theme and profile/account access at the bottom of the rail so all roles retain profile and sign-out access without needing Admin.

## Context and active-state behavior

- Update route-prefix matching so direct links select the correct area: project/client routes → Projects; team-time, people, teams, and planner routes → Team; reports/expenses/invoices → Insights; integrations/settings/billing → Admin.
- Keep existing URLs for working pages. `/billing` remains the Subscription destination.
- Preserve `/apps` as a compatibility deep link, but send authorized users to the Settings Features tab rather than maintaining a duplicate Apps page.
- Make hash-addressed tabs deterministic so `/team#invitations`, `/team/time#approvals`, and Settings tab links open the intended content.
- Keep project Overview, Tasks/List, Members, Activity, and Settings controls inside each project page; they do not become global navigation.

## Destination-page cleanup

### People

Make `/team` the single People destination with exactly two top-level tabs:

- People: the current member list and member actions.
- Invitations: the current pending-invitations view and invite controls.

Remove the embedded duplicate invitations panel from the People list. Move the existing Capacity view into Planner and the existing Time Off view into Team Time, preserving both features.

### Team Time and Planner

- Keep Team Time and Timesheet Approvals on `/team/time`, with the sidebar approvals item opening the existing approvals tab.
- Add the current Time Off view as a page-level Team Time tab.
- Add the current Capacity view as a page-level Planner tab alongside resource planning.
- Reuse existing capability checks and actions; do not alter team-time or approval data access.

### Settings

Organize `/settings` into the requested tabs:

- General
- Time Tracking
- Approvals
- Features
- Workspaces

Move the existing Apps feature toggles into Features and remove duplicate feature controls elsewhere. Keep existing invoice defaults reachable within General rather than retaining a confusing client-billing settings tab. Only Owners see and can use workspace-management controls; users without organization-settings access retain their existing personal profile-only experience.

### Workspace and account access

- Use the organization name/initials as the client identity in the rail.
- Hide workspace selection entirely when only one workspace is available.
- When multiple workspaces exist, show a compact switcher beside the company identity/top bar rather than as a navigation category.
- Keep profile, theme, and sign-out controls available from the bottom of the primary rail.

## Dashboard and responsive behavior

- Preserve the global timer and its behavior in the top bar.
- Keep the existing role-aware dashboard split: Members/Guests receive personal work only; Managers/Owners receive team information; owner-only financial summaries remain capability-gated.
- Tighten the dashboard links only where needed so they point to the newly defined destinations.
- Desktop retains the narrow rail plus contextual sidebar. Tablet retains the collapsible contextual panel. Mobile uses compact role-aware navigation derived from the same six-area model, without changing the desktop architecture.
- Cap both recent-project lists at five and always provide View all projects. Remove the long project search/list from navigation so neither sidebar needs vertical scrolling on a standard desktop viewport.

## Technical scope

- Consolidate the navigation map in `src/components/app/nav/nav-config.ts` and keep capability-driven filtering in the app shell.
- Simplify `NavPanel` extras to bounded recent/starred project lists; move company/workspace/account controls to their new compact locations.
- Update the rail and mobile navigation without changing the dark theme, global timer, page functionality, database, RLS, or business rules.
- Recompose existing People, Team Time, Planner, Settings, and Apps presentation code; do not create new backend operations.

## Verification

1. Check Owner, Manager, Member, and Guest rail/sidebar contents against the requested matrix.
2. Confirm the client rail has no more than six categories and never includes the platform-admin portal.
3. Confirm Reports, Teams, People, Planner, Integrations, Expenses, Invoices, Subscription, and feature toggles each have one logical navigation home.
4. Confirm People has People and Invitations tabs only; Team Time contains approvals and Time Off; Planner contains Capacity.
5. Confirm single-workspace users see no switcher and multi-workspace users get the compact switcher.
6. Confirm Home and Projects show at most five unique recent/starred projects plus View all projects.
7. Test direct URLs and tab hashes, including compatibility access through `/apps` and the preserved `/billing` route.
8. Verify Member/Guest screens never request or render team-time data; existing route guards and RLS remain active.
9. Check desktop at 1280×900 for no left-navigation scrollbar, then verify tablet collapse and compact mobile navigation.
10. Run focused navigation tests, TypeScript checks, build checks, and browser checks for runtime/console errors.
