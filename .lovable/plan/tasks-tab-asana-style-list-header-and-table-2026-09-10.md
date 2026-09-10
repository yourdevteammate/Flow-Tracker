# Tasks tab — Asana-style list header and table

Restyle the project page header, tab strip, toolbar and task table to match the attached Asana list view, using only the app's existing colours, fonts and spacing. Rendering only — no changes to task logic, permissions, or data.

## Header

- Left: small coloured list icon, project name, favourite star, and the project status shown as a pill. Client/workspace details stay as a small line of context.
- Right: the actions that already exist (favourite, and existing project actions). Share and Customize are not added, since they have nothing to do yet.
- Tab strip directly under the header: Overview, List, Board, Members, Activity, Settings — active tab highlighted. Timeline, Dashboard, Calendar, Messages and Files are omitted because those views do not exist.
- List and Board become tabs in this strip instead of the current dropdown. Tasks remains the tab selected when the page opens (List).

## Toolbar

One row above the table: "Add task" button on the left; Filter, Sort, Group and Search grouped on the right as compact icon+label controls that open the existing filter/sort/group/search controls. No filtering logic changes.

## Table

- Sticky column header row: Name, Assignee, Due date, Priority, Status, Tags.
- Sections render as collapsible group headers with a chevron, name and task count. Empty sections stay visible and expanded by default. Collapse state keeps being saved per person per project and survives reload.
- Each task row: round checkbox (filled when complete), task name (muted with strike-through when complete, ellipsis plus tooltip when long), assignee avatar and name or a muted placeholder icon, due date with calendar icon or muted placeholder, priority pill, status pill, tag chips with "+N" overflow.
- Row height about 42px, comfortable padding, subtle dividers between rows and sections.
- A muted "Add task" row at the bottom of every section, including empty ones.
- Table scrolls horizontally when needed, with the Name column pinned on the left; narrow screens drop Tags first, then Priority, then Status.

## Stage and Workstream columns

Omitted. Those are Asana custom fields and there is no equivalent field in this app's task data; inventing them would mean new database fields, which is out of scope.

## Technical notes

- All work stays in `src/routes/projects.$id.tsx` (header block, tab list, `TasksTab`, `TaskListHeader`, `TaskRowLine`, `InlineTaskInput`), plus small local presentation helpers.
- Reuse existing `Tabs`, `Button`, `Select`, `Input`, `Tooltip`, `UserAvatar`, `StatusBadge` and theme tokens only; no new colours, fonts, or dark-mode logic.
- Board rendering, `TaskDetailDrawer`, drag-and-drop (`moveTask`, `setTaskStatus`), `createTask`, filters, sorting and permission checks are untouched.
- No migrations, RLS, or API changes.

## Verification

Typecheck and build; Playwright checks at desktop and mobile widths in light and dark theme covering: default tab, collapse persistence after reload, empty sections, inline add, long names/tags truncation, horizontal scroll, and no regressions in filter/sort/search, drag-and-drop, and task detail.
