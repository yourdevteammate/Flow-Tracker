import { useMemo } from "react";
import { useOrganization } from "@/lib/auth/organization-context";
import * as checks from "./checks";
import { hasCapability } from "./matrix";
import type { Capability, OrganizationRole, ProjectAccessContext } from "./types";
import type { PermissionSettings } from "./checks";

export interface PermissionsValue {
  role: OrganizationRole | null;
  settings: PermissionSettings;
  isLoading: boolean;
  has: (capability: Capability) => boolean;

  /* organization */
  canManageOrganization: boolean;
  canManageOrganizationSettings: boolean;
  canViewOrganizationSettings: boolean;
  canManageWorkspace: boolean;
  canManageSubscription: boolean;
  canViewAuditLogs: boolean;
  canManageIntegrations: boolean;
  canManageApps: boolean;

  /* people */
  canViewMembers: boolean;
  canManageMembers: boolean;
  canManageMemberRoles: boolean;
  canManageTeams: boolean;

  /* work */
  canCreateProject: boolean;
  canManageClients: boolean;
  canViewPlanner: boolean;
  canManagePlanner: boolean;
  canViewReports: boolean;
  canViewExpenses: boolean;
  canViewInvoices: boolean;

  /* time */
  canViewOwnTime: boolean;
  canViewTeamTime: boolean;
  canViewAllTime: boolean;
  canEditOwnTime: boolean;
  canAddManualTime: boolean;
  canEditOtherUsersTime: boolean;
  canApproveTimesheets: boolean;

  /* money */
  canViewFinancialData: boolean;
  canManageFinancialSettings: boolean;

  /* contextual */
  canViewProject: (ctx: Omit<ProjectAccessContext, "role">) => boolean;
  canManageProject: (ctx: Omit<ProjectAccessContext, "role">) => boolean;
  canCollaborateOnProject: (ctx: Omit<ProjectAccessContext, "role">) => boolean;
  canManageProjectMembers: (ctx: Omit<ProjectAccessContext, "role">) => boolean;
  assignableRoles: (target: {
    targetRole: OrganizationRole;
    isSelf: boolean;
  }) => OrganizationRole[];

  /* legacy aliases used by prototype screens */
  isAdmin: boolean;
  canSeeFinancials: boolean;
  canManageProjects: boolean;
  canApprove: boolean;
  canSeeTeam: boolean;
  canSeeInvoices: boolean;
  canOverrideLocks: boolean;
  canSeeOthersTime: boolean;
}

/**
 * The one hook every component uses to ask what the signed-in person may do.
 * The role always comes from the ACTIVE organization membership, so switching
 * organizations recalculates every capability.
 */
export function usePermissions(): PermissionsValue {
  const { activeRole, organizationSettings, isLoading } = useOrganization();

  return useMemo(() => {
    const role = (activeRole ?? null) as OrganizationRole | null;
    const settings: PermissionSettings = {
      allowMemberProjectCreation: organizationSettings?.allow_member_project_creation ?? true,
      allowManualTime: organizationSettings?.allow_manual_time ?? true,
      allowMemberTimeEditing: organizationSettings?.allow_member_time_editing ?? true,
    };
    const ctx = { role, settings };
    const withRole = (c: Omit<ProjectAccessContext, "role">): ProjectAccessContext => ({
      ...c,
      role: role ?? "guest",
    });

    const isAdmin = role === "owner" || role === "admin";

    return {
      role,
      settings,
      isLoading,
      has: (capability: Capability) => hasCapability(role, capability),

      canManageOrganization: checks.canManageOrganization(ctx),
      canManageOrganizationSettings: checks.canManageOrganizationSettings(ctx),
      canViewOrganizationSettings: checks.canViewOrganizationSettings(ctx),
      canManageWorkspace: checks.canManageWorkspace(ctx),
      canManageSubscription: checks.canManageSubscription(ctx),
      canViewAuditLogs: checks.canViewAuditLogs(ctx),
      canManageIntegrations: checks.canManageIntegrations(ctx),
      canManageApps: checks.canManageApps(ctx),

      canViewMembers: checks.canViewMembers(ctx),
      canManageMembers: checks.canManageMembers(ctx),
      canManageMemberRoles: checks.canManageMemberRoles(ctx),
      canManageTeams: checks.canManageTeams(ctx),

      canCreateProject: checks.canCreateProject(ctx),
      canManageClients: checks.canManageClients(ctx),
      canViewPlanner: checks.canViewPlanner(ctx),
      canManagePlanner: checks.canManagePlanner(ctx),
      canViewReports: checks.canViewReports(ctx),
      canViewExpenses: checks.canViewExpenses(ctx),
      canViewInvoices: checks.canViewInvoices(ctx),

      canViewOwnTime: checks.canViewOwnTime(ctx),
      canViewTeamTime: checks.canViewTeamTime(ctx),
      canViewAllTime: checks.canViewAllTime(ctx),
      canEditOwnTime: checks.canEditOwnTime(ctx),
      canAddManualTime: checks.canAddManualTime(ctx),
      canEditOtherUsersTime: checks.canEditOtherUsersTime(ctx),
      canApproveTimesheets: checks.canApproveTimesheets(ctx),

      canViewFinancialData: checks.canViewFinancialData(ctx),
      canManageFinancialSettings: checks.canManageFinancialSettings(ctx),

      canViewProject: (c) => checks.canViewProject(withRole(c)),
      canManageProject: (c) => checks.canManageProject(withRole(c)),
      canCollaborateOnProject: (c) => checks.canCollaborateOnProject(withRole(c)),
      canManageProjectMembers: (c) => checks.canManageProjectMembers(withRole(c)),
      assignableRoles: (target) => checks.assignableRoles({ actorRole: role, ...target }),

      isAdmin,
      canSeeFinancials: checks.canViewFinancialData(ctx),
      canManageProjects: checks.canManageProject({
        role: role ?? "guest",
        visibility: "workspace",
      }),
      canApprove: checks.canApproveTimesheets(ctx),
      canSeeTeam: checks.canViewTeamTime(ctx),
      canSeeInvoices: checks.canViewInvoices(ctx),
      canOverrideLocks: isAdmin,
      canSeeOthersTime: checks.canViewTeamTime(ctx),
    };
  }, [activeRole, organizationSettings, isLoading]);
}
