import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth/auth-context";
import { fetchMyPlatformAdmin } from "./api";
import { hasPlatformCapability, type PlatformCapability, type PlatformRole } from "./types";

export interface PlatformPermissionsValue {
  isPlatformAdmin: boolean;
  platformRole: PlatformRole | null;
  isLoading: boolean;
  has: (capability: PlatformCapability) => boolean;
}

const PlatformContext = createContext<PlatformPermissionsValue>({
  isPlatformAdmin: false,
  platformRole: null,
  isLoading: true,
  has: () => false,
});

/**
 * Resolves Timeflow staff status once per session. Independent of the active
 * organization: switching or leaving organizations never changes it.
 */
export function PlatformProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  const [role, setRole] = useState<PlatformRole | null>(null);
  const [isLoading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    if (!isAuthenticated || !user) {
      setRole(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    void fetchMyPlatformAdmin().then((row) => {
      if (cancelled) return;
      setRole(row?.role ?? null);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, user?.id]);

  const value = useMemo<PlatformPermissionsValue>(
    () => ({
      isPlatformAdmin: role !== null,
      platformRole: role,
      isLoading,
      has: (capability) => hasPlatformCapability(role, capability),
    }),
    [role, isLoading],
  );

  return <PlatformContext.Provider value={value}>{children}</PlatformContext.Provider>;
}

export function usePlatformPermissions() {
  return useContext(PlatformContext);
}
