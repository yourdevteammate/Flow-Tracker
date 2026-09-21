import { useState, type FormEvent } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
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

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): AuthSearch => ({
    ...(typeof search["invite"] === "string" ? { invite: search["invite"] } : {}),
    ...(typeof search["email"] === "string" ? { email: search["email"] } : {}),
  }),
  head: () => ({
    meta: [
      { title: "Sign in — Flowtracker time tracking" },
      { name: "description", content: "Sign in to your Flowtracker workspace to track time, manage projects and review reports." },
      { property: "og:title", content: "Sign in — Flowtracker time tracking" },
      { property: "og:description", content: "Sign in to your Flowtracker workspace." },
    ],
  }),
  component: LoginPage,
});

function LoginPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const { invite, email: invitedEmail } = Route.useSearch();
  const [email, setEmail] = useState(invitedEmail ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setBusy(true);
    const result = await signIn(email, password);
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "Unable to sign in. Try again.");
      return;
    }
    const pendingInvite = invite ?? readInviteToken();
    if (pendingInvite) {
      void navigate({ to: "/invite/$token", params: { token: pendingInvite }, replace: true });
      return;
    }
    void navigate({ to: "/dashboard", replace: true });
  }

  return (
    <AuthShell
      title="Sign in"
      subtitle={
        invite
          ? "Sign in to accept your invitation."
          : "Welcome back. Enter your details to continue."
      }
      footer={
        <>
          Don't have an account?{" "}
          <Link
            to="/signup"
            search={{
              ...(invite ? { invite } : {}),
              ...(invitedEmail ? { email: invitedEmail } : {}),
            }}
            className="font-medium text-primary hover:underline"
          >
            Create account
          </Link>
        </>
      }
    >
      <AuthError message={error} />
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="email" className="text-[12px]">
            Work email
          </Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
            readOnly={Boolean(invite && invitedEmail)}
          />
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password" className="text-[12px]">
              Password
            </Label>
            <Link to="/forgot-password" className="text-[11px] text-primary hover:underline">
              Forgot password?
            </Link>
          </div>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Sign in
        </Button>
      </form>
    </AuthShell>
  );
}
