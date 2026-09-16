import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { useAuth } from "./auth-context";

export type Organization = Tables<"organizations">;
export type OrganizationMembership = Tables<"organization_memberships">;
export type Workspace = Tables<"workspaces">;
export type OrganizationSettings = Tables<"organization_settings">;
export type OrgRole = OrganizationMembership["role"];

export interface MembershipWithOrg extends OrganizationMembership {
  organization: Organization;
}

const ORG_KEY = "timeflow.active_organization_id";
const WS_KEY = "timeflow.active_workspace_id";

function readPref(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writePref(key: string, value: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (value) window.localStorage.setItem(key, value);
    else window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function clearOrganizationPreferences() {
  writePref(ORG_KEY, null);
  writePref(WS_KEY, null);
}

/**
 * The membership that represents the signed-in person.
 *
 * Organization members can read each other's membership rows, so matching on
 * organization alone would pick whichever row came back first (usually the
 * owner) and every personal page would show that person's data instead.
 */
export function selectActiveMembership<
  T extends { organization_id: string; user_id: string | null },
>(memberships: T[], activeOrganizationId: string | null, userId: string | null): T | null {
  if (!activeOrganizationId || !userId) return null;
  return (
    memberships.find(
      (m) => m.organization_id === activeOrganizationId && m.user_id === userId,
    ) ?? null
  );
}

interface OrganizationContextValue {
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

const OrganizationContext = createContext<OrganizationContextValue | null>(null);

export function OrganizationProvider({ children }: { children: ReactNode }) {
  const { isAuthenticated, isLoading: authLoading, user } = useAuth();
  const [memberships, setMemberships] = useState<MembershipWithOrg[]>([]);
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [organizationSettings, setOrganizationSettings] = useState<OrganizationSettings | null>(
    null,
  );
  const [activeOrgId, setActiveOrgId] = useState<string | null>(null);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMemberships = useCallback(async (userId: string) => {
    setError(null);
    // The SELECT policy exposes every member of the organizations the signed-in
    // user belongs to, so the user_id filter below is what makes these rows
    // "mine". Without it the first row (usually the owner) would be mistaken
    // for the signed-in person on every personal page.
    const { data, error: err } = await supabase
      .from("organization_memberships")
      .select("*, organization:organizations(*)")
      .eq("user_id", userId)
      .eq("status", "active")
      .order("created_at", { ascending: true });

    if (err) {
      setError("We couldn't load your organizations.");
      setMemberships([]);
      return [] as MembershipWithOrg[];
    }
    const rows = (data ?? []).filter(
      (r) => r.organization && r.user_id === userId,
    ) as unknown as MembershipWithOrg[];
    setMemberships(rows);
    return rows;
  }, []);

  const loadWorkspaces = useCallback(async (organizationId: string) => {
    const { data, error: err } = await supabase
      .from("workspaces")
      .select("*")
      .eq("organization_id", organizationId)
      .eq("status", "active")
      .is("deleted_at", null)
      .order("created_at", { ascending: true });
    if (err) {
      setError("We couldn't load your workspaces.");
      setWorkspaces([]);
      return [] as Workspace[];
    }
    const rows = data ?? [];
    setWorkspaces(rows);
    return rows;
  }, []);

  /** Organization settings drive member-level capabilities (RLS-scoped read). */
  const loadSettings = useCallback(async (organizationId: string) => {
    const { data } = await supabase
      .from("organization_settings")
      .select("*")
      .eq("organization_id", organizationId)
      .maybeSingle();
    setOrganizationSettings(data ?? null);
  }, []);

  const resolve = useCallback(async () => {
    const userId = user?.id ?? null;
    if (!userId) {
      setMemberships([]);
      setActiveOrgId(null);
      setActiveWorkspaceId(null);
      setWorkspaces([]);
      setOrganizationSettings(null);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    const rows = await loadMemberships(userId);

    if (!rows.length) {
      setActiveOrgId(null);
      setActiveWorkspaceId(null);
      setWorkspaces([]);
      setOrganizationSettings(null);
      setIsLoading(false);
      return;
    }

    // Stored preference is only trusted after it is found in server-returned rows.
    const storedOrg = readPref(ORG_KEY);
    const orgId =
      (storedOrg && rows.some((r) => r.organization_id === storedOrg) ? storedOrg : null) ??
      rows[0]!.organization_id;

    setActiveOrgId(orgId);
    writePref(ORG_KEY, orgId);

    const [ws] = await Promise.all([loadWorkspaces(orgId), loadSettings(orgId)]);
    const storedWs = readPref(WS_KEY);
    const wsId =
      (storedWs && ws.some((w) => w.id === storedWs) ? storedWs : null) ?? ws[0]?.id ?? null;
    setActiveWorkspaceId(wsId);
    writePref(WS_KEY, wsId);
    setIsLoading(false);
  }, [loadMemberships, loadWorkspaces, loadSettings, user?.id]);

  useEffect(() => {
    if (authLoading) return;
    if (!isAuthenticated) {
      setMemberships([]);
      setWorkspaces([]);
      setOrganizationSettings(null);
      setActiveOrgId(null);
      setActiveWorkspaceId(null);
      setError(null);
      setIsLoading(false);
      return;
    }
    void resolve();
  }, [authLoading, isAuthenticated, user?.id, resolve]);

  const switchOrganization = useCallback(
    (organizationId: string) => {
      if (!memberships.some((m) => m.organization_id === organizationId)) return;
      setActiveOrgId(organizationId);
      writePref(ORG_KEY, organizationId);
      setActiveWorkspaceId(null);
      writePref(WS_KEY, null);
      // Tenant-specific state must never survive an organization switch.
      setOrganizationSettings(null);
      setWorkspaces([]);
      setIsLoading(true);
      void Promise.all([loadWorkspaces(organizationId), loadSettings(organizationId)]).then(
        ([ws]) => {
          const first = ws[0]?.id ?? null;
          setActiveWorkspaceId(first);
          writePref(WS_KEY, first);
          setIsLoading(false);
        },
      );
    },
    [memberships, loadWorkspaces, loadSettings],
  );

  const switchWorkspace = useCallback(
    (workspaceId: string) => {
      if (!workspaces.some((w) => w.id === workspaceId)) return;
      setActiveWorkspaceId(workspaceId);
      writePref(WS_KEY, workspaceId);
    },
    [workspaces],
  );

  const createWorkspace = useCallback(
    async (input: {
      name: string;
      description?: string;
      timezone?: string;
      currency?: string;
      weekStart?: number;
    }) => {
      if (!activeOrgId) throw new Error("Select an organization first.");

      const { data, error: rpcError } = await supabase.rpc("create_workspace", {
        p_organization_id: activeOrgId,
        p_name: input.name.trim(),
        ...(input.description?.trim() ? { p_description: input.description.trim() } : {}),
        ...(input.timezone ? { p_timezone: input.timezone } : {}),
        ...(input.currency ? { p_currency: input.currency } : {}),
        ...(input.weekStart !== undefined ? { p_week_start: input.weekStart } : {}),
      });
      if (rpcError) throw new Error(rpcError.message);

      const workspaceId =
        data && typeof data === "object" && !Array.isArray(data) && "workspace_id" in data
          ? String(data["workspace_id"])
          : null;
      if (!workspaceId) throw new Error("The workspace was created, but could not be selected.");

      const rows = await loadWorkspaces(activeOrgId);
      const created = rows.find((workspace) => workspace.id === workspaceId);
      if (!created) throw new Error("The workspace was created, but could not be loaded.");

      setActiveWorkspaceId(workspaceId);
      writePref(WS_KEY, workspaceId);
      return created;
    },
    [activeOrgId, loadWorkspaces],
  );

  const activeMembership = selectActiveMembership(memberships, activeOrgId, user?.id ?? null);

  const value = useMemo<OrganizationContextValue>(() => {
    const { organization: _org, ...membershipRow } = (activeMembership ?? {}) as MembershipWithOrg;
    return {
      memberships,
      organizations: memberships.map((m) => m.organization),
      activeOrganization: activeMembership?.organization ?? null,
      activeOrganizationMembership: activeMembership
        ? (membershipRow as OrganizationMembership)
        : null,
      activeRole: activeMembership?.role ?? null,
      workspaces,
      activeWorkspace: workspaces.find((w) => w.id === activeWorkspaceId) ?? null,
      organizationSettings,
      hasOrganization: memberships.length > 0,
      isLoading,
      error,
      refresh: resolve,
      createWorkspace,
      switchOrganization,
      switchWorkspace,
    };
  }, [
    memberships,
    activeMembership,
    workspaces,
    organizationSettings,
    activeWorkspaceId,
    isLoading,
    error,
    resolve,
    createWorkspace,
    switchOrganization,
    switchWorkspace,
  ]);

  return <OrganizationContext.Provider value={value}>{children}</OrganizationContext.Provider>;
}

export function useOrganization(): OrganizationContextValue {
  const ctx = useContext(OrganizationContext);
  if (!ctx) throw new Error("useOrganization must be used inside <OrganizationProvider>");
  return ctx;
}
