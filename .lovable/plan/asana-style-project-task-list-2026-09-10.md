# Asana-style project task list

Update the existing project Tasks tab into a clearer sectioned list while preserving all Stage 8 behavior, permissions, data access, and the Board view.

## What will change

- Make **Tasks** the default selected tab whenever any project detail page opens; keep Overview, Members, Activity, and Settings unchanged and available.
- Rehouse the existing search, filters, sorting, grouping, and List/Board switch into a compact task toolbar without changing their query behavior.
- Replace only the current list presentation with Asana-style section groups:
  - collapsible chevron, section name, and task count;
  - visible empty sections and a visible “No section” group;
  - collapse state saved per signed-in user and project in local storage;
  - section drop targets retained for the existing drag-and-drop behavior.
- Add a stable column header and 40–44px task rows containing:
  - completion checkbox and clickable, ellipsized task name with an overflow tooltip;
  - assignee avatar/name or “Unassigned”;
  - due-date icon/date or muted placeholder;
  - priority and status badges using existing semantic colors;
  - compact tag chips with overflow summarized as “+N more.”
- Add an inline “+ Add task” input at the bottom of every expanded section, including empty sections. Enter will call the existing task creation function with that section and existing permissions.
- Preserve the existing task detail drawer and all task editing, multi-assignee, status, priority, tag, subtask, comment, attachment, dependency, estimate, and completion actions.
- Leave the Board renderer and its status drag-and-drop behavior unchanged.

## Responsive and performance behavior

- Use a stable grid with a shrinkable task-name column and fixed metadata columns so long content cannot resize rows.
- Hide columns progressively on narrow screens: Tags first, then Priority, then Status; retain task, assignee, and due date as space allows, with a compact mobile row at the smallest width.
- Memoize grouped task data and render task rows only for expanded sections. The existing bounded task query is sufficient for 100+ rows, so no virtualization dependency will be added unless browser profiling shows a real rendering issue.

## Technical scope

- Primary implementation stays in `src/routes/projects.$id.tsx`, extracting small local presentation helpers only if needed for row, section, toolbar, or overflow-tooltip clarity.
- Use existing `TaskRow`, `createTask`, `setTaskStatus`, `moveTask`, filters, sort options, `UserAvatar`, `StatusBadge`, tooltips, buttons, and theme tokens.
- No database migration, RLS change, new task attribute, API rewrite, or permission change.

## Verification

- Confirm direct project URLs and links from project lists, newly created projects, template projects, and synced projects all open with Tasks selected.
- Verify section collapse persistence after navigation and reload, isolated by user and project.
- Verify empty sections, “No section,” inline Enter-to-create, completion toggles, task-detail opening, section drag/drop, and unchanged Board drag/drop.
- Verify existing filters, sort, search, grouping, multi-assignee display, status/priority values, tags, and detail features still work.
- Check long task names, many assignees/tags, and a 100+ row scenario for stable row height and acceptable rendering.
- Run focused tests, project type checks/build validation, current runtime/build logs, and Playwright checks at desktop and mobile widths.
