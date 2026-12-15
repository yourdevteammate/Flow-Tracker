import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useIdentity } from "./workspace";
import {
  TIMER_QUERY_KEYS, fetchActiveTimer, startTimer, stopTimer, stopTimerForEntry, updateTimeEntry,
} from "@/lib/time/api";
import { fetchMyNewRequirements } from "@/lib/client-requirements/api";
import { fetchMyStatusDrafts } from "@/lib/status-emails/api";
import { useUiPreference } from "@/lib/preferences/ui-preferences";
import {
  DESKTOP_EVENTS, desktopListen, desktopNotify, getIdleSeconds, isDesktopApp, setGlobalShortcut, setTrayTimer,
} from "@/lib/desktop/bridge";
import {
  DEFAULT_DESKTOP_PREFS, LONG_TIMER_WARN_SECONDS, idleAwayStart, isDesktopPrefs, newItemsSince, trayLabel,
  trimmedDurationSeconds,
} from "@/lib/desktop/logic";
import { formatStopwatch } from "@/lib/format";

export function useIsDesktopApp() {
  const [desktop, setDesktop] = useState(false);
  useEffect(() => setDesktop(isDesktopApp()), []);
  return desktop;
}

export function useDesktopPrefs() {
  const { organizationId, userId } = useIdentity();
  return useUiPreference(organizationId, userId, "desktop", DEFAULT_DESKTOP_PREFS, isDesktopPrefs);
}

/** Mounted in the app frame; renders nothing outside the desktop app. */
export function DesktopShell() {
  const desktop = useIsDesktopApp();
  return desktop ? <DesktopShellInner /> : null;
}

async function lastTarget(membershipId: string) {
  const { data } = await supabase.from("time_entries")
    .select("workspace_id, project_id, task_id, description")
    .eq("organization_membership_id", membershipId)
    .order("started_at", { ascending: false, nullsFirst: false })
    .limit(1);
  return data?.[0] ?? null;
}

function DesktopShellInner() {
  const { membershipId, workspaceId } = useIdentity();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [prefs] = useDesktopPrefs();
  const [away, setAway] = useState<{ leftAt: number; timerId: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const pendingLeftAt = useRef<number | null>(null);
  const warned = useRef<string | null>(null);

  const { data: timer } = useQuery({
    queryKey: ["active-timer", membershipId],
    queryFn: () => membershipId ? fetchActiveTimer(membershipId) : Promise.resolve(null),
    enabled: Boolean(membershipId),
    refetchInterval: 60_000,
  });
  const timerRef = useRef(timer);
  timerRef.current = timer;

  const refresh = () => { for (const queryKey of TIMER_QUERY_KEYS) void qc.invalidateQueries({ queryKey }); };

  // Menu bar / tray clock.
  useEffect(() => {
    const tick = () => {
      if (!timer) { void setTrayTimer("", false, Boolean(membershipId)); return; }
      const secs = (Date.now() - new Date(timer.startedAt).getTime()) / 1000;
      void setTrayTimer(trayLabel(secs, timer.projectName ?? timer.taskTitle), true, true);
      if (prefs.notifyLongTimer && secs >= LONG_TIMER_WARN_SECONDS && warned.current !== timer.id) {
        warned.current = timer.id;
        void desktopNotify("Timer running 5½ hours", "It stops automatically at 6 hours.");
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [timer, membershipId, prefs.notifyLongTimer]);

  // Global shortcut.
  useEffect(() => {
    setGlobalShortcut(prefs.shortcut).catch(() => toast.error(`Couldn't use the shortcut ${prefs.shortcut}`));
  }, [prefs.shortcut]);

  // Tray / shortcut toggle and navigation requests.
  useEffect(() => {
    const offs: Promise<() => void>[] = [];
    offs.push(desktopListen(DESKTOP_EVENTS.toggleTimer, async () => {
      try {
        const t = timerRef.current;
        if (t) {
          await stopTimer(t.id);
          void desktopNotify("Timer stopped", "Your time was saved.");
        } else if (membershipId && workspaceId) {
          const last = await lastTarget(membershipId);
          await startTimer({
            workspaceId: last?.workspace_id ?? workspaceId,
            projectId: last?.project_id ?? null,
            taskId: last?.task_id ?? null,
            description: last?.description ?? null,
          });
          void desktopNotify("Timer started", last?.description ?? "Continuing your last task");
        }
        refresh();
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Timer action failed");
      }
    }));
    offs.push(desktopListen<string>(DESKTOP_EVENTS.navigate, (to) => {
      if (to === "/time") void navigate({ to: "/time" });
    }));
    offs.push(desktopListen<string>(DESKTOP_EVENTS.updateReady, (v) => {
      toast.success(`Flow Tracker ${v} downloaded`, {
        description: "Choose Quit Flow Tracker in the tray, then reopen it to finish updating.",
      });
      void desktopNotify("Flow Tracker update downloaded", "Fully quit and reopen Flow Tracker to finish updating.");
    }));
    return () => { for (const off of offs) void off.then((f) => f()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [membershipId, workspaceId]);

  // Idle detection: remember when the person left, ask when they come back.
  useEffect(() => {
    if (!prefs.idleMinutes) return;
    const id = setInterval(async () => {
      const t = timerRef.current;
      const idle = await getIdleSeconds().catch(() => null);
      if (idle == null || !t) { pendingLeftAt.current = null; return; }
      const leftAt = idleAwayStart({
        nowMs: Date.now(), idleSeconds: idle, idleMinutes: prefs.idleMinutes,
        timerStartedAtMs: new Date(t.startedAt).getTime(),
      });
      if (leftAt != null) { pendingLeftAt.current ??= leftAt; return; }
      if (pendingLeftAt.current != null && idle < 5) {
        setAway({ leftAt: pendingLeftAt.current, timerId: t.id });
        pendingLeftAt.current = null;
      }
    }, 5000);
    return () => clearInterval(id);
  }, [prefs.idleMinutes]);

  // Notifications for new client requirements and status drafts.
  const reqs = useQuery({ queryKey: ["my-new-client-requirements"], queryFn: fetchMyNewRequirements, refetchInterval: 5 * 60 * 1000 });
  const drafts = useQuery({ queryKey: ["my-status-drafts"], queryFn: fetchMyStatusDrafts, refetchInterval: 5 * 60 * 1000 });
  const lastReq = useRef<number | null>(null);
  const lastDraft = useRef<number | null>(null);
  useEffect(() => {
    if (!reqs.data) return;
    const total = reqs.data.reduce((n, i) => n + i.count, 0);
    const added = newItemsSince(lastReq.current, total);
    if (added && prefs.notifyRequirements) void desktopNotify("New client requirements", `${added} new item${added === 1 ? "" : "s"} to review`);
    lastReq.current = total;
  }, [reqs.data, prefs.notifyRequirements]);
  useEffect(() => {
    if (!drafts.data) return;
    const total = drafts.data.reduce((n, i) => n + i.count, 0);
    const added = newItemsSince(lastDraft.current, total);
    if (added && prefs.notifyDrafts) void desktopNotify("Client update drafted", `${added} status email${added === 1 ? "" : "s"} ready for review`);
    lastDraft.current = total;
  }, [drafts.data, prefs.notifyDrafts]);

  const t = timer && away && timer.id === away.timerId ? timer : null;
  const awayMinutes = away ? Math.round((Date.now() - away.leftAt) / 60000) : 0;

  const resolve = async (choice: "keep" | "trim-continue" | "trim-stop") => {
    if (!t || !away) { setAway(null); return; }
    if (choice === "keep") { setAway(null); return; }
    setBusy(true);
    try {
      const startedMs = new Date(t.startedAt).getTime();
      const entryId = await stopTimerForEntry(t.id);
      if (entryId) {
        await updateTimeEntry(entryId, {
          endedAt: new Date(away.leftAt).toISOString(),
          durationSeconds: trimmedDurationSeconds(startedMs, away.leftAt),
        });
      }
      if (choice === "trim-continue") {
        await startTimer({ workspaceId: t.workspaceId, projectId: t.projectId, taskId: t.taskId, description: t.description });
      }
      toast.success(choice === "trim-continue" ? "Idle time removed. Timer restarted." : "Idle time removed. Timer stopped.");
      refresh();
      setAway(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't update the timer");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={Boolean(t)} onOpenChange={(o) => { if (!o) setAway(null); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>You were away for {awayMinutes} minute{awayMinutes === 1 ? "" : "s"}</DialogTitle>
          <DialogDescription>
            Your timer{t?.projectName ? ` on ${t.projectName}` : ""} kept running
            {away && t ? ` (${formatStopwatch(Math.floor((away.leftAt - new Date(t.startedAt).getTime()) / 1000))} before you left)` : ""}.
            What should happen to the time you were away?
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" disabled={busy} onClick={() => void resolve("trim-stop")}>Remove it and stop</Button>
          <Button variant="outline" disabled={busy} onClick={() => void resolve("trim-continue")}>Remove it and keep tracking</Button>
          <Button disabled={busy} onClick={() => void resolve("keep")}>Keep it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
