/** Organization-level role, always resolved from `organization_memberships.role`. */
export type OrganizationRole = "owner" | "admin" | "manager" | "member" | "guest";

/** Project-scoped role from `project_members.project_role`. */
export type ProjectRole = "owner" | "manager" | "member";

/** Project visibility from `projects.visibility`. */
export type ProjectVisibility = "workspace" | "private";

/**
 * Capabilities are the unit of authorization in the UI.
 * Roles map to capabilities; components ask for capabilities, never roles.
 */
export const CAPABILITIES = [
  "organization.manage",
  "organization.settings.manage",
  "organization.settings.view",
  "organization.billing.manage",
  "workspace.manage",
  "members.view",
  "members.manage",
  "members.roles.manage",
  "teams.manage",
  "teams.view",
  "teams.create",
  "teams.manage_members",
  "teams.assign_leads",
  "teams.archive",
  "teams.view_activity",
  "projects.view",
  "projects.create",
  "projects.manage",
  "projects.archive",
  "projects.manage_members",
  "projects.change_visibility",
  "projects.change_owner",
  "projects.manage_sections",
  "projects.view_activity",
  "projects.view_private",

  "tasks.create",
  "tasks.manage",
  "time.view_own",
  "time.view_team",
  "time.edit_own",
  "time.edit_others",
  "timesheets.approve",
  "financials.view",
  "financials.manage",
  "clients.manage",
  "planner.view",
  "planner.manage",
  "reports.view",
  "reports.view_team",
  "expenses.view",
  "invoices.view",
  "integrations.manage",
  "apps.manage",
  "audit.view",
] as const;

export type Capability = (typeof CAPABILITIES)[number];

export interface ProjectAccessContext {
  role: OrganizationRole;
  visibility: ProjectVisibility;
  projectRole?: ProjectRole | null;
  isProjectMember?: boolean;
}

/** Role inside a single team — completely separate from the organization role. */
export type TeamRole = "lead" | "member";

export interface TeamAccessContext {
  role: OrganizationRole;
  /** The signed-in person's role inside this specific team, if any. */
  teamRole?: TeamRole | null;
  /** Whether the person can reach the team's workspace. */
  hasWorkspaceAccess?: boolean;
}
