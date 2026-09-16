import { createContext, useContext } from "react";
import type { Tables } from "@/integrations/supabase/types";

export type Organization = Tables<"organizations">;
export type OrganizationMembership = Tables<"organization_memberships">;
export type Workspace = Tables<"workspaces">;
export type OrganizationSettings = Tables<"organization_settings">;
export type OrgRole = OrganizationMembership["role"];

export interface MembershipWithOrg extends OrganizationMembership {
  organization: Organization;
}

export interface OrganizationContextValue {
  memberships: MembershipWithOrg[];
  organizations: Organization[];
  activeOrganization: Organization | null;
  activeOrganizationMembership: OrganizationMembership | null;
  activeRole: OrgRole | null;
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  organizationSettings: OrganizationSettings | null;
  hasOrganization: boolean;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  createWorkspace: (input: {
    name: string;
    description?: string;
    timezone?: string;
    currency?: string;
    weekStart?: number;
  }) => Promise<Workspace>;
  switchOrganization: (organizationId: string) => void;
  switchWorkspace: (workspaceId: string) => void;
}

export const OrganizationContext = createContext<OrganizationContextValue | null>(null);

export function useOrganization(): OrganizationContextValue {
  const context = useContext(OrganizationContext);
  if (!context) throw new Error("useOrganization must be used inside <OrganizationProvider>");
  return context;
}