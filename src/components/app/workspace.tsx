import { useEffect, useState } from "react";
import { hydrate, useDb } from "@/lib/data/store";
import { usePermissions } from "@/lib/permissions";
import type { Member, Role } from "@/lib/data/types";
import { useAuth } from "@/lib/auth/auth-context";
import { useOrganization, type OrgRole } from "@/lib/auth/organization-context";
import { useWorkspaceSettings } from "@/lib/settings/use-workspace-settings";

/** Maps the production organization role onto the local UI role vocabulary. */
const ROLE_MAP: Record<OrgRole, Role> = {
  owner: "owner",
  admin: "admin",
  manager: "supervisor",
  member: "member",
  guest: "limited",
};

export interface Identity {
  userId: string | null;
  /** organization_memberships.id — the production actor for timers and time entries. */
  membershipId: string | null;
  organizationId: string | null;
  workspaceId: string | null;
  role: Role;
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
    role: activeRole ? ROLE_MAP[activeRole] : "member",
    name: profile?.display_name || profile?.full_name || user?.email?.split("@")[0] || "You",
    email: user?.email ?? "",
  };
}

/**
 * Reads the workspace dataset plus the acting member.
 *
 * Identity (name, email, role, membership id) always comes from the
 * authenticated session and the active organization membership — never from a
 * hardcoded demo user. The local dataset still supplies the records that the
 * product pages render until those queries move to Supabase.
 */
export function useWorkspace() {
  const db = useDb();
  const identity = useIdentity();
  const perms = usePermissions();
  const { settings: sharedSettings } = useWorkspaceSettings();
  const { activeOrganization, activeWorkspace } = useOrganization();
  const base = db.members[0]!;
  const me: Member = {
    ...base,
    name: identity.name,
    email: identity.email || base.email,
    role: identity.role,
  };
  // The workspace identity shown in the product always follows the real
  // organization/workspace the person signed into.
  const workspace = {
    ...db.workspace,
    name: activeWorkspace?.name || activeOrganization?.name || db.workspace.name,
    currency: activeWorkspace?.currency || db.workspace.currency,
  };
  return {
    db,
    me,
    identity,
    perms,
    settings: { ...db.settings, ...sharedSettings },
    workspace,
    currency: workspace.currency,
  };
}

/** True once localStorage-backed state has been restored on the client. */
export function useHydrated() {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    hydrate();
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
