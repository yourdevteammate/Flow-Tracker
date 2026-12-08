# Client email feedback intake and handoff

## How it works
1. Each workspace member connects their own Gmail once (Settings → Connected email). Full Gmail access is requested up front (read, drafts, send, labels/archive) so later features can write drafts and send emails without everyone reconnecting. This feature itself only reads.
2. The project owner (the person who created the project, or the assigned project owner) adds 1–3 client email addresses in the project's Settings.
3. Flowtracker checks the owner's Gmail for new messages **from those addresses only**. Every other email is never read or stored.
4. AI reads each matching email and pulls out separate items, each labelled Feature request, Bug, Feedback, Change request or Question, with a short title, a summary and the original quote.
5. Items land in a new **Client Requirements** tab on the project, status *New*. They are not tasks yet.
6. The project owner gets an in-app alert (bell) and a count badge on the tab.
7. The owner reviews each item: **Accept → create task** (edit title, section, assignee, priority first), **Dismiss**, or **Merge** into an existing task as a comment. Accepted items link to the task they became.
8. From then on the task follows the normal flow.

```text
Client sends email
      │
      ▼
Owner's Gmail ──(sender in project's client emails?)──no──► ignored, not stored
      │ yes
      ▼
AI extracts items (type, title, summary, quote)
      │
      ▼
Client Requirements tab (status: New) ──► alert to project owner
      │
      ├── Accept ──► Task created in Tasks tab ──► normal workflow
      ├── Merge  ──► added to existing task
      └── Dismiss ──► kept in history as Dismissed
```

## Screens
- Settings → Connected email: Connect / Disconnect Gmail, last checked time.
- Project Settings: "Client emails" list (add/remove, max 3), shows whose Gmail is watched.
- Project → Client Requirements tab: list with type chip, date, sender, summary, "View email" excerpt; filters by type and status; Accept / Merge / Dismiss.
- Notification bell entry: "3 new client requirements in Alpine Recruiting Engine".

## Rules
- Only emails from the project's client addresses are processed, and only from the project owner's Gmail.
- The same email is never processed twice; replies in a thread only add new items.
- Only the project owner (and workspace owners) can accept, merge or dismiss; project members can view.
- Nothing becomes a task without a human accepting it.
- If a client address is linked to several projects, AI picks the project from the email content; when unclear, the items go to every linked project marked "Needs sorting", and accepting in one removes them from the others.

## Technical details
- Per-user Gmail via the Gmail App User Connector (each member authorizes their own account, scopes gmail.readonly, gmail.compose, gmail.send, gmail.modify, gmail.labels; permanent delete is not available, trash is); encrypted connection keys in a server-only table.
- Tables: project_client_emails (project, email, max 3), client_requirement_sources (gmail message id, thread, sender, subject, received_at, excerpt; unique per project+message), client_requirements (type, title, summary, quote, status new/accepted/merged/dismissed, task_id, reviewed_by/at). Writes via RPCs; reads via can_view_project RLS.
- Sync: server function queries Gmail with `from:(a OR b OR c) after:<last checked>`, runs every hour (24 checks a day) plus a "Check now" button; the hourly trigger comes from an external scheduler calling a signed endpoint, since this backend has no managed scheduled callbacks.
- AI extraction: Lovable AI Gateway, default model, strict JSON schema output.
- Accept uses the existing task-create API so tasks behave the same as manual ones.

## Setup the owner must do once
- A Google OAuth client must be added in workspace App User Connectors settings and published in Google (otherwise connections expire every 7 days).
