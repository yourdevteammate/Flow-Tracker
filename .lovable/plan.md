# Project categories (Client / Internal / Radar) and client pages

## What changes for you
- Every project gets a **Category**: Client, Internal or Radar. You can change it from a dropdown in a new Category column on the Projects list, and in the project's Settings.
- When you pick **Client**, you must also pick the client the project belongs to (for example, Alpine Recruiting Engine → Charles). Internal and Radar projects have no client by default. A Radar project can keep its client if it had one, so you don't lose that link when you put it on hold.
- The Projects list is grouped into three sections: Client, Internal, Radar.
- The **Clients** page: click any client to open that client's own page, showing their details and every project they have (with category, status, time and, for owners, cost).
- Projects sidebar, in this order:

```text
All Projects
  Client     (n)  ▸ project rows
  Internal   (n)  ▸ project rows
  Radar      (n)  ▸ project rows
All Clients
  ▸ client rows (each opens that client's page)
```

- Category descriptions are not shown anywhere in the app.

## Technical details
- Migration (forward-only): add `radar` to the `project_type` enum; update `projects_validate_fields` so `client` requires `client_id`, `internal` requires none, `radar` allows an optional client. Existing rows keep their current type. No RLS changes.
- Category edits go through the existing `update_project` RPC (same permission as today); the list dropdown uses the existing mutation + cache invalidation. Choosing Client opens a client picker before saving; switching to Internal clears the client.
- `src/lib/projects/grouping.ts`: `groupByType` returns client/internal/radar; tests updated.
- `src/routes/projects.index.tsx`: three sections, Category column with dropdown.
- `src/routes/projects.$id.tsx` settings: category select + conditional client select.
- New route `src/routes/clients.$id.tsx` (client details + projects table reusing project time/cost hooks); `clients.tsx` becomes a layout with `clients.index.tsx` holding the current list, client names link to the detail page.
- `src/components/app/nav/panel.tsx`: Radar section and "All Clients" section listing clients.
- Update AGENTS.md project-type rule.
