# Getting started guide + full end-to-end health pass

Two parts: a written start-to-finish usage guide for Timeflow, and a hands-on run through that exact sequence in the live app, fixing anything that breaks along the way.

## What the app does today

- Home: dashboard of what is happening now (your timer, your day, team snapshot for managers/owners).
- My Work: your assigned tasks and your personal time / timesheet.
- Projects: all projects, clients, recent projects. Each project has Overview, Tasks, Members, Activity, Settings.
- Team: team time, timesheet approvals, people and invitations, teams, planner with capacity.
- Insights: reports, plus expenses and invoices under Finance.
- Admin: integrations (Asana), settings (general, time tracking, approvals, features, workspaces), subscription.
- Roles: Owner, Manager, Member, Guest — each sees only what fits their role. Internal staff portal is separate.

## The recommended usage sequence

1. Sign in as the owner account and complete onboarding (company + first workspace).
2. Admin > Settings: set company name, time-tracking rules, approval rules, turn on the features you want (clients, planner, expenses, invoices, time off).
3. Team > People > Invitations: invite your staff, give each the right role, share the invite links.
4. Projects > Clients: add your clients (if the clients feature is on).
5. Projects: create your first project, add members, add sections and tasks, set estimates and deadlines.
6. Day to day: everyone starts the timer from the top bar or directly on a task; checks My Work for their tasks and time.
7. End of week: each person submits their timesheet in My Time; managers review in Team > Timesheet Approvals.
8. Team > Planner: plan who works on what and check capacity.
9. Insights > Reports: review tracked time by person, project and client. Expenses and Invoices for billing.
10. Admin > Integrations: connect Asana if you want tasks pulled in. Admin > Subscription for plan details.

## The health pass

Walk the sequence above in the running app as an owner and as a member, and repair whatever fails:

- Onboarding to first workspace, and the invite link acceptance flow.
- Creating a client, project, section, task, assignment, deadline.
- Starting/stopping the timer from the top bar and from a task row; the entry landing in My Time.
- Timesheet submit and manager approve/reject, including the locking rules.
- Reports, expenses, invoices pages rendering real numbers for the created data.
- Every sidebar link for each role, all page tabs, and each page's empty state.
- Browser console and network errors on each page, plus build and type checks.

Fixes stay in the existing pages and logic; no database, permission or theme redesign. Anything that cannot be fixed without a decision from you gets reported instead of guessed.

## Deliverable

A step-by-step "how to start using Timeflow" walkthrough in chat, plus a list of what was broken and fixed, and anything still needing your input.
