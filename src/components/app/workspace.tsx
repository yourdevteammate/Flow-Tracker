import { personName } from "@/lib/people/display-name";
import { useEffect, useState } from "react";
import { usePermissions } from "@/lib/permissions";
import { useAuth } from "@/lib/auth/auth-context";
import { useOrganization, type OrgRole } from "@/lib/auth/organization-context";
import { useWorkspaceSettings } from "@/lib/settings/use-workspace-settings";

export interface Identity {
  userId: string | null;
  /** organization_memberships.id — the production actor for timers and time entries. */
  membershipId: string | null;
  organizationId: string | null;
  workspaceId: string | null;
  role: OrgRole | null;
  name: string;
  email: string;
}

/** The authenticated identity, resolved from the session + active membership. */
export function useIdentity(): Identity {
  const { user, profile } = useAuth();
  const { activeOrganizationMembership, activeOrganization, activeWorkspace, activeRole } =
    useOrganization();
  return {
    userId: user?.id ?? null,
    membershipId: activeOrganizationMembership?.id ?? null,
    organizationId: activeOrganization?.id ?? null,
    workspaceId: activeWorkspace?.id ?? null,
    role: activeRole,
    name: personName({ full_name: profile?.full_name, email: user?.email }, "You"),
    email: user?.email ?? "",
  };
}

/** Identity, roles, and preferences come only from the signed-in organization's data. */
export function useWorkspace() {
  const identity = useIdentity();
  const perms = usePermissions();
  const { settings, isLoading: settingsLoading, error: settingsError } = useWorkspaceSettings();
  const { activeOrganization, activeOrganizationMembership, activeWorkspace, isLoading, error } = useOrganization();
  const workspace = {
    id: activeWorkspace?.id ?? null,
    name: activeWorkspace?.name ?? "",
    currency: activeWorkspace?.currency ?? activeOrganization?.default_currency ?? "USD",
  };
  return {
    me: activeOrganizationMembership ? { ...activeOrganizationMembership, name: identity.name, email: identity.email } : null,
    identity,
    perms,
    settings,
    workspace,
    currency: workspace.currency,
    isLoading: isLoading || settingsLoading,
    error: error ?? settingsError?.message ?? null,
  };
}

/** True after client hydration; no mock data is restored. */
export function useHydrated() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
  }, []);
  return ready;
}

/** Ticks every second — used by running timers. */
export function useTick(active = true) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [active]);
}
