import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/lib/permissions";
import type { Capability } from "@/lib/permissions";

/** Renders children only when the signed-in person holds the capability. */
export function Can({
  capability,
  fallback = null,
  children,
}: {
  capability: Capability;
  fallback?: ReactNode;
  children: ReactNode;
}) {
  const perms = usePermissions();
  return perms.has(capability) ? <>{children}</> : <>{fallback}</>;
}

export function AccessDenied({
  message = "You don't have permission to access this area.",
}: {
  message?: string;
}) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="max-w-sm text-center">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-muted">
          <ShieldAlert className="h-5 w-5 text-muted-foreground" />
        </div>
        <h1 className="mt-3 text-[15px] font-semibold">Access restricted</h1>
        <p className="mt-1.5 text-[13px] text-muted-foreground">{message}</p>
        <Button asChild size="sm" className="mt-4">
          <Link to="/dashboard">Back to dashboard</Link>
        </Button>
      </div>
    </div>
  );
}

/**
 * Route-level guard. Renders an Access Denied state instead of restricted
 * content — never signs the user out, never redirects in a loop.
 */
export function RequirePermission({
  capability,
  anyOf,
  message,
  children,
}: {
  capability?: Capability;
  anyOf?: Capability[];
  message?: string;
  children: ReactNode;
}) {
  const perms = usePermissions();
  const list = anyOf ?? (capability ? [capability] : []);
  const allowed = list.some((c) => perms.has(c));
  if (!allowed) return message ? <AccessDenied message={message} /> : <AccessDenied />;
  return <>{children}</>;
}
