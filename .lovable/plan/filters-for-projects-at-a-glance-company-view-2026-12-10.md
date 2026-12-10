# Filters for "Projects at a glance" (Company view)

## What you'll see
Two new dropdowns in the header of the "Projects at a glance" panel, next to the existing sort:

1. **Category**: All projects (default) · Client · Internal · Radar
2. **Client**: appears only when Category is "Client". Lists every client that has a project in the table. Options: All clients (default), then each client by name. Picking one shows only that client's projects.

Behaviour:
- The page always opens on "All projects", with no client chosen. Filters reset when you leave the dashboard and don't carry over to your next visit, in line with your no-default-filters rule.
- Radar projects become visible. Today the table shows only Client and Internal groups, so Radar projects never appear. A "Radar projects · N" group is added below Internal.
- Group headers still show counts. When a filter leaves nothing to show, the table says "No projects match these filters" and offers a "Clear filters" link.
- Changing Category away from Client clears the selected client.
- Sorting still works inside the filtered list.

## Technical details
- File: `src/components/app/dashboard/company-overview.tsx` (`ProjectsAtAGlance`, `ProjectGroup`).
- Filter state lives in local `useState`, not URL search or `user_ui_preferences`, because of the no-default-filters memory.
- Client options come from the `client_name` values in `company_overview` projects where `project_type === "client"`. That RPC returns a name but no client id, so the filter matches on name.
- Filtering happens in the browser on the rows already loaded, so the database stays unchanged.
- `ProjectGroup` gets a `"radar"` type with the label "Radar projects". Groups render in the order client, internal, radar.
- Uses the existing shadcn `Select`, matching the sort control.
