export type DashboardView = "company" | "my-work";

export function isDashboardView(value: unknown): value is DashboardView {
  return value === "company" || value === "my-work";
}

/** Preferences never grant company access; the current organization role does. */
export function dashboardView(role: string | null, preference: DashboardView): DashboardView {
  return role === "owner" ? preference : "my-work";
}

export function personalProjectScope(membershipId: string | null) {
  return { membershipId, onlyMine: true } as const;
}
