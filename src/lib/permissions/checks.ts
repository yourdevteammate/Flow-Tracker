import { hasCapability } from "./matrix";
import type {
  Capability,
  OrganizationRole,
  ProjectAccessContext,
  ProjectRole,
  TeamAccessContext,
  TeamRole,
} from "./types";

/** Organization settings that influence what a member may do. */
export interface PermissionSettings {
  allowMemberProjectCreation: boolean;
  allowManualTime: boolean;
  allowMemberTimeEditing: boolean;
}

export const DEFAULT_PERMISSION_SETTINGS: PermissionSettings = {
  allowMemberProjectCreation: true,
  allowManualTime: true,
  allowMemberTimeEditing: true,
};

export interface RoleContext {
  role: OrganizationRole | null;
  settings?: PermissionSettings;
}

const settingsOf = (ctx: RoleContext) => ctx.settings ?? DEFAULT_PERMISSION_SETTINGS;
const can = (ctx: RoleContext, cap: Capability) => hasCapability(ctx.role, cap);

/* ---------------- organization ---------------- */
export const canManageOrganization = (c: RoleContext) => can(c, "organization.manage");
export const canManageOrganizationSettings = (c: RoleContext) =>
  can(c, "organization.settings.manage");
export const canViewOrganizationSettings = (c: RoleContext) => can(c, "organization.settings.view");
export const canManageWorkspace = (c: RoleContext) => can(c, "workspace.manage");
export const canManageSubscription = (c: RoleContext) => can(c, "organization.billing.manage");
/** Owner-only for now: the client Billing page. */
export const canViewBilling = (c: RoleContext) => can(c, "billing.view");
export const canViewAuditLogs = (c: RoleContext) => can(c, "audit.view");
export const canManageIntegrations = (c: RoleContext) => can(c, "integrations.manage");
export const canManageApps = (c: RoleContext) => can(c, "apps.manage");

/* ---------------- members & teams ---------------- */
export const canViewMembers = (c: RoleContext) => can(c, "members.view");
export const canManageMembers = (c: RoleContext) => can(c, "members.manage");
export const canManageMemberRoles = (c: RoleContext) => can(c, "members.roles.manage");
export const canManageTeams = (c: RoleContext) => can(c, "teams.manage");

/**
 * Which roles the actor may assign to a given target membership.
 * Mirrors `public.change_organization_member_role`; the database is authoritative.
 */
export function assignableRoles(args: {
  actorRole: OrganizationRole | null;
  targetRole: OrganizationRole;
  isSelf: boolean;
}): OrganizationRole[] {
  const { actorRole, targetRole, isSelf } = args;
  if (isSelf) return [];
  if (targetRole === "owner") return [];
  // "admin" is never assignable — Admin means Timeflow platform staff now.
  if (actorRole === "owner" || actorRole === "admin") {
    if (targetRole === "admin") return [];
    return ["manager", "member", "guest"];
  }
  return [];
}

export function canChangeMemberRole(args: {
  actorRole: OrganizationRole | null;
  targetRole: OrganizationRole;
  isSelf: boolean;
}): boolean {
  return assignableRoles(args).length > 0;
}

/* ---------------- projects ---------------- */
export function canCreateProject(c: RoleContext): boolean {
  if (c.role === "member") return settingsOf(c).allowMemberProjectCreation;
  if (c.role === "guest") return false;
  return can(c, "projects.create");
}

export function canViewProject(ctx: ProjectAccessContext): boolean {
  const { role, visibility, isProjectMember } = ctx;
  if (role === "guest") return Boolean(isProjectMember);
  if (visibility === "private") {
    return hasCapability(role, "projects.view_private") || Boolean(isProjectMember);
  }
  return true;
}

export function canManageProject(ctx: ProjectAccessContext): boolean {
  if (!canViewProject(ctx)) return false;
  if (hasCapability(ctx.role, "projects.manage")) return true;
  return ctx.projectRole === "owner" || ctx.projectRole === "manager";
}

/** Owner-level project control: org owner/admin/manager, or the project owner. */
export function canAdministerProject(ctx: ProjectAccessContext): boolean {
  if (hasCapability(ctx.role, "projects.manage")) return true;
  return ctx.projectRole === "owner";
}

export const canManageProjectMembers = (ctx: ProjectAccessContext) => canManageProject(ctx);
export const canManageProjectSections = (ctx: ProjectAccessContext) => canManageProject(ctx);
export const canArchiveProject = (ctx: ProjectAccessContext) => canAdministerProject(ctx);
export const canChangeProjectOwner = (ctx: ProjectAccessContext) => canAdministerProject(ctx);
export const canChangeProjectVisibility = (ctx: ProjectAccessContext) => canAdministerProject(ctx);
export const canViewProjectActivity = (ctx: ProjectAccessContext) => canManageProject(ctx);


export function canCollaborateOnProject(ctx: ProjectAccessContext): boolean {
  if (!canViewProject(ctx)) return false;
  if (canManageProject(ctx)) return true;
  if (ctx.role === "guest") return Boolean(ctx.isProjectMember);
  return true;
}

/* ---------------- tasks ---------------- */
export const canCreateTask = (ctx: ProjectAccessContext) => canCollaborateOnProject(ctx);
export const canEditTask = (ctx: ProjectAccessContext) => canCollaborateOnProject(ctx);
export const canDeleteTask = (ctx: ProjectAccessContext) => canManageProject(ctx);

/* ---------------- time ---------------- */
export const canViewOwnTime = (c: RoleContext) => can(c, "time.view_own");
export const canViewTeamTime = (c: RoleContext) => can(c, "time.view_team");
export const canViewAllTime = (c: RoleContext) => c.role === "owner" || c.role === "admin";
export function canEditOwnTime(c: RoleContext): boolean {
  if (!can(c, "time.edit_own")) return false;
  if (c.role === "member" || c.role === "guest") return settingsOf(c).allowMemberTimeEditing;
  return true;
}
export function canAddManualTime(c: RoleContext): boolean {
  if (!can(c, "time.edit_own")) return false;
  return settingsOf(c).allowManualTime;
}
/** Stage 4: nobody edits another person's time from the UI. */
export const canEditOtherUsersTime = (_c: RoleContext) => false;
export const canApproveTimesheets = (c: RoleContext) => can(c, "timesheets.approve");

/* ---------------- money & modules ---------------- */
export const canViewFinancialData = (c: RoleContext) => can(c, "financials.view");
export const canManageFinancialSettings = (c: RoleContext) => can(c, "financials.manage");
export const canManageClients = (c: RoleContext) => can(c, "clients.manage");
export const canViewPlanner = (c: RoleContext) => can(c, "planner.view");
export const canManagePlanner = (c: RoleContext) => can(c, "planner.manage");
export const canViewReports = (c: RoleContext) => can(c, "reports.view");
export const canViewExpenses = (c: RoleContext) => can(c, "expenses.view");
export const canViewInvoices = (c: RoleContext) => can(c, "invoices.view");

export type { OrganizationRole, ProjectRole, TeamRole, Capability };

/* ---------------- teams (Stage 6) ----------------
 * Team role is operational only. Being a team lead never grants organization
 * administration, financial access, or visibility of other people's time.
 */
export const canViewTeams = (c: RoleContext) => can(c, "teams.view");
export const canCreateTeam = (c: RoleContext) => can(c, "teams.create");

export function canManageTeam(ctx: TeamAccessContext): boolean {
  if (hasCapability(ctx.role, "teams.manage")) return true;
  return ctx.teamRole === "lead";
}

/** Only owner/admin/manager may archive or restore a team. */
export const canArchiveTeam = (ctx: TeamAccessContext) => hasCapability(ctx.role, "teams.archive");

/** Leads may add/remove ordinary members of their own team. */
export const canManageTeamMembers = (ctx: TeamAccessContext) => canManageTeam(ctx);

/** Promoting or demoting leads stays with owner/admin/manager. */
export const canAssignTeamLead = (ctx: TeamAccessContext) =>
  hasCapability(ctx.role, "teams.assign_leads");

export const canViewTeamActivity = (ctx: TeamAccessContext) =>
  hasCapability(ctx.role, "teams.view_activity") || ctx.teamRole === "lead";
