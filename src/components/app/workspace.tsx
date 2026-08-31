import { useEffect, useState } from "react";
import { hydrate, useDb } from "@/lib/data/store";
import { permissionsFor } from "@/lib/permissions";

/** Reads the workspace database plus the currently acting member. */
export function useWorkspace() {
  const db = useDb();
  const me = db.members.find((m) => m.id === db.settings.demo.activeMemberId) ?? db.members[0]!;
  return {
    db,
    me,
    perms: permissionsFor(me),
    settings: db.settings,
    workspace: db.workspace,
    currency: db.workspace.currency,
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
