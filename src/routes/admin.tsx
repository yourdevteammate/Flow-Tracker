import { createFileRoute, Link, Outlet, useRouterState } from "@tanstack/react-router";
import { Loader2, Building2, CreditCard, LayoutDashboard, Settings, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { usePlatformPermissions, PLATFORM_ROLE_LABEL } from "@/lib/platform";
import { useAuth } from "@/lib/auth/auth-context";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Platform admin — Flowtracker internal" },
      { name: "robots", content: "noindex" },
      {
        name: "description",
        content: "Internal Flowtracker portal for organizations, subscriptions and customers.",
      },
      { property: "og:title", content: "Platform admin — Flowtracker internal" },
      { property: "og:description", content: "Internal Flowtracker staff portal." },
    ],
  }),
  component: AdminLayout,
});

const NAV = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
  { to: "/admin/organizations", label: "Organizations", icon: Building2 },
  { to: "/admin/subscriptions", label: "Subscriptions", icon: CreditCard },
  { to: "/admin/customers", label: "Customers", icon: Users },
  { to: "/admin/settings", label: "Platform Settings", icon: Settings },
];

function AdminLayout() {
  const platform = usePlatformPermissions();
  const { user } = useAuth();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  if (platform.isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center gap-2 bg-background">
        <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        <span className="text-[12px] text-muted-foreground">Checking access…</span>
      </div>
    );
  }

  if (!platform.isPlatformAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="max-w-sm text-center">
          <h1 className="text-[16px] font-semibold">Not available</h1>
          <p className="mt-2 text-[13px] text-muted-foreground">
            This area is for Flowtracker staff only. Your company account does not include it.
          </p>
          <Button asChild size="sm" className="mt-4">
            <Link to="/dashboard">Back to your workspace</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="flex w-[220px] shrink-0 flex-col border-r border-border bg-sidebar p-3">
        <div className="px-2 pb-3">
          <div className="text-[13px] font-semibold">Flowtracker Platform</div>
          <div className="text-[11px] text-muted-foreground">
            {platform.platformRole ? PLATFORM_ROLE_LABEL[platform.platformRole] : ""}
          </div>
        </div>
        {NAV.map((item) => {
          const active = item.exact ? pathname === item.to : pathname.startsWith(item.to);
          const Icon = item.icon;
          return (
            <Link
              key={item.to}
              to={item.to}
              className={cn(
                "mb-0.5 flex items-center gap-2.5 rounded px-2 py-1.5 text-[13px]",
                active
                  ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                  : "text-sidebar-foreground hover:bg-accent",
              )}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </Link>
          );
        })}
        <div className="mt-auto px-2 pt-4 text-[11px] text-muted-foreground">
          <div className="truncate">{user?.email}</div>
          <Link to="/dashboard" className="mt-1 inline-block underline">
            Exit to client app
          </Link>
        </div>
      </aside>
      <main className="min-w-0 flex-1 overflow-y-auto">
        <Outlet />
      </main>
    </div>
  );
}
