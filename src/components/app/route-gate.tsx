import { useEffect, type ReactNode } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AppShell } from "./shell";
import { NavigationProgress } from "./route-pending";
import { useAuth } from "@/lib/auth/auth-context";
import { useOrganization } from "@/lib/auth/organization-context";
import { useSignOut } from "@/lib/auth/use-sign-out";


/** Pages anyone can open, signed in or not, without the app frame. */
const OPEN_ROUTES = ["/", "/download"];
const PUBLIC_ROUTES = ["/", "/download", "/login", "/signup", "/forgot-password", "/reset-password"];

function FullScreenLoader({ label = "Loading your workspace…" }: { label?: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background">
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      <p className="text-[12px] text-muted-foreground">{label}</p>
    </div>
  );
}

function ErrorScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  const signOut = useSignOut();
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-sm text-center">
        <h1 className="text-[16px] font-semibold">Something went wrong</h1>
        <p className="mt-2 text-[13px] text-muted-foreground">{message}</p>
        <div className="mt-5 flex justify-center gap-2">
          <Button size="sm" onClick={onRetry}>
            Retry
          </Button>
          <Button size="sm" variant="outline" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * Single place where authentication and organization redirects are decided,
 * so protected content never renders before the session resolves.
 */
export function RouteGate({ children }: { children: ReactNode }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isNavigating = useRouterState({ select: (s) => s.status === "pending" || s.isLoading });
  const navigate = useNavigate();
  const auth = useAuth();
  const org = useOrganization();



  const isPublic = PUBLIC_ROUTES.includes(pathname) || pathname.startsWith("/invite/");
  const isOnboarding = pathname === "/onboarding";
  const isRecoveryRoute = pathname === "/reset-password";
  // The internal staff portal has its own shell and does not require the
  // signed-in person to belong to any customer organization.
  const isPlatformPortal = pathname === "/admin" || pathname.startsWith("/admin/");

  const ready = !auth.isLoading && (!auth.isAuthenticated || !org.isLoading);

  useEffect(() => {
    if (!ready || isRecoveryRoute) return;
    if (!auth.isAuthenticated) {
      if (!isPublic) void navigate({ to: "/login", replace: true });
      return;
    }
    if (isPlatformPortal) return;
    if (org.error) return;
    if (!org.hasOrganization) {
      if (!isOnboarding) void navigate({ to: "/onboarding", replace: true });
      return;
    }
    if ((isPublic && !OPEN_ROUTES.includes(pathname)) || isOnboarding) {
      void navigate({ to: "/dashboard", replace: true });
    }
  }, [
    ready,
    isPublic,
    pathname,
    isOnboarding,
    isRecoveryRoute,
    auth.isAuthenticated,
    org.hasOrganization,
    org.error,
    navigate,
  ]);

  const progress = <NavigationProgress active={isNavigating} />;

  if (isRecoveryRoute)
    return (
      <>
        {progress}
        {children}
      </>
    );
  if (!ready) return <FullScreenLoader label={auth.isLoading ? "Signing you in…" : "Loading your workspace…"} />;

  if (!auth.isAuthenticated) {
    return isPublic ? (
      <>
        {progress}
        {children}
      </>
    ) : (
      <FullScreenLoader label="Redirecting to sign in…" />
    );
  }

  if (isPlatformPortal) {
    return (
      <>
        {progress}
        {children}
      </>
    );
  }

  if (org.error) {
    return <ErrorScreen message={org.error} onRetry={() => void org.refresh()} />;
  }

  if (!org.hasOrganization) {
    return isOnboarding ? (
      <>
        {progress}
        {children}
      </>
    ) : (
      <FullScreenLoader label="Setting things up…" />
    );
  }

  if ((isPublic && !OPEN_ROUTES.includes(pathname)) || isOnboarding) {
    return <FullScreenLoader label="Opening your workspace…" />;
  }

  if (OPEN_ROUTES.includes(pathname))
    return (
      <>
        {progress}
        {children}
      </>
    );

  return (
    <>
      {progress}
      <AppShell>{children}</AppShell>
    </>
  );
}

