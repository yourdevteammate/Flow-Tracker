# Invitation link popup after "Create invitation"

## Goal

When you click **Create invitation**, a clear popup immediately appears showing the invitation link for that person, with a copy button. You copy the link and send it to them yourself. No email is sent yet — that comes later once email is set up, and this change is structured so email can be added behind the same button without changing the screen again.

## What you'll see

1. Invite people → fill in email/role → **Create invitation**.
2. The invite form closes and a dedicated **"Invitation created"** popup opens showing:
   - the invited person's email and role,
   - the full invitation link in a read-only field,
   - a **Copy link** button (with a copied confirmation, plus a fallback for browsers that block clipboard access),
   - a note that the link works for 7 days and that email delivery is coming later.
3. The popup cannot be lost accidentally: it stays open until you click **Done** (clicking outside does not discard the only copy of the link).
4. The Invitations list refreshes in the background so the new pending invite is already there when you close the popup.
5. The same popup appears when you use **Create new link** (resend) on a pending invitation — the old link stops working, the popup shows the fresh link.
6. If creation fails (already a member, invalid email, etc.) you get a clear error message and no popup.

## Technical details

- New `InvitationLinkDialog` component wrapping the existing `InvitationLink` block; controlled open state, `onInteractOutside` prevented, explicit Done button.
- `InviteMemberDialog`: on success, close the form dialog and hand the issued invitation (id, token, email, expiry) up via `onInvited`; remove the inline issued state from the form dialog.
- `team.index.tsx` (People page): holds the issued invitation in state and renders `InvitationLinkDialog`; still refreshes the Invitations tab data, but no longer force-switches tabs.
- `PendingInvitationsPanel`: resend success raises the same dialog via a callback prop instead of the inline card; the inline top-of-panel link card is removed in favor of the dialog.
- No database, RPC, or RLS changes — `create_organization_invitation` / `resend_organization_invitation` already return the one-time token securely. The token continues to live only in memory.
- Structure note for later: the dialog receives an optional `emailSent` flag — when email sending is added server-side, the popup can show "Email sent" plus the link as backup, without redesigning the screen.

## Verification

- Typecheck + production build pass.
- Code-path check: create → dialog opens with a non-empty `/invite/<token>` URL; resend → dialog reopens with a new token; closing the dialog clears the token from memory.
