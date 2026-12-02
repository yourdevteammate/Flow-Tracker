# Reports on real data: by client, by member, monthly 2026, billable

## 1. Audit of current reports (confirmed in code and data)

All Reports tabs read real `time_entries`, but each one has gaps that make totals partial or unreliable.

| Surface | Source | Verdict | Problem |
|---|---|---|---|
| By project (+ CSV) | `fetchTeamTimeEntries` → summed in browser | Partial | Capped at 5,000 raw rows (`.limit(5000)`), then summed client-side. Totals silently drop rows past the cap. |
| By member (+ CSV) | same | Partial | Same cap. Day columns only for ranges ≤ 31 days, and nothing past 92 days. |
| Team & client (+ CSVs) | same + `fetchWorkspaceClients` | Partial | Clients query filters `deleted_at is null`, so hours on deleted clients fall into "No client" and historical totals don't reconcile. The team filter is applied in the browser after the cap. |
| Task status (+ CSV) | `tasks` rows, `.limit(5000)` | Real, capped | Counted client-side with the same cap risk. It isn't a time report, so it stays. |
| Utilization (+ CSV) | same entries + capacity | Partial | Inherits the 5,000-row cap. |
| Running-timer badges | `active_timers` | Real | Display only. Running time is already excluded from totals because it isn't in `time_entries` until stopped. |
| Team Time totals | same `fetchTeamTimeEntries` | Partial | Same cap. The reconciliation check uses the new RPC, not this. |
| Timesheet export (My Time / Team Time) | real entries | Real | Out of scope; left unchanged. |

No mock or sample data was found in reports. Today the workspace has 200 live entries (Sep 8 – Dec 1, 2026), so the cap isn't hit yet, but it will be. Missing today: no client filter, no project-type filter, no approved-only toggle, no monthly or year view, and no billable split per client or member.

## 2. One aggregation RPC, used by screen and CSV

```text
report_hours(
  p_workspace_id   uuid,
  p_from           date,
  p_to             date,
  p_client_ids     uuid[]  default null,
  p_membership_ids uuid[]  default null,
  p_project_ids    uuid[]  default null,
  p_project_type   project_type default null,   -- 'client' | 'internal' | null = both
  p_approved_only  boolean default false
) returns table(
  month          date,      -- first day of the entry_date month
  client_id      uuid,      -- null = internal / no client
  client_name    text,      -- includes archived/deleted clients
  client_deleted boolean,
  project_id     uuid,
  project_name   text,      -- includes archived/deleted projects
  project_type   project_type,
  project_archived boolean,
  membership_id  uuid,
  member_name    text,      -- profile full_name, email fallback (personName rule)
  total_seconds  bigint,
  billable_seconds bigint,
  entry_count    int
)
```

- It groups `time_entries` in SQL by month × client × project × member, so the result is a small grid of totals, never raw entries.
- Every report re-groups this grid, and the CSV writes the same rows, so the screen and the CSV match exactly. There is no row cap on raw entries.
- Included: `deleted_at is null` entries only (deleted entries aren't real time). Projects and clients join without `deleted_at`/status filters, so archived and deleted ones still appear, marked "(archived)" or "(deleted)".
- Approved only: `approval_status = 'approved'`. Otherwise all saved entries (draft, submitted, approved, rejected). Running timers are never included.
- Billable uses the entry's `billable` flag, matching audit Fix 4, so billable + non-billable = total.
- Dates are filtered and bucketed by `entry_date`, the local calendar day the person logged. There's no timestamp/UTC conversion, so the month boundary is the user's day. The UI sends `p_from`/`p_to` built with `toISODate`.
- Permissions (security definer, checks inside): the caller must have workspace access. Owner/Manager see all members. Anyone else has `p_membership_ids` forced to their own membership.
- Index: new `(workspace_id, entry_date) where deleted_at is null` on `time_entries`. The existing member/date and project indexes cover the other filters.

## 3. Reports UI (Insights → Reports)

Shared filter bar: date range (quick picks plus custom), client, member (Owner/Manager only), project, project type, and an "Approved time only" toggle. Filters drive the one query.

Tabs:
1. **By client**: one row per client (Internal / no client grouped last) with total, billable and non-billable; expand to see projects.
2. **By member**: one row per member with total, billable and non-billable; expand to see projects.
3. **Monthly**: year selector (defaults to 2026). Rows are clients or members (switch), with 12 month columns plus a total column and a totals row. It uses `p_from = Jan 1`, `p_to = Dec 31` of the chosen year, and the other filters still apply.
4. **Billable vs non-billable**: totals, % billable, and a split per client and per member.

Task status and Utilization tabs stay. Utilization moves onto the same RPC grid by week only if needed later; for now its row cap is raised so it doesn't truncate. "By project" and "Team & client" are replaced by the new By client and By member tabs (project breakdowns live inside them).

Each tab has a loading skeleton, an explanatory empty state ("No time logged for these filters in 2026"), and its own CSV button. The CSV is built from the same RPC rows with hours to 2 decimals, the same rounding as the screen.

## 4. Reconciliation check

- A test helper `reconcile(grid, teamTimeTotal)` asserts that the sum of `total_seconds` equals the Team Time total for the same workspace, range and member filter.
- Live check: for Sep 1 – Dec 31 2026, compare `sum(report_hours.total_seconds)` against `sum(duration_seconds)` from `time_entries` with the same filters (Team Time's source), all members and per member. Both must be equal.
- Unit tests (pure): regrouping by client, member and month preserves totals; billable + non-billable = total; month bucketing of the Dec 31 / Jan 1 boundary; CSV totals equal on-screen totals.

## Technical details

- Migration: `report_hours` function (+ grant to authenticated), and index `time_entries_ws_date_live_idx`. No new tables.
- New `src/lib/reports/hours.ts`: `fetchReportHours`, pure `groupBy(grid, "client" | "member" | "month")`, `monthMatrix(grid, year, rowKey)`, `csvFromGrid`, `reconcile`. Tests in `hours.test.ts`.
- `src/routes/reports.tsx`: new filter bar and four tabs on the RPC, old browser aggregators removed for these tabs. The task-status limit stays.
- AGENTS.md rule: report hours come only from `report_hours`; screen and CSV share its rows.

## Manual verification

1. As Alice (owner), By client for 2026: totals match Team Time for the same range.
2. Monthly tab, year 2026: Sep–Dec columns filled, Jan–Aug zero, and the row totals equal the By member totals.
3. "Approved time only" lowers totals to approved entries only.
4. Project type = Internal hides client rows.
5. Download CSV on each tab: the numbers equal the screen.
6. As a member: only their own hours, and the member filter is hidden.
