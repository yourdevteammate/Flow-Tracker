import { useEffect, useState, type FormEvent } from "react";
import { Link, createFileRoute, useNavigate } from "@tanstack/react-router";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthError, AuthShell } from "@/components/auth/auth-shell";
import { useAuth } from "@/lib/auth/auth-context";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Set a new Chronoly password" },
      { name: "description", content: "Choose a new password for your Chronoly account." },
      { property: "og:title", content: "Set a new Chronoly password" },
      { property: "og:description", content: "Choose a new password for your account." },
    ],
  }),
  component: ResetPasswordPage,
});

/**
 * Supabase clears the URL hash as soon as it inspects it, so snapshot the
 * original address while this module loads — before any Supabase call.
 */
const initialHash = typeof window === "undefined" ? "" : window.location.hash;
const initialSearch = typeof window === "undefined" ? "" : window.location.search;

type LinkState =
  | { status: "checking" }
  | { status: "ready" }
  | { status: "invalid"; reason: string };

function friendlyLinkError(raw: string | null | undefined): string {
  const message = (raw ?? "").toLowerCase();
  if (message.includes("expired")) return "This reset link has expired.";
  if (message.includes("used") || message.includes("already"))
    return "This reset link has already been used.";
  if (message.includes("invalid")) return "This reset link is no longer valid.";
  return raw && raw.trim() ? raw : "This password reset link is no longer valid.";
}

/**
 * Turns whatever the email link carries into a usable recovery session:
 * a PKCE code, a one-time recovery token, an access/refresh pair in the
 * URL hash, or a session Supabase already restored for us.
 */
async function establishRecoverySession(): Promise<LinkState> {
  if (typeof window === "undefined") return { status: "checking" };

  const query = new URLSearchParams(window.location.search || initialSearch);
  const hash = new URLSearchParams((window.location.hash || initialHash).replace(/^#/, ""));
  const read = (key: string) => query.get(key) ?? hash.get(key);

  const linkError = read("error_description") ?? read("error_code") ?? read("error");
  if (linkError) return { status: "invalid", reason: friendlyLinkError(linkError) };

  const clearUrl = () =>
    window.history.replaceState({}, document.title, window.location.pathname);

  const accessToken = read("access_token");
  const refreshToken = read("refresh_token");
  if (accessToken && refreshToken) {
    const { error } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });
    clearUrl();
    if (error) return { status: "invalid", reason: friendlyLinkError(error.message) };
    return { status: "ready" };
  }

  const tokenHash = read("token_hash") ?? read("token");
  if (tokenHash) {
    const { error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash: tokenHash });
    clearUrl();
    if (error) return { status: "invalid", reason: friendlyLinkError(error.message) };
    return { status: "ready" };
  }

  const code = query.get("code") ?? new URLSearchParams(initialSearch).get("code");
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    clearUrl();
    if (error) return { status: "invalid", reason: friendlyLinkError(error.message) };
    return { status: "ready" };
  }

  const { data } = await supabase.auth.getSession();
  if (data.session) return { status: "ready" };
  return {
    status: "invalid",
    reason: "This password reset link is no longer valid, or it was opened in a different browser.",
  };
}

function ResetPasswordPage() {
  const { updatePassword } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [link, setLink] = useState<LinkState>({ status: "checking" });

  useEffect(() => {
    let active = true;
    void establishRecoverySession().then((state) => {
      if (active) setLink(state);
    });
    return () => {
      active = false;
    };
  }, []);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError("Use a password with at least 8 characters.");
    if (password !== confirm) return setError("Passwords don't match.");
    setBusy(true);
    const result = await updatePassword(password);
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? "Unable to update your password. Try again.");
      return;
    }
    setDone(true);
  }

  if (link.status === "checking") {
    return (
      <AuthShell title="Checking your link" subtitle="One moment while we verify your reset link.">
        <div className="flex justify-center py-6">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      </AuthShell>
    );
  }

  if (done) {
    return (
      <AuthShell title="Password updated" subtitle="You can now continue into your workspace.">
        <div className="flex flex-col items-center gap-4 text-center">
          <CheckCircle2 className="h-8 w-8 text-success" />
          <Button
            className="w-full"
            onClick={() => void navigate({ to: "/dashboard", replace: true })}
          >
            Continue
          </Button>
        </div>
      </AuthShell>
    );
  }

  if (link.status === "invalid") {
    return (
      <AuthShell title="Reset link problem" subtitle={link.reason}>
        <div className="space-y-2">
          <Button asChild className="w-full">
            <Link to="/forgot-password">Send me a new link</Link>
          </Button>
          <Button asChild variant="outline" className="w-full">
            <Link to="/login">Back to sign in</Link>
          </Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Set a new password" subtitle="Choose a password you haven't used before.">
      <AuthError message={error} />
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="password" className="text-[12px]">
            New password
          </Label>
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="confirm" className="text-[12px]">
            Confirm new password
          </Label>
          <Input
            id="confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </div>
        <Button type="submit" className="w-full" disabled={busy}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Update password
        </Button>
      </form>
    </AuthShell>
  );
}
