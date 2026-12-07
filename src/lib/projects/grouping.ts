import type { ProjectStatus, ProjectType } from "./api";

export type ProjectGroupSort = "name" | "status" | "due";

export const PROJECT_GROUP_SORTS: { value: ProjectGroupSort; label: string }[] = [
  { value: "name", label: "Name" },
  { value: "status", label: "Status" },
  { value: "due", label: "Due date" },
];

const STATUS_ORDER: Record<ProjectStatus, number> = {
  active: 0,
  planned: 1,
  on_hold: 2,
  completed: 3,
  archived: 4,
};

interface Sortable {
  name: string;
  status: ProjectStatus;
  dueDate: string | null;
}

const byName = (a: Sortable, b: Sortable) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: "base" });

/** Due date with empty last; ties broken by name. */
export function sortProjects<T extends Sortable>(list: T[], sort: ProjectGroupSort): T[] {
  return [...list].sort((a, b) => {
    if (sort === "status") return STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || byName(a, b);
    if (sort === "due") {
      if (!a.dueDate && b.dueDate) return 1;
      if (a.dueDate && !b.dueDate) return -1;
      return (a.dueDate ?? "").localeCompare(b.dueDate ?? "") || byName(a, b);
    }
    return byName(a, b);
  });
}

export function isProjectGroupSort(v: unknown): v is ProjectGroupSort {
  return v === "name" || v === "status" || v === "due";
}

export const PROJECT_CATEGORIES: { value: ProjectType; label: string }[] = [
  { value: "client", label: "Client" },
  { value: "internal", label: "Internal" },
  { value: "radar", label: "Radar" },
];

export const PROJECT_CATEGORY_LABEL: Record<ProjectType, string> = {
  client: "Client",
  internal: "Internal",
  radar: "Radar",
};

/** Splits into Client, Internal and Radar, preserving input order. */
export function groupByType<T extends { projectType: ProjectType }>(list: T[]) {
  return {
    client: list.filter((p) => p.projectType === "client"),
    internal: list.filter((p) => p.projectType === "internal"),
    radar: list.filter((p) => p.projectType === "radar"),
  };
}

/** Client projects need a client; internal ones must not have one. */
export function projectTypeClientError(type: ProjectType, clientId: string | null | undefined) {
  if (type === "client" && !clientId) return "Choose a client for a client project";
  if (type === "internal" && clientId) return "Internal projects can't have a client";
  return null;
}
