import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CircleDot, Pin, PinOff, Plus, Search, Shield, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useIdentity } from "../workspace";
import { UserAvatar } from "../common";
import { useOrganization } from "@/lib/auth/organization-context";
import { usePermissions, ROLE_LABEL } from "@/lib/permissions";
import { usePlatformPermissions } from "@/lib/platform";
import { useSignOut } from "@/lib/auth/use-sign-out";
import { fetchProjects } from "@/lib/projects/api";
import { fetchConnections } from "@/lib/integrations/api";
import { fetchActiveTimer } from "@/lib/time/api";
import { providerLabel } from "@/lib/integrations/registry";
import type { NavRow, NavSection } from "./nav-config";

function RowLink({ row, pathname }: { row: NavRow; pathname: string }) {
  const active = pathname === row.to || pathname.startsWith(`${row.to}/`);
  const Icon = row.icon;
  return (
    <Link
      to={row.to}
      {...(row.hash ? { hash: row.hash } : {})}
      className={cn(
        "mb-0.5 flex items-center gap-2.5 rounded px-2 py-1.5 text-[13px] transition-colors",
        active
          ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
          : "text-sidebar-foreground hover:bg-accent",
      )}
    >
      {Icon ? <Icon className="h-4 w-4 shrink-0" /> : null}
      <span className="min-w-0 flex-1 truncate">
        {row.label}
        {row.hint ? (
          <span className="block truncate text-[10px] text-muted-foreground">{row.hint}</span>
        ) : null}
      </span>
    </Link>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-2 pt-3 pb-1 text-[10px] font-semibold tracking-wider text-muted-foreground uppercase">
      {children}
    </div>
  );
}

function ProjectLinks({ search, limit }: { search?: string; limit: number }) {
  const identity = useIdentity();
  const orgId = identity.organizationId;
  const { data } = useQuery({
    queryKey: ["nav-projects", orgId, identity.membershipId, search ?? ""],
    queryFn: () =>
      fetchProjects({
        organizationId: orgId!,
        membershipId: identity.membershipId,
        status: "open",
        sort: "updated",
        search: search ?? "",
      }),
    enabled: Boolean(orgId),
  });
  const projects = (data ?? []).slice(0, limit);
  if (!projects.length) {
    return <div className="px-2 py-1 text-[11px] text-muted-foreground">No projects yet.</div>;
  }
  return (
    <>
      {projects.map((p) => (
        <Link
          key={p.id}
          to="/projects/$id"
          params={{ id: p.id }}
          className="mb-0.5 flex items-center gap-2 rounded px-2 py-1.5 text-[12px] text-sidebar-foreground hover:bg-accent"
        >
          <span
            className="h-2 w-2 shrink-0 rounded-full bg-primary"
            style={p.color ? { backgroundColor: p.color } : undefined}
          />
          <span className="min-w-0 flex-1 truncate">{p.name}</span>
          {p.favorite ? <Star className="h-3 w-3 shrink-0 text-muted-foreground" /> : null}
        </Link>
      ))}
    </>
  );
}

function RunningTimer() {
  const { membershipId } = useIdentity();
  const { data: timer } = useQuery({
    queryKey: ["active-timer", membershipId],
    queryFn: () => fetchActiveTimer(membershipId!),
    enabled: Boolean(membershipId),
  });
  if (!timer) return null;
  return (
    <div className="mx-2 mt-2 flex items-center gap-2 rounded border border-sidebar-border px-2 py-1.5 text-[11px]">
      <CircleDot className="h-3.5 w-3.5 shrink-0 text-primary" />
      <span className="min-w-0 flex-1 truncate">{timer.description || "Timer running"}</span>
    </div>
  );
}

function ConnectionList() {
  const identity = useIdentity();
  const orgId = identity.organizationId;
  const { data } = useQuery({
    queryKey: ["nav-connections", orgId],
    queryFn: () => fetchConnections(orgId!),
    enabled: Boolean(orgId),
  });
  const rows = data ?? [];
  if (!rows.length) {
    return <div className="px-2 py-1 text-[11px] text-muted-foreground">No connected apps.</div>;
  }
  return (
    <>
      {rows.map((c) => (
        <div key={c.id} className="flex items-center gap-2 px-2 py-1.5 text-[12px]">
          <span className="min-w-0 flex-1 truncate">{providerLabel(c.provider)}</span>
          <span className="shrink-0 text-[10px] text-muted-foreground capitalize">{c.status}</span>
        </div>
      ))}
    </>
  );
}

function AccountBlock() {
  const identity = useIdentity();
  const perms = usePermissions();
  const platform = usePlatformPermissions();
  const signOut = useSignOut();
  const { organizations, workspaces, activeOrganization, activeWorkspace, switchOrganization, switchWorkspace } =
    useOrganization();

  return (
    <>
      {organizations.length > 1 ? (
        <>
          <SectionHeading>Organizations</SectionHeading>
          {organizations.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => switchOrganization(o.id)}
              className={cn(
                "mb-0.5 flex w-full items-center rounded px-2 py-1.5 text-left text-[12px] hover:bg-accent",
                activeOrganization?.id === o.id && "bg-sidebar-accent font-medium",
              )}
            >
              <span className="truncate">{o.name}</span>
            </button>
          ))}
        </>
      ) : null}

      {workspaces.length > 1 ? (
        <>
          <SectionHeading>Workspaces</SectionHeading>
          {workspaces.map((w) => (
            <button
              key={w.id}
              type="button"
              onClick={() => switchWorkspace(w.id)}
              className={cn(
                "mb-0.5 flex w-full items-center rounded px-2 py-1.5 text-left text-[12px] hover:bg-accent",
                activeWorkspace?.id === w.id && "bg-sidebar-accent font-medium",
              )}
            >
              <span className="truncate">{w.name}</span>
            </button>
          ))}
        </>
      ) : null}

      {platform.isPlatformAdmin ? (
        <>
          <SectionHeading>Timeflow staff</SectionHeading>
          <Link
            to="/admin"
            className="mb-0.5 flex items-center gap-2 rounded px-2 py-1.5 text-[12px] hover:bg-accent"
          >
            <Shield className="h-3.5 w-3.5" />
            <span className="min-w-0 flex-1 truncate">Platform admin</span>
          </Link>
        </>
      ) : null}

      <SectionHeading>Account</SectionHeading>
      <Link
        to="/settings"
        hash="profile"
        className="mb-0.5 flex items-center gap-2 rounded px-2 py-1.5 text-[12px] hover:bg-accent"
      >
        <UserAvatar name={identity.name} size={18} />
        <span className="min-w-0 flex-1 truncate">
          {identity.name}
          <span className="block truncate text-[10px] text-muted-foreground">
            {identity.email || (perms.role ? ROLE_LABEL[perms.role] : "")}
          </span>
        </span>
      </Link>
      <button
        type="button"
        onClick={() => void signOut()}
        className="mb-0.5 flex w-full items-center rounded px-2 py-1.5 text-left text-[12px] hover:bg-accent"
      >
        Log out
      </button>
    </>
  );
}

export function NavPanel({
  section,
  pathname,
  pinned,
  onTogglePin,
  hasWorkspace,
  onNavigate,
}: {
  section: NavSection | null;
  pathname: string;
  pinned: boolean;
  onTogglePin: () => void;
  hasWorkspace: boolean;
  onNavigate?: () => void;
}) {
  const perms = usePermissions();
  const [projectSearch, setProjectSearch] = useState("");
  if (!section) return null;

  return (
    <div
      className="flex w-[228px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar"
      onClick={() => onNavigate?.()}
    >
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-sidebar-border px-3">
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{section.label}</span>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 w-7 p-0"
          aria-label={pinned ? "Unpin panel" : "Pin panel open"}
          onClick={(e) => {
            e.stopPropagation();
            onTogglePin();
          }}
        >
          {pinned ? <Pin className="h-4 w-4" /> : <PinOff className="h-4 w-4" />}
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto px-2 py-2">
        {!hasWorkspace ? (
          <div className="px-2 py-3 text-[12px] text-muted-foreground">
            Choose a workspace to get started.
          </div>
        ) : null}

        {section.rows.map((row) => (
          <RowLink key={`${row.to}${row.hash ?? ""}${row.label}`} row={row} pathname={pathname} />
        ))}

        {section.extra === "recentProjects" && hasWorkspace ? (
          <>
            <SectionHeading>Recent projects</SectionHeading>
            <ProjectLinks limit={6} />
          </>
        ) : null}

        {section.extra === "myTimer" ? <RunningTimer /> : null}

        {section.extra === "projectList" && hasWorkspace ? (
          <>
            <div className="mt-3 flex items-center gap-1 px-1">
              <div className="relative min-w-0 flex-1">
                <Search className="absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={projectSearch}
                  onChange={(e) => setProjectSearch(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  placeholder="Search projects"
                  className="h-7 pl-7 text-[12px]"
                />
              </div>
              {perms.canCreateProject ? (
                <Button asChild variant="ghost" size="sm" className="h-7 w-7 shrink-0 p-0">
                  <Link to="/projects" aria-label="New project">
                    <Plus className="h-4 w-4" />
                  </Link>
                </Button>
              ) : null}
            </div>
            <SectionHeading>Projects</SectionHeading>
            <ProjectLinks search={projectSearch} limit={20} />
          </>
        ) : null}

        {section.extra === "connections" && hasWorkspace ? (
          <>
            <SectionHeading>Connected apps</SectionHeading>
            <ConnectionList />
          </>
        ) : null}

        {section.extra === "account" ? <AccountBlock /> : null}
      </div>
    </div>
  );
}
