import type { Capability, OrganizationRole } from "./types";

/**
 * ROLE → CAPABILITIES. The single place role behaviour is defined.
 * Frontend only; Supabase RLS remains the real security boundary.
 */
export const ROLE_CAPABILITIES: Record<OrganizationRole, readonly Capability[]> = {
  owner: [
    "organization.manage",
    "organization.settings.manage",
    "organization.settings.view",
    "organization.billing.manage",
    "workspace.manage",
    "members.view",
    "members.manage",
    "members.roles.manage",
    "teams.manage",
    "projects.create",
    "projects.manage",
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
    "expenses.view",
    "invoices.view",
    "integrations.manage",
    "apps.manage",
    "audit.view",
  ],
  admin: [
    "organization.settings.manage",
    "organization.settings.view",
    "workspace.manage",
    "members.view",
    "members.manage",
    "members.roles.manage",
    "teams.manage",
    "projects.create",
    "projects.manage",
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
    "expenses.view",
    "invoices.view",
    "integrations.manage",
    "apps.manage",
    "audit.view",
  ],
  manager: [
    "organization.settings.view",
    "members.view",
    "teams.manage",
    "projects.create",
    "projects.manage",
    "projects.view_private",
    "tasks.create",
    "tasks.manage",
    "time.view_own",
    "time.view_team",
    "time.edit_own",
    "clients.manage",
    "planner.view",
    "planner.manage",
    "reports.view",
  ],
  member: ["members.view", "tasks.create", "time.view_own", "time.edit_own"],
  guest: ["time.view_own", "time.edit_own"],
};

export function hasCapability(
  role: OrganizationRole | null | undefined,
  capability: Capability,
): boolean {
  if (!role) return false;
  return ROLE_CAPABILITIES[role].includes(capability);
}

export const ROLE_LABEL: Record<OrganizationRole, string> = {
  owner: "Owner",
  admin: "Admin",
  manager: "Manager",
  member: "Member",
  guest: "Guest",
};

export const ROLE_ORDER: OrganizationRole[] = ["owner", "admin", "manager", "member", "guest"];
