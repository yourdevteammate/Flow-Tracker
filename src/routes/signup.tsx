import { useState, type FormEvent } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Loader2, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthError, AuthShell } from "@/components/auth/auth-shell";
import { useAuth } from "@/lib/auth/auth-context";
import { readInviteToken } from "@/lib/members/pending-invite";

interface AuthSearch {
  invite?: string;
  email?: string;
}

export const Route = createFileRoute("/signup")({
  validateSearch: (search: Record<string, unknown>): AuthSearch => ({
    ...(typeof search["invite"] === "string" ? { invite: search["invite"] } : {}),
    ...(typeof search["email"] === "string" ? { email: search["email"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Create your Flowtracker account" },
      { name: "description", content: "Create a Flowtracker account and set up your organization to start tracking time." },
      { property: "og:title", content: "Create your Flowtracker account" },
      { property: "og:description", content: "Set up your organization and start tracking time in minutes." },
    ],
  }),
  component: SignupPage,
});

function SignupPage() {
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const { invite, email: invitedEmail } = Route.useSearch();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState(invitedEmail ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const name = fullName.trim();
    const mail = email.trim();
    if (name.length < 2) return setError("Enter your full name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return setError("Enter a valid email address.");
    if (password.length < 8) return setError("Use a password with at least 8 characters.");
    if (password !== confirm) return setError("Passwords don't match.");

    setBusy(true);
    const result = await signUp({ fullName: name, email: mail, password });
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "Unable to create your account. Try again.");
      return;
    }
    if (result.needsEmailConfirmation) {
      setSentTo(mail);
      return;
    }
    const pendingInvite = invite ?? readInviteToken();
    if (pendingInvite) {
      void navigate({ to: "/invite/$token", params: { token: pendingInvite }, replace: true });
      return;
    }
    void navigate({ to: "/onboarding", replace: true });
  }


  if (sentTo) {
    return (
      <AuthShell title="Check your email" subtitle={`We sent a confirmation link to ${sentTo}.`}>
        <div className="flex flex-col items-center gap-4 text-center">
          <MailCheck className="h-8 w-8 text-primary" />
          <p className="text-[13px] text-muted-foreground">
            Open the link in that email to activate your account, then sign in to set up your
            organization.
          </p>
          <Button asChild variant="outline" className="w-full">
            <Link to="/login">Back to sign in</Link>
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle={
        invite
          ? "Create your account to accept your invitation."
          : "Start tracking time and managing your team's work."
      }
      footer={
        <>
          Already have an account?{" "}
          <Link
            to="/login"
            search={{
              ...(invite ? { invite } : {}),
              ...(invitedEmail ? { email: invitedEmail } : {}),
            }}
            className="font-medium text-primary hover:underline"
          >
            Sign in
          </Link>
        </>
      }
    >
      <AuthError message={error} />
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="name" className="text-[12px]">
            Full name
          </Label>
          <Input id="name" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Ada Lovelace" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="email" className="text-[12px]">
            Work email
          </Label>
          <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" readOnly={Boolean(invite && invitedEmail)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="password" className="text-[12px]">
            Password
          </Label>
          <Input id="password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <p className="text-[11px] text-muted-foreground">At least 8 characters.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="confirm" className="text-[12px]">
            Confirm password
          </Label>
          <Input id="confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </div>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Create account
        </Button>
      </form>
    </AuthShell>
  );
}
