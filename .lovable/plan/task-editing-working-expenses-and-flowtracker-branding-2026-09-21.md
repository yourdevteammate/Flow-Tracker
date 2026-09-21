# Task editing, working expenses, and Flowtracker branding

## What will change

### Project tasks and sections
- Let permitted collaborators edit a task name directly in every project task row, saving on Enter or when leaving the field and cancelling with Escape.
- Add project-list controls for permitted managers to create a section and rename an existing section in place.
- Keep section collapse, drag-and-drop, board behavior, task details, and existing permission checks unchanged.
- Reuse the existing secure task and section actions; no task or project database changes are needed.

### Expenses
- Remove the dead end where **Add expense** is disabled when the active workspace has no categories.
- Ensure every current workspace has the standard categories: Travel, Software, Equipment, Contractors, and Other.
- Automatically create those defaults for future workspaces, while keeping categories editable and workspace-specific.
- Keep expense access limited to the existing owner/manager finance permissions and existing workspace isolation.
- Refresh categories and expenses after changes so a newly available category can be used immediately.

### Flowtracker brand assets
- Add the supplied light and dark Flowtracker logo, wordmark, and icon files through the project asset system.
- Create one theme-aware brand element and use the appropriate supplied variant automatically in light and dark mode.
- Use the full logo/wordmark on the public and sign-in experiences, and the compact icon in the application rail and narrow layouts.
- Replace remaining visible Chronoly branding and page metadata with Flowtracker where those surfaces use the app's own brand.
- Derive the browser favicon from the supplied monochrome icon and remove the old favicon.

## Technical details
- Task and section editing stays in the current project page and calls the existing `update_task`, `create_project_section`, and `update_project_section` flows.
- Expense reliability uses a forward database change for future-workspace defaults plus a one-time tenant-safe backfill for existing empty workspaces. Existing RLS remains unchanged.
- SVG brand files will be served as project assets; the favicon remains a small local public file as browsers require.
- No changes to task assignment, timers, integrations, business rules, roles, or navigation structure.

## Verification
- Edit task names, rename sections, and add sections; reload and confirm each change persists.
- Confirm read-only users cannot see editing controls and board/list drag behavior still works.
- Add an expense in a workspace that previously had no categories, then switch workspaces and confirm categories and expenses remain separate.
- Check supplied logos in light and dark mode on public, sign-in, desktop rail, and narrow layouts; verify the favicon and Flowtracker metadata.
- Run focused tests, current diagnostics, and browser checks at desktop and mobile widths.
