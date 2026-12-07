import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Building2, ChevronDown, ChevronRight, Star, X } from "lucide-react";
import { usePermissions } from "@/lib/permissions";
import { fetchClients } from "@/lib/clients/api";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useIdentity } from "../workspace";
import { fetchProjects, type ProjectRow } from "@/lib/projects/api";
import { groupByType } from "@/lib/projects/grouping";
import { ProjectHealthBadge } from "../project-health-badge";
import { useProjectHealth } from "@/lib/projects/use-project-health";
import type { ProjectHealthRow } from "@/lib/projects/health";
import { isStringArray, useUiPreference } from "@/lib/preferences/ui-preferences";
import type { NavRow, NavSection } from "./nav-config";

function RowLink({ row, pathname }: { row: NavRow; pathname: string }) {
  const active = pathname === row.to || pathname.startsWith(`${row.to}/`);
  const Icon = row.icon;
  return (
    <Link
      to={row.to}
      {...(row.hash ? { hash: row.hash } : {})}
      className={cn(
        "mb-1 flex min-h-9 items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors",
        active
          ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground"
          : "text-sidebar-foreground hover:bg-accent",
      )}
    >
      {Icon ? <Icon className="h-[17px] w-[17px] shrink-0 stroke-[1.75]" /> : null}
      <span className="min-w-0 flex-1 truncate">{row.label}</span>
    </Link>
  );
}

function SectionHeading({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-2.5 pt-4 pb-1.5 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
      {children}
    </div>
  );
}

function ProjectLink({
  project,
  pathname,
  health,
}: {
  project: ProjectRow;
  pathname: string;
  health: ProjectHealthRow | undefined;
}) {
  const active = pathname === `/projects/${project.id}`;
  return (
    <Link
      to="/projects/$id"
      params={{ id: project.id }}
      title={project.name}
      className={cn(
        "mb-1 flex min-h-8 items-center gap-2 rounded-md px-2.5 py-1.5 text-sm hover:bg-accent",
        active ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "text-sidebar-foreground",
      )}
    >
      <span
        className="h-2 w-2 shrink-0 rounded-full bg-primary"
        style={project.color ? { background: project.color } : undefined}
      />
      <span className="min-w-0 flex-1 truncate">{project.name}</span>
      <ProjectHealthBadge row={health} compact />
      {project.favorite ? <Star className="h-3 w-3 shrink-0 text-muted-foreground" /> : null}
    </Link>
  );
}

function ProjectNavLinks({ pathname }: { pathname: string }) {
  const identity = useIdentity();
  const orgId = identity.organizationId;
  const workspaceId = identity.workspaceId;
  const { data } = useQuery({
    // Scoped to the workspace you are in — a project never shows in another workspace.
    queryKey: ["nav-projects", orgId, workspaceId, identity.membershipId],
    queryFn: () =>
      fetchProjects({
        organizationId: orgId ?? "",
        membershipId: identity.membershipId,
        workspaceId: workspaceId ?? "all",
        status: "open",
        sort: "name",
        search: "",
      }),
    enabled: Boolean(orgId && workspaceId),
  });
  const [collapsed, setCollapsed] = useUiPreference<string[]>(
    orgId,
    identity.userId,
    "sidebar.projects.collapsed",
    [],
    isStringArray,
  );
  const healthQuery = useProjectHealth(workspaceId);
  const health = healthQuery.data;
  const all = data ?? [];
  const favorites = all.filter((p) => p.favorite);
  const { client, internal, radar } = groupByType(all);
  const groups = [
    { key: "client", label: "Client", rows: client },
    { key: "internal", label: "Internal", rows: internal },
    { key: "radar", label: "Radar", rows: radar },
  ];
  const perms = usePermissions();
  const canSeeClients = perms.has("clients.manage");
  const clientsQuery = useQuery({
    queryKey: ["nav-clients", orgId, workspaceId],
    queryFn: () => fetchClients({ organizationId: orgId ?? "", workspaceId: workspaceId ?? "all", status: "active" }),
    enabled: Boolean(orgId && workspaceId && canSeeClients),
  });

  return (
    <>
      {favorites.length ? (
        <>
          <SectionHeading>Favorites</SectionHeading>
          {favorites.map((project) => (
            <ProjectLink key={`fav-${project.id}`} project={project} pathname={pathname} health={health?.get(project.id)} />
          ))}
        </>
      ) : null}
      {groups.map((g) => {
        const open = !collapsed.includes(g.key);
        return (
          <div key={g.key}>
            <button
              type="button"
              aria-expanded={open}
              onClick={(event) => {
                event.stopPropagation();
                setCollapsed(open ? [...collapsed, g.key] : collapsed.filter((k) => k !== g.key));
              }}
              className="flex w-full items-center gap-1 px-2.5 pt-4 pb-1.5 text-left text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase hover:text-foreground"
            >
              {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
              <span className="flex-1">{g.label}</span>
              <span className="font-normal tracking-normal">{g.rows.length}</span>
            </button>
            {open
              ? g.rows.length
                ? g.rows.map((project) => (
                    <ProjectLink key={project.id} project={project} pathname={pathname} health={health?.get(project.id)} />
                  ))
                : <div className="px-2.5 py-1 text-xs text-muted-foreground">No {g.label.toLowerCase()} projects</div>
              : null}
          </div>
        );
      })}
      {canSeeClients ? (
        <div className="mt-3 border-t border-sidebar-border pt-3">
          <RowLink row={{ to: "/clients", label: "All Clients", icon: Building2 }} pathname={pathname === "/clients" ? pathname : ""} />
          {(clientsQuery.data ?? []).map((c) => {
            const active = pathname === `/clients/${c.id}`;
            return (
              <Link
                key={c.id}
                to="/clients/$id"
                params={{ id: c.id }}
                title={c.name}
                className={cn(
                  "mb-1 flex min-h-8 items-center gap-2 rounded-md px-2.5 py-1.5 text-sm hover:bg-accent",
                  active ? "bg-sidebar-accent font-medium text-sidebar-accent-foreground" : "text-sidebar-foreground",
                )}
              >
                <span className="min-w-0 flex-1 truncate">{c.name}</span>
              </Link>
            );
          })}
        </div>
      ) : null}
    </>
  );
}

export function NavPanel({
  section,
  pathname,
  onClose,
  hasWorkspace,
  onNavigate,
}: {
  section: NavSection | null;
  pathname: string;
  onClose: () => void;
  hasWorkspace: boolean;
  onNavigate?: () => void;
}) {
  if (!section) return null;
  let previousGroup: string | undefined;

  return (
    <aside className="glass-surface flex min-h-0 w-[236px] shrink-0 flex-col overflow-hidden border-r border-sidebar-border" onClick={() => onNavigate?.()}>
      <div className="flex h-14 shrink-0 items-center gap-1 border-b border-sidebar-border px-4">
        <span className="font-display min-w-0 flex-1 truncate text-xl">{section.label}</span>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 w-8 p-0"
          aria-label="Close navigation panel"
          onClick={(event) => {
            event.stopPropagation();
            onClose();
          }}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-2.5 py-3">
        {!hasWorkspace ? (
          <div className="px-2 py-3 text-[12px] text-muted-foreground">Choose a workspace to get started.</div>
        ) : null}
        {section.rows.map((row) => {
          const heading = row.group && row.group !== previousGroup ? <SectionHeading>{row.group}</SectionHeading> : null;
          previousGroup = row.group;
          return (
            <div key={`${row.to}${row.hash ?? ""}${row.label}`}>
              {heading}
              <RowLink row={row} pathname={pathname} />
            </div>
          );
        })}
        {section.extra === "recentProjects" && hasWorkspace ? (
          <>
            <ProjectNavLinks pathname={pathname} />
          </>
        ) : null}
      </div>
    </aside>
  );
}