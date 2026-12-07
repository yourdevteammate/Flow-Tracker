# Dashboard views: verification and manual checks

## 1. Owner Company view
- Files: `src/routes/dashboard.tsx`, `src/components/app/dashboard/company-overview.tsx`, `src/components/app/dashboard/view-toggle.tsx`, `src/lib/dashboard/api.ts`, `src/lib/dashboard/view.ts`, new dashboard migrations.
- Company is the default for owners; Company/My work choice persists per account and organization.
- Company shows selected-workspace KPIs, live timers, client health, client/internal project progress, team weekly time, people monthly hours and task counts, deadlines, updates, time off and existing finance panels.
- Owner-only summary uses the existing active-owner/workspace helper. No tables, ownership, task records, timer records, existing policies or role capabilities were changed.
- Manual: sign in as an owner; open Home; check Company. Sort projects by lead, due date, completion and monthly hours. Open a project and compare its task completion and hours. Click a health category. Open a team day's time and check it is read-only for another person. Switch workspace and confirm all panels change.

## 2. Personal dashboard
- Files: `src/routes/dashboard.tsx`, `src/components/app/my-day.tsx`, `src/lib/dashboard/view.ts`.
- Managers, members and guests never receive the Company toggle, including when an old preference says Company.
- My projects is now filtered to the viewer's project membership; personal deadlines no longer offer a team-wide switch.
- Manual: switch an owner to My work; reload and check the selection stays. Sign in as manager/member and confirm only personal timer/tasks/projects/deadlines. Their existing Team/Reports permissions are unchanged.

## Verification
- Final regression suite: **156 tests passed across 30 files**. Latest automated compilation check: **build OK**, including TypeScript/import checks.
- Database regression migrations verify real active owners through authenticated database access, compare project counts with source records, and reject managers/members/guests, unauthenticated subjects and cross-organization requests.
- Unit tests cover owner view selection, non-owner preference bypass prevention, calendar/workspace arguments and permission-denied propagation.
- Authenticated browser path: **UNVERIFIED**. This user-managed Supabase connection cannot provide an automated sign-in session; database access checks are not a replacement for the manual owner/member walkthrough.
- The owner-only SECURITY DEFINER function is intentional: it checks active ownership and workspace access before reading, never accepts an owner ID, has an empty search path and no anonymous execution grant. The database linter also reports pre-existing findings outside this dashboard request; no existing access controls were weakened.
- No optional manager Company view or email digest was added.