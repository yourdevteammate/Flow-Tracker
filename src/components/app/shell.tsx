import { DesktopShell } from "@/components/app/desktop-shell";
import { InhouseSyncPump } from "@/components/app/inhouse-sync-pump";
import { ClientRequirementsBell } from "@/components/app/client-requirements-bell";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  BarChart3,
  Clock,
  FolderKanban,
  Home,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sun,
  Users,
  ChevronsUpDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useTheme } from "@/lib/theme";
import { useHydrated, useWorkspace } from "./workspace";
import { GlobalTimer } from "./global-timer";
import { usePermissions, type Capability } from "@/lib/permissions";
import { useOrganization } from "@/lib/auth/organization-context";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NavRail } from "./nav/rail";
import { NavPanel } from "./nav/panel";
import {
  DEFAULT_NAV_PREFERENCE,
  NAV_SECTIONS,
  readNavPreference,
  railClickTarget,
  sectionForPath,
  writeNavPreference,
  type NavPreference,
  type NavSection,
} from "./nav/nav-config";

function useNavPreference() {
  const [pref, setPref] = useState<NavPreference>(DEFAULT_NAV_PREFERENCE);
  useEffect(() => setPref(readNavPreference()), []);
  const update = (patch: Partial<NavPreference>) =>
    setPref((prev) => {
      const next = { ...prev, ...patch };
      writeNavPreference(next);
      return next;
    });
  return [pref, update] as const;
}

export function AppShell({ children }: { children: ReactNode }) {
  const ready = useHydrated();
  const { settings, isLoading: workspaceLoading } = useWorkspace();
  const perms = usePermissions();
  const { activeOrganization, activeWorkspace, workspaces, switchWorkspace } = useOrganization();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const navigate = useNavigate();
  const [pref, setPref] = useNavPreference();

  // Due-date reminder check while the app is open (at most every 15 minutes per browser).
  useEffect(() => {
    if (!activeOrganization) return;
    const run = () => {
      const key = "ft-due-reminders-at";
      const last = Number(localStorage.getItem(key) ?? 0);
      if (Date.now() - last < 15 * 60 * 1000) return;
      localStorage.setItem(key, String(Date.now()));
      void import("@/lib/notifications/task-emails.functions")
        .then(({ runDueReminders }) => runDueReminders())
        .catch(() => undefined);
    };
    run();
    const id = setInterval(run, 15 * 60 * 1000);
    return () => clearInterval(id);
  }, [activeOrganization]);

  // Only sections with at least one permitted row are shown at all.
  const sections: NavSection[] = useMemo(
    () => {
      const role = perms.role;
      return NAV_SECTIONS.filter((section) => !section.roles || (role && section.roles.includes(role)))
        .map((section) => ({
          ...section,
          rows: section.rows.filter(
            (r) =>
              (!r.app || settings.apps[r.app]) &&
              (!r.capability || perms.has(r.capability as Capability)) &&
              (!r.roles || (role && r.roles.includes(role))),
          ),
        }))
        .filter(
          (section) =>
            section.rows.length > 0 &&
            (!section.anyOf || section.anyOf.some((c) => perms.has(c))),
        );
    },
    [perms, settings],
  );

  const activeSection = sectionForPath(sections, pathname);
  const [selected, setSelected] = useState<string | null>(null);
  const currentKey =
    (selected && sections.some((s) => s.key === selected) ? selected : null) ??
    activeSection ??
    sections[0]?.key ??
    null;
  const panelSection = sections.find((s) => s.key === currentKey) ?? null;
  const panelVisible = pref.pinned || Boolean(selected);
  const closePanel = () => {
    setPref({ pinned: false });
    setSelected(null);
  };
  const openPanel = () => {
    setSelected(activeSection ?? sections[0]?.key ?? null);
    setPref({ pinned: true });
  };

  if (!ready || workspaceLoading) {
    return (
      <div className="flex h-screen min-h-0 max-w-full overflow-hidden supports-[height:100dvh]:h-dvh">
        <div className="w-[228px] border-r border-border bg-sidebar p-3">
          <Skeleton className="h-6 w-24" />
          <div className="mt-4 space-y-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-6 w-full" />
            ))}
          </div>
        </div>
        <div className="min-w-0 flex-1 overflow-hidden p-6">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="mt-4 h-64 w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen min-h-0 max-w-full overflow-hidden bg-background supports-[height:100dvh]:h-dvh">
      <div className="hidden min-h-0 shrink-0 md:flex">
        <NavRail
          sections={sections}
          activeSection={activeSection}
          selected={panelVisible ? (currentKey ?? "") : ""}
           onSelect={(key) => {
             const target = railClickTarget(sections.find((s) => s.key === key));
             if (target) {
               void navigate({ to: target });
               if (!pref.pinned) setSelected(null);
               return;
             }
             if (panelVisible && currentKey === key) closePanel();
             else setSelected(key);
           }}
          orgInitials={(activeOrganization?.name ?? "CH").slice(0, 2).toUpperCase()}
        />
        {panelVisible ? (
          <NavPanel
            section={panelSection}
            pathname={pathname}
             onClose={closePanel}
            hasWorkspace={Boolean(activeWorkspace)}
            onNavigate={() => {
              if (!pref.pinned) setSelected(null);
            }}
          />
        ) : null}
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
         <header className="glass-surface relative z-20 flex h-14 min-w-0 shrink-0 items-center gap-3 border-b border-border px-4 shadow-sm">
          <Button
            variant="ghost"
            size="sm"
             className="hidden h-8 w-8 p-0 md:inline-flex"
             aria-label={panelVisible ? "Hide navigation panel" : "Show navigation panel"}
             onClick={() => (panelVisible ? closePanel() : openPanel())}
          >
             {panelVisible ? (
              <PanelLeftClose className="h-4 w-4" />
            ) : (
              <PanelLeftOpen className="h-4 w-4" />
            )}
          </Button>
          {workspaces.length > 1 ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                 <Button variant="ghost" size="sm" className="inline-flex h-8 max-w-[220px] gap-1.5 px-2.5 text-sm">
                  <span className="truncate">{activeWorkspace?.name ?? "Choose workspace"}</span>
                  <ChevronsUpDown className="h-3.5 w-3.5 shrink-0" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-56">
                <DropdownMenuLabel>Workspace</DropdownMenuLabel>
                {workspaces.map((workspace) => (
                  <DropdownMenuItem key={workspace.id} onSelect={() => switchWorkspace(workspace.id)}>
                    {workspace.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
          <GlobalTimer className="min-w-0 max-w-[620px] flex-1" />
          <ClientRequirementsBell />
          <DesktopShell />
          <InhouseSyncPump />
          <div className="md:hidden">
            <ThemeToggle />
          </div>
        </header>
        <main className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain pb-16 md:pb-0">{children}</main>
        <MobileNav />
      </div>
    </div>
  );
}

/** Sun/moon button that flips the whole app between light and dark. */
function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-7 w-7 shrink-0 p-0"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={toggle}
    >
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}

function MobileNav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const perms = usePermissions();
  const all: { to: string; label: string; icon: typeof Home; capability?: Capability; roles?: string[] }[] = [
    { to: "/dashboard", label: "Home", icon: Home },
    { to: "/my-tasks", label: "My Work", icon: Clock, capability: "time.view_own" },
    { to: "/projects", label: "Projects", icon: FolderKanban, capability: "projects.view" },
    { to: "/team/time", label: "Team", icon: Users, capability: "time.view_team" },
    { to: "/reports", label: "Insights", icon: BarChart3, capability: "reports.view" },
    { to: "/settings", label: "Admin", icon: Settings, capability: "organization.settings.view", roles: ["owner", "admin"] },
  ];
  const items = all.filter((i) =>
    (!i.capability || perms.has(i.capability)) && (!i.roles || (perms.role && i.roles.includes(perms.role))),
  );
  return (
    <nav className="glass-strong fixed inset-x-0 bottom-0 z-30 flex border-t border-border md:hidden">
      {items.map((i) => {
        const active = pathname === i.to || pathname.startsWith(`${i.to}/`);
        const Icon = i.icon;
        return (
          <Link
            key={i.to}
            to={i.to}
            className={cn(
              "flex min-h-14 flex-1 flex-col items-center justify-center gap-1 py-2 text-[11px]",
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
