import { type ReactNode, useState } from "react";
import { Link, useRouterState } from "@tanstack/react-router";
import {
  BarChart3,
  Blocks,
  Building2,
  CalendarRange,
  ChevronsLeft,
  ChevronsRight,
  CircleHelp,
  Clock,
  FolderKanban,
  Home,
  ListChecks,
  Plus,
  Receipt,
  Settings,
  Users,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useHydrated, useIdentity, useWorkspace } from "./workspace";
import { GlobalTimer } from "./global-timer";
import { UserAvatar } from "./common";
import { CreateWorkspaceDialog } from "./create-workspace-dialog";
import { ROLE_LABEL, usePermissions, type Capability } from "@/lib/permissions";
import { useAuth } from "@/lib/auth/auth-context";
import { useOrganization } from "@/lib/auth/organization-context";
import { useSignOut } from "@/lib/auth/use-sign-out";
import type { AppKey } from "@/lib/data/types";

interface NavItem {
  to: string;
  label: string;
  icon: typeof Home;
  app?: AppKey;
  /** Navigation visibility is capability-driven, never role-driven. */
  capability?: Capability;
}

const NAV: { section: string; items: NavItem[] }[] = [
  { section: "", items: [{ to: "/dashboard", label: "Home", icon: Home }] },
  {
    section: "Time",
    items: [
      { to: "/time", label: "My Time", icon: Clock, capability: "time.view_own" },
      { to: "/my-tasks", label: "My Tasks", icon: ListChecks, capability: "time.view_own" },
    ],
  },

  {
    section: "Work",
    items: [
      { to: "/projects", label: "Projects", icon: FolderKanban, capability: "projects.view" },
      {
        to: "/clients",
        label: "Clients",
        icon: Building2,
        app: "clients",
        capability: "clients.manage",
      },
    ],
  },
  {
    section: "Team",
    items: [
      { to: "/team", label: "Team", icon: Users, capability: "time.view_team" },
      { to: "/team/time", label: "Team Time", icon: Clock, capability: "time.view_team" },
      { to: "/teams", label: "Teams", icon: Users, capability: "teams.view" },
      {
        to: "/planner",
        label: "Planner",
        icon: CalendarRange,
        app: "planner",
        capability: "planner.view",
      },
    ],
  },
  {
    section: "Analyze",
    items: [{ to: "/reports", label: "Reports", icon: BarChart3, capability: "reports.view" }],
  },
  {
    section: "Finance",
    items: [
      {
        to: "/expenses",
        label: "Expenses",
        icon: Wallet,
        app: "expenses",
        capability: "expenses.view",
      },
      {
        to: "/invoices",
        label: "Invoices",
        icon: Receipt,
        app: "invoices",
        capability: "invoices.view",
      },
    ],
  },
  {
    section: "Workspace",
    items: [
      { to: "/apps", label: "Apps", icon: Blocks, capability: "apps.manage" },
      {
        to: "/integrations",
        label: "Integrations",
        icon: Blocks,
        capability: "projects.view",
      },
      {
        to: "/settings",
        label: "Settings",
        icon: Settings,
        capability: "organization.settings.view",
      },
    ],
  },
];

function OrgSwitcher({ collapsed }: { collapsed: boolean }) {
  const [createWorkspaceOpen, setCreateWorkspaceOpen] = useState(false);
  const perms = usePermissions();
  const {
    organizations,
    workspaces,
    activeOrganization,
    activeWorkspace,
    switchOrganization,
    switchWorkspace,
  } = useOrganization();

  return (
    <>
      <div className="flex h-12 items-center gap-2 border-b border-sidebar-border px-3">
      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded bg-primary text-[11px] font-bold text-primary-foreground">
        {(activeOrganization?.name ?? "CH").slice(0, 2).toUpperCase()}
      </div>
      {!collapsed ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="min-w-0 flex-1 rounded px-1 py-0.5 text-left hover:bg-accent">
              <span className="block truncate text-[13px] font-semibold">
                {activeOrganization?.name ?? "Chronoly"}
              </span>
              <span className="block truncate text-[10px] text-muted-foreground">
                {activeWorkspace?.name ?? "Workspace"}
              </span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuLabel className="text-[10px] tracking-wide text-muted-foreground uppercase">
              Organizations
            </DropdownMenuLabel>
            <DropdownMenuRadioGroup
              value={activeOrganization?.id ?? ""}
              onValueChange={(v) => switchOrganization(v)}
            >
              {organizations.map((o) => (
                <DropdownMenuRadioItem key={o.id} value={o.id} className="text-xs">
                  {o.name}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            {workspaces.length ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-[10px] tracking-wide text-muted-foreground uppercase">
                  Workspaces
                </DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={activeWorkspace?.id ?? ""}
                  onValueChange={(v) => switchWorkspace(v)}
                >
                  {workspaces.map((w) => (
                    <DropdownMenuRadioItem key={w.id} value={w.id} className="text-xs">
                      {w.name}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
                {perms.canManageWorkspace ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-xs"
                      onSelect={() => setCreateWorkspaceOpen(true)}
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add workspace
                    </DropdownMenuItem>
                  </>
                ) : null}
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      </div>
      <CreateWorkspaceDialog open={createWorkspaceOpen} onOpenChange={setCreateWorkspaceOpen} />
    </>
  );
}

function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const { me, settings } = useWorkspace();
  const perms = usePermissions();
  const identity = useIdentity();
  const signOut = useSignOut();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  return (
    <aside
      className={cn(
        "flex shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-150",
        collapsed ? "w-[56px]" : "w-[228px]",
      )}
    >
      <OrgSwitcher collapsed={collapsed} />

      <nav className="flex-1 overflow-y-auto px-2 py-2">
        {NAV.map((group) => {
          const items = group.items.filter(
            (i) => (!i.app || settings.apps[i.app]) && (!i.capability || perms.has(i.capability)),
          );
          if (!items.length) return null;
          return (
            <div key={group.section || "root"} className="mb-2">
              {group.section && !collapsed ? (
                <div className="px-2 pt-2 pb-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
                  {group.section}
                </div>
              ) : null}
              {items.map((item) => {
                const active = pathname === item.to || pathname.startsWith(`${item.to}/`);
                const Icon = item.icon;
                const link = (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={cn(
                      "mb-0.5 flex items-center gap-2.5 rounded px-2 py-1.5 text-[13px] transition-colors",
                      active
                        ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                        : "text-sidebar-foreground hover:bg-accent",
                      collapsed && "justify-center px-0",
                    )}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {!collapsed ? <span className="truncate">{item.label}</span> : null}
                  </Link>
                );
                return collapsed ? (
                  <Tooltip key={item.to}>
                    <TooltipTrigger asChild>{link}</TooltipTrigger>
                    <TooltipContent side="right">{item.label}</TooltipContent>
                  </Tooltip>
                ) : (
                  link
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="border-t border-sidebar-border p-2">
        <div className={cn("flex items-center gap-1", collapsed && "flex-col")}>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="ghost" size="sm" className="h-7 w-7 p-0">
                <CircleHelp className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">
              Help — what you can see and do here follows your role in this organization.
            </TooltipContent>
          </Tooltip>
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={onToggle}>
            {collapsed ? (
              <ChevronsRight className="h-4 w-4" />
            ) : (
              <ChevronsLeft className="h-4 w-4" />
            )}
          </Button>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className={cn(
                "mt-1 flex w-full items-center gap-2 rounded px-1.5 py-1.5 text-left hover:bg-accent",
                collapsed && "justify-center px-0",
              )}
            >
              <UserAvatar name={me.name} color={me.color} size={22} />
              {!collapsed ? (
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-medium">{me.name}</span>
                  <span className="block truncate text-[10px] text-muted-foreground">
                    {identity.email || (perms.role ? ROLE_LABEL[perms.role] : "")}
                  </span>
                </span>
              ) : null}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuLabel className="text-xs">
              <div className="truncate">{me.name}</div>
              <div className="truncate text-[10px] font-normal text-muted-foreground">
                {identity.email}
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild className="text-xs">
              <Link to="/settings" hash="profile">
                Profile
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild className="text-xs">
              <Link to="/settings">Account settings</Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-xs" onSelect={() => void signOut()}>
              Log out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </aside>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const ready = useHydrated();
  const [collapsed, setCollapsed] = useState(false);

  if (!ready) {
    return (
      <div className="flex h-screen">
        <div className="w-[228px] border-r border-border bg-sidebar p-3">
          <Skeleton className="h-6 w-24" />
          <div className="mt-4 space-y-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-6 w-full" />
            ))}
          </div>
        </div>
        <div className="flex-1 p-6">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="mt-4 h-64 w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <div className="hidden md:flex">
        <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 shrink-0 items-center gap-3 border-b border-border bg-surface px-3">
          <GlobalTimer className="max-w-[620px] flex-1" />
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto pb-16 md:pb-0">{children}</main>
        <MobileNav />
      </div>
    </div>
  );
}

function MobileNav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const perms = usePermissions();
  const all: { to: string; label: string; icon: typeof Home; capability?: Capability }[] = [
    { to: "/dashboard", label: "Home", icon: Home },
    { to: "/time", label: "Time", icon: Clock, capability: "time.view_own" },
    { to: "/projects", label: "Work", icon: FolderKanban },
    { to: "/team", label: "Team", icon: Users, capability: "time.view_team" },
    { to: "/settings", label: "More", icon: Settings, capability: "organization.settings.view" },
  ];
  const items = all.filter((i) => !i.capability || perms.has(i.capability));
  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-surface md:hidden">
      {items.map((i) => {
        const active = pathname === i.to || pathname.startsWith(`${i.to}/`);
        const Icon = i.icon;
        return (
          <Link
            key={i.to}
            to={i.to}
            className={cn(
              "flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px]",
              active ? "text-primary" : "text-muted-foreground",
            )}
          >
            <Icon className="h-4 w-4" />
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
