# Task assignment and due-date emails (Resend)

## What you'll get

1. **"You've been assigned a task" email** whenever someone else assigns you a task, at creation or later (list, board, side panel, Add task, My Work). No email if you assign yourself, and no repeat email to people already on the task.
2. **Due-date reminders**: one email 24 hours before the due date and one on the morning it's due, sent to every open (not completed or cancelled) assignee. Each reminder is sent only once per task, per person, per due date. Changing the due date resets them.
3. Emails come from `Flowtracker <notifications@flowtracker.live>` and include the task name, project, due date, who assigned it, and an "Open task" button linking to the project.

## Steps

1. Connect Resend through the Resend connector (you provide the API key in the connect card).
2. Add a log of sent emails so nothing is sent twice.
3. After an assignment is saved, the server works out who was newly added (excluding the person assigning) and emails them. If an email fails, the assignment still saves.
4. Add a background job every 15 minutes that finds tasks due within 24 hours or due today and sends any reminders not yet sent.
5. Test: assign to self (no email), assign to someone else (email), add a second person (only they get one), set a due date for tomorrow and run the reminder check.

## Technical details

- Migration: `task_email_notifications` table (task_id, organization_membership_id, kind `assigned|due_24h|due_today`, due_date, sent_at) with a unique index on (task, member, kind, due_date); RLS on, service-role writes only.
- Server function `notifyTaskAssignees` (requireSupabaseAuth): takes the task id plus previous and new assignee ids, checks the caller can see the task via RLS, then uses the admin client to look up emails and sends through the Resend gateway. Called from `src/lib/tasks/api.ts` after `set_task_assignees` / `create_task` succeed.
- Cron route `src/routes/api/public/notifications/due-reminders.ts`, protected by a generated `CRON_SECRET` header, scheduled with pg_cron + pg_net. "Morning" is 08:00 in the workspace timezone (UTC fallback).
- Asana-imported assignments do not trigger emails, to avoid a flood on sync.
- Lovable's unsubscribe footer doesn't apply with Resend, so an "email notifications" on/off setting can come later if needed.
