import { useCallback, useEffect, useState } from "react";
import { createFileRoute, useNavigate, useParams } from "@tanstack/react-router";
import { format } from "date-fns";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AuthShell } from "@/components/auth/auth-shell";
import { useAuth } from "@/lib/auth/auth-context";
import { useOrganization } from "@/lib/auth/organization-context";
import { ROLE_LABEL } from "@/lib/permissions";
import {
  acceptInvitation,
  fetchInvitationPreview,
  type InvitationPreview,
} from "@/lib/members/api";
import { clearInviteToken, rememberInviteToken } from "@/lib/members/pending-invite";

export const Route = createFileRoute("/invite/$token")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Join your team on Flowtracker" },
      {
        name: "description",
        content: "Accept your Flowtracker invitation and start tracking time with your team.",
      },
      { property: "og:title", content: "Join your team on Flowtracker" },
      { property: "og:description", content: "Accept your Flowtracker invitation." },
    ],
  }),
  component: InvitePage,
});

function InvitePage() {
  const { token } = useParams({ from: "/invite/$token" });
  const navigate = useNavigate();
  const { user, isLoading: authLoading, signOut } = useAuth();
  const { refresh, switchOrganization } = useOrganization();

  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Survives sign-up, email confirmation and sign-in.
    rememberInviteToken(token);
    let cancelled = false;
    void fetchInvitationPreview(token).then((p) => {
      if (cancelled) return;
      setPreview(p);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const accept = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await acceptInvitation(token);
      clearInviteToken();
      await refresh();
      switchOrganization(result.organizationId);
      setJoined(true);
      // Short welcome, then straight into the app — no company setup for joiners.
      window.setTimeout(() => void navigate({ to: "/dashboard", replace: true }), 1400);
    } catch (e) {
      setError(e instanceof Error ? e.message : "We couldn't accept this invitation.");
      setBusy(false);
    }
  }, [token, refresh, switchOrganization, navigate]);

  // Once the right person is signed in, joining is automatic.
  const canAutoAccept =
    !loading &&
    !authLoading &&
    !joined &&
    !busy &&
    !error &&
    Boolean(user) &&
    preview?.status === "pending" &&
    (user?.email ?? "").toLowerCase() === (preview?.email ?? "").toLowerCase();

  useEffect(() => {
    if (canAutoAccept) void accept();
  }, [canAutoAccept, accept]);


  if (joined) {
    return (
      <AuthShell
        title={`Welcome to ${preview?.organizationName ?? "your team"}`}
        subtitle="You're all set. Taking you to your dashboard…"
        showHistoryNav={false}
      >
        <div className="flex justify-center py-6">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      </AuthShell>
    );
  }

  if (loading || authLoading || busy) {
    return (
      <AuthShell title="Checking your invitation" subtitle="One moment…">
        <div className="flex justify-center py-6">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      </AuthShell>
    );
  }

  if (!preview || preview.status === "invalid") {
    return (
      <AuthShell
        title="Invitation not found"
        subtitle="This invitation link isn't valid. Ask your organization administrator for a new one."
      >
        <Button className="w-full" onClick={() => void navigate({ to: "/login" })}>
          Go to sign in
        </Button>
      </AuthShell>
    );
  }

  if (preview.status === "expired") {
    return (
      <AuthShell
        title="Invitation expired"
        subtitle="This invitation has expired. Ask your organization administrator for a new invitation."
      >
        <Button className="w-full" onClick={() => void navigate({ to: "/login" })}>
          Go to sign in
        </Button>
      </AuthShell>
    );
  }

  if (preview.status === "revoked" || preview.status === "unavailable") {
    return (
      <AuthShell
        title="Invitation no longer available"
        subtitle="This invitation was withdrawn. Ask your organization administrator for a new one."
      >
        <Button className="w-full" onClick={() => void navigate({ to: "/login" })}>
          Go to sign in
        </Button>
      </AuthShell>
    );
  }

  if (preview.status === "accepted") {
    return (
      <AuthShell
        title="Invitation already accepted"
        subtitle="This invitation has already been used. Sign in to continue."
      >
        <Button className="w-full" onClick={() => void navigate({ to: "/login" })}>
          Go to sign in
        </Button>
      </AuthShell>
    );
  }

  const invitedEmail = preview.email ?? "";
  const signedInEmail = user?.email?.toLowerCase() ?? null;
  const details = (
    <dl className="mb-4 space-y-2 rounded-md border border-border bg-muted/30 p-3 text-[13px]">
      <div className="flex justify-between">
        <dt className="text-muted-foreground">Role</dt>
        <dd className="font-medium">{preview.role ? ROLE_LABEL[preview.role] : "—"}</dd>
      </div>
      {preview.inviterName ? (
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Invited by</dt>
          <dd className="font-medium">{preview.inviterName}</dd>
        </div>
      ) : null}
      <div className="flex justify-between">
        <dt className="text-muted-foreground">Invitation sent to</dt>
        <dd className="font-medium">{invitedEmail}</dd>
      </div>
      {preview.expiresAt ? (
        <div className="flex justify-between">
          <dt className="text-muted-foreground">Expires</dt>
          <dd className="font-medium">{format(new Date(preview.expiresAt), "d MMM yyyy")}</dd>
        </div>
      ) : null}
    </dl>
  );

  if (!user) {
    return (
      <AuthShell
        title={`You're invited to join ${preview.organizationName ?? "an organization"}`}
        subtitle="Create an account or sign in to accept this invitation."
      >
        {details}
        <div className="space-y-2">
          <Button
            className="w-full"
            onClick={() =>
              void navigate({ to: "/signup", search: { invite: token, email: invitedEmail } })
            }
          >
            Create account
          </Button>
          <Button
            variant="outline"
            className="w-full"
            onClick={() =>
              void navigate({ to: "/login", search: { invite: token, email: invitedEmail } })
            }
          >
            Sign in
          </Button>
        </div>
      </AuthShell>
    );
  }

  if (signedInEmail !== invitedEmail.toLowerCase()) {
    return (
      <AuthShell
        title="Wrong account"
        subtitle="This invitation belongs to a different email address."
      >
        <div className="mb-4 space-y-1 rounded-md border border-border bg-muted/30 p-3 text-[13px]">
          <div>
            This invitation was sent to: <span className="font-medium">{invitedEmail}</span>
          </div>
          <div>
            You are currently signed in as: <span className="font-medium">{signedInEmail}</span>
          </div>
        </div>
        <Button
          className="w-full"
          onClick={() => {
            void signOut().then(() =>
              navigate({ to: "/login", search: { invite: token, email: invitedEmail } }),
            );
          }}
        >
          Sign out and use another account
        </Button>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={`You're invited to join ${preview.organizationName ?? "an organization"}`}
      subtitle="Accept to join your team."
    >
      {details}
      {error ? (
        <p className="mb-3 rounded-md border border-destructive/20 bg-danger-soft p-2 text-[12px] text-destructive">
          {error}
        </p>
      ) : null}
      <Button className="w-full" disabled={busy} onClick={() => void accept()}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Accept invitation
      </Button>
    </AuthShell>
  );
}
