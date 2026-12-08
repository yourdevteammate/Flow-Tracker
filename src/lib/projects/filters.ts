import type { ProjectStatus, ProjectVisibility } from "./api";
import type { ProjectHealth } from "./health";

export interface ProjectFilterState {
  workspaceId: string;
  status: ProjectStatus | "all" | "open";
  teamId: string;
  clientId: string;
  visibility: ProjectVisibility | "all";
  source: "all" | "internal" | "integration";
  health: ProjectHealth | "all";
  favorites: boolean;
  mine: boolean;
}

/**
 * The state every person lands on: their own workspace, nothing narrowed down.
 * Filters are never restored from a previous visit.
 */
export const defaultProjectFilters = (
  workspaceId: string | null | undefined,
): ProjectFilterState => ({
  workspaceId: workspaceId ?? "all",
  status: "open",
  teamId: "all",
  clientId: "all",
  visibility: "all",
  source: "all",
  health: "all",
  favorites: false,
  mine: false,
});

/** How many filters the person has actually changed from that default. */
export const countActiveProjectFilters = (
  filters: ProjectFilterState,
  defaultWorkspaceId: string | null | undefined,
): number => {
  const base = defaultProjectFilters(defaultWorkspaceId);
  return (
    Number(filters.workspaceId !== base.workspaceId) +
    Number(filters.status !== base.status) +
    Number(filters.teamId !== base.teamId) +
    Number(filters.clientId !== base.clientId) +
    Number(filters.visibility !== base.visibility) +
    Number(filters.source !== base.source) +
    Number(filters.health !== base.health) +
    Number(filters.favorites !== base.favorites) +
    Number(filters.mine !== base.mine)
  );
};
