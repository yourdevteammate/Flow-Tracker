# Section time totals in the task list

Show a summed tracked-time figure on each section header row in the project List view, next to the existing task count.

## What changes

- Each collapsible section header (including "No section") gains a time total on the right of the section name, e.g. `3h 20m`.
- The total is the sum of the same per-task times already shown in the Timer column of that section's rows.
- Sections with no tracked time show `0m`, matching the row style.
- The total stays visible when the section is collapsed, so a collapsed section still tells you how much time it holds.
- It refreshes automatically when a timer is started/stopped, since it reads the same data as the row timers.

## Privacy note

The Timer column shows only your own tracked time, so these section totals are also your own time only — not the team's. If you want team-wide section totals instead, that's a separate change (different data access and permission rules).

## Technical detail

- Frontend only, in `src/routes/projects.$id.tsx`.
- Reuse the existing `taskTotals` map from `fetchMyTaskTotals`; compute per-group sums with `useMemo` over `groups`.
- Render with the existing `formatDuration`-style helper used by the timer button (zero renders as `0m`).
- No new queries, RPCs, schema, RLS, or permission changes. Board view, task logic, drag/drop, and collapse persistence untouched.
- Verify with `tsgo --noEmit`, `bun test`, and the build.
