# Invited people should join your company, not create their own

## What's happening now

I checked your database. The person you invited (aliyanbukhari2018@gmail.com) never actually joined **AI Teammates** — the invitation is still sitting as "pending". Instead, when they signed up they were shown the "Set up your company" screen and created a separate company called "Tech Team".

That explains both problems you reported:

- They were asked for company details, because the app didn't know they had an invitation waiting.
- They don't appear in People, and they can't see anyone else, because they are in their own separate company.

The invitation link itself works — but only if the person clicks it and finishes in one go. If they sign up first, confirm their email, or sign in later from a normal sign-in link, the invitation is forgotten and they get sent to company setup.

## What I'll change

1. **Never ask an invited person for company details.** Before the company setup screen appears, the app checks whether the signed-in email has a pending invitation. If it does, they see "Join AI Teammates" with one button instead of the setup form. A small "I'm setting up my own company instead" link stays available for genuinely new customers.

2. **Remember the invitation through the whole sign-up journey.** The invitation is kept while they create their account, confirm email, and sign in, so they land back on the join screen automatically.

3. **Once they join, they appear everywhere immediately.** The invitation flips to "accepted" and disappears from your Invitations tab, and the person shows up in People with their role and workspace. They also see their colleagues, since they're now inside your company.

4. **Fix the two accounts already in this state.** I'll move aliyanbukhari2018@gmail.com into AI Teammates as a Member of Main Workspace, mark the invitation accepted, and remove the stray "Tech Team" company that was created by mistake. Your own data is untouched.

5. **Re-test the full path**: invite, open link signed out, create account, confirm, sign in, join, and then confirm the People list shows them for both you and them.

## Technical notes

- New security-definer function `public.pending_invitations_for_me()` returning pending, unexpired invitations whose email matches the caller's verified auth email (organization name, role, expiry). Needed because `organization_invitations` SELECT is owner/admin-only by RLS; the function is granted to `authenticated` only and never returns tokens or other people's rows.
- New `public.accept_invitation_for_me(p_invitation_id uuid)` wrapper, or reuse of `accept_organization_invitation` via a token-free path, so joining works without the raw token when the link was lost. Same validation: email match, pending status, not expired.
- `src/components/app/route-gate.tsx` / `src/routes/onboarding.tsx`: when `hasOrganization` is false, query pending invitations first and render the join step instead of `CompanyStep`.
- Invitation token persisted in `sessionStorage` across `/signup` → email confirm → `/login` → `/invite/$token`.
- Data repair runs as SQL, not code. No RLS weakening, no schema rebuild, forward-only migration.
