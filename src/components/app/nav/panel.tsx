import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Pin, PinOff, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useIdentity } from "../workspace";
import { fetchProjects } from "@/lib/projects/api";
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
      <span className="min-w-0 flex-1 truncate">{row.label}</span>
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

function RecentProjectLinks() {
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
        sort: "updated",
        search: "",
      }),
    enabled: Boolean(orgId && workspaceId),
  });
  const unique = Array.from(
    new Map((data ?? []).map((project) => [project.name.trim().toLocaleLowerCase(), project])).values(),
  );
  const projects = [...unique].sort((a, b) => Number(b.favorite) - Number(a.favorite)).slice(0, 5);

  return (
    <>
      {projects.length ? (
        projects.map((project) => (
          <Link
            key={project.id}
            to="/projects/$id"
            params={{ id: project.id }}
            className="mb-0.5 flex items-center gap-2 rounded px-2 py-1.5 text-[12px] text-sidebar-foreground hover:bg-accent"
          >
            <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />
            <span className="min-w-0 flex-1 truncate">{project.name}</span>
            {project.favorite ? <Star className="h-3 w-3 shrink-0 text-muted-foreground" /> : null}
          </Link>
        ))
      ) : (
        <div className="px-2 py-1 text-[11px] text-muted-foreground">No recent projects.</div>
      )}
      <Link
        to="/projects"
        className="mt-1 block rounded px-2 py-1.5 text-[12px] font-medium text-primary hover:bg-accent"
      >
        View all projects
      </Link>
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
  if (!section) return null;
  let previousGroup: string | undefined;

  return (
    <aside className="flex w-[228px] shrink-0 flex-col border-r border-sidebar-border bg-sidebar" onClick={() => onNavigate?.()}>
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-sidebar-border px-3">
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{section.label}</span>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 w-7 p-0"
          aria-label={pinned ? "Unpin panel" : "Pin panel open"}
          onClick={(event) => {
            event.stopPropagation();
            onTogglePin();
          }}
        >
          {pinned ? <Pin className="h-4 w-4" /> : <PinOff className="h-4 w-4" />}
        </Button>
      </div>
      <div className="flex-1 overflow-hidden px-2 py-2">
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
            <SectionHeading>Recent projects</SectionHeading>
            <RecentProjectLinks />
          </>
        ) : null}
      </div>
    </aside>
  );
}