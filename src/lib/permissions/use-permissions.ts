import { useEffect, useMemo, useState } from "react";
import { useOrganization } from "@/lib/auth/organization-context";
import { supabase } from "@/integrations/supabase/client";
import * as checks from "./checks";
import { hasCapability } from "./matrix";
import type { Capability, OrganizationRole, ProjectAccessContext, TeamRole } from "./types";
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
  canViewBilling: boolean;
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

  /* teams */
  canViewTeams: boolean;
  canCreateTeam: boolean;
  /** Role the signed-in person holds inside a given team, if any. */
  teamRoleOf: (teamId: string) => TeamRole | null;
  canManageTeam: (teamId: string) => boolean;
  canManageTeamMembers: (teamId: string) => boolean;
  canAssignTeamLead: (teamId: string) => boolean;
  canArchiveTeam: (teamId: string) => boolean;
  canViewTeamActivity: (teamId: string) => boolean;

  /* contextual */
  canViewProject: (ctx: Omit<ProjectAccessContext, "role">) => boolean;
  canManageProject: (ctx: Omit<ProjectAccessContext, "role">) => boolean;
  canCollaborateOnProject: (ctx: Omit<ProjectAccessContext, "role">) => boolean;
  canManageProjectMembers: (ctx: Omit<ProjectAccessContext, "role">) => boolean;
  canAdministerProject: (ctx: Omit<ProjectAccessContext, "role">) => boolean;
  canArchiveProject: (ctx: Omit<ProjectAccessContext, "role">) => boolean;
  canChangeProjectOwner: (ctx: Omit<ProjectAccessContext, "role">) => boolean;
  canChangeProjectVisibility: (ctx: Omit<ProjectAccessContext, "role">) => boolean;
  canManageProjectSections: (ctx: Omit<ProjectAccessContext, "role">) => boolean;
  canViewProjectActivity: (ctx: Omit<ProjectAccessContext, "role">) => boolean;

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
  const { activeRole, organizationSettings, isLoading, activeOrganizationMembership } =
    useOrganization();
  const membershipId = activeOrganizationMembership?.id ?? null;
  const [teamRoles, setTeamRoles] = useState<Record<string, TeamRole>>({});

  // Team roles are tenant-scoped: they reset the moment the membership changes.
  useEffect(() => {
    let cancelled = false;
    setTeamRoles({});
    if (!membershipId) return;
    void supabase
      .from("team_members")
      .select("team_id, team_role")
      .eq("organization_membership_id", membershipId)
      .then(({ data }) => {
        if (cancelled) return;
        const map: Record<string, TeamRole> = {};
        for (const row of data ?? []) map[row.team_id] = row.team_role as TeamRole;
        setTeamRoles(map);
      });
    return () => {
      cancelled = true;
    };
  }, [membershipId]);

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
      canViewBilling: checks.canViewBilling(ctx),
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

      canViewTeams: checks.canViewTeams(ctx),
      canCreateTeam: checks.canCreateTeam(ctx),
      teamRoleOf: (teamId: string) => teamRoles[teamId] ?? null,
      canManageTeam: (teamId: string) =>
        checks.canManageTeam({ role: role ?? "guest", teamRole: teamRoles[teamId] ?? null }),
      canManageTeamMembers: (teamId: string) =>
        checks.canManageTeamMembers({ role: role ?? "guest", teamRole: teamRoles[teamId] ?? null }),
      canAssignTeamLead: (teamId: string) =>
        checks.canAssignTeamLead({ role: role ?? "guest", teamRole: teamRoles[teamId] ?? null }),
      canArchiveTeam: (teamId: string) =>
        checks.canArchiveTeam({ role: role ?? "guest", teamRole: teamRoles[teamId] ?? null }),
      canViewTeamActivity: (teamId: string) =>
        checks.canViewTeamActivity({ role: role ?? "guest", teamRole: teamRoles[teamId] ?? null }),

      canViewProject: (c) => checks.canViewProject(withRole(c)),
      canManageProject: (c) => checks.canManageProject(withRole(c)),
      canCollaborateOnProject: (c) => checks.canCollaborateOnProject(withRole(c)),
      canManageProjectMembers: (c) => checks.canManageProjectMembers(withRole(c)),
      canAdministerProject: (c) => checks.canAdministerProject(withRole(c)),
      canArchiveProject: (c) => checks.canArchiveProject(withRole(c)),
      canChangeProjectOwner: (c) => checks.canChangeProjectOwner(withRole(c)),
      canChangeProjectVisibility: (c) => checks.canChangeProjectVisibility(withRole(c)),
      canManageProjectSections: (c) => checks.canManageProjectSections(withRole(c)),
      canViewProjectActivity: (c) => checks.canViewProjectActivity(withRole(c)),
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
  }, [activeRole, organizationSettings, isLoading, teamRoles]);
}
