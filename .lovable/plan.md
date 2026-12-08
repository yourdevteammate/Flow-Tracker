# Client status emails: draft, review, send

## What the team gets
- A new **Client Updates** tab on each client project.
- **Generate email** button: AI writes a client-friendly status email from tasks completed and project updates posted since the last email sent (or a chosen date range). Technical task text is rewritten in plain language.
- Automatic drafts, using a cadence chosen per project:
  - When a feature is completed (default): a task marked done creates or refreshes a draft
  - Weekly (pick a day)
  - Twice a week (pick two days)
  - Off (on demand only)
  A scheduled draft is skipped when nothing new happened.
- Drafts are **never sent automatically**. The project owner or workspace owner opens the draft, edits subject and body, checks recipients (the project's client emails, editable), then presses **Send**. They can also Discard or Regenerate.
- Sending uses the reviewer's connected Gmail. If their Gmail is not connected, Send links to Settings → Connected email.
- History list: drafts, sent emails (who sent, when, to whom), discarded ones. Bell alert when a new automatic draft is ready.

## Flow
```text
task done / update posted / schedule / "Generate email"
        -> collect completed tasks + updates since last sent email
        -> AI writes subject + plain-language body  -> status: draft
        -> owner reviews, edits recipients/text
        -> Send (via their Gmail) -> status: sent   | Discard -> discarded
```

## Rules
- Only project owner and workspace owner can generate, edit, send or discard.
- At most one open automatic draft per project; new activity refreshes it instead of stacking drafts.
- Drafts include only work from the project itself; time, rates and costs are never included.

## Technical details
- Tables: `client_status_emails` (project_id, status draft/sent/discarded, subject, body_html, body_text, recipients, period_start/end, source_task_ids, source_update_ids, trigger manual/feature/schedule, generated_by, sent_by, sent_at, gmail_message_id) and `client_status_email_settings` (project_id, cadence, weekdays). RLS read via `can_review_client_requirements`; writes only through RPCs (save/discard/mark-sent) and service-side generation.
- Generation: server function using `streamResponse` with `openai/gpt-6.1-sol`, strict JSON schema {subject, body_paragraphs, highlights}; inputs: done tasks (title, description trimmed), project updates, project name/client name.
- Send: server function builds multipart/alternative RFC 2822 (RFC 2047 headers) and calls Gmail `messages/send` through the connector with the reviewer's stored key; marks sent with Gmail id. Already-granted `gmail.send` scope, no reconnect.
- Feature cadence: task completion enqueues a "pending" flag; hourly run of the existing `/api/public/client-email/sync` scheduler also generates due drafts (feature-pending and weekly/twice-weekly days) — no new scheduler needed.
- Bell: extend existing client-requirements bell with draft-ready count.
- Tests: cadence due-check, "since last sent" window, recipient validation (reuse `normalizeClientEmails`).
