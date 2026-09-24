import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, Square } from "lucide-react";
import { toast } from "sonner";
import { useIdentity } from "./workspace";
import { MAX_TIMER_SECONDS, fetchActiveTimer, startTimer, stopTimer } from "@/lib/time/api";
import { formatDuration, formatStopwatch } from "@/lib/format";
import { cn } from "@/lib/utils";

// Capped so the row counter freezes at 6:00:00; the global timer performs the auto-stop.
const elapsedSeconds = (startedAt: string) =>
  Math.min(
    MAX_TIMER_SECONDS,
    Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000)),
  );

/**
 * Personal quick-track control for a single task row.
 *
 * It only ever reflects and controls the signed-in person's own timer — never
 * another member's, whatever the viewer's role. Start/stop go through the
 * existing timer RPCs, so the server stays the authority on elapsed time and
 * on the one-active-timer-per-person rule.
 */
export function TaskTimerButton({
  taskId,
  projectId,
  title,
  totalSeconds,
  disabled,
}: {
  taskId: string;
  projectId: string;
  title: string;
  totalSeconds: number;
  disabled?: boolean;
}) {
  const { membershipId, workspaceId } = useIdentity();
  const qc = useQueryClient();
  const [elapsed, setElapsed] = useState(0);

  const { data: timer } = useQuery({
    queryKey: ["active-timer", membershipId],
    queryFn: () => fetchActiveTimer(membershipId!),
    enabled: Boolean(membershipId),
    refetchOnWindowFocus: true,
  });

  const running = Boolean(timer && timer.taskId === taskId);

  useEffect(() => {
    if (!running || !timer) {
      setElapsed(0);
      return;
    }
    const update = () => setElapsed(elapsedSeconds(timer.startedAt));
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [running, timer]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["active-timer"] });
    void qc.invalidateQueries({ queryKey: ["task-time-totals"] });
    void qc.invalidateQueries({ queryKey: ["my-time"] });
  };

  const toggle = useMutation({
    mutationFn: async () => {
      // Stop whatever is running first; the workspace allows one active timer
      // per person, so switching tasks is stop-then-start through the RPCs.
      if (timer) await stopTimer(timer.id);
      if (!running) {
        await startTimer({
          workspaceId: workspaceId!,
          projectId,
          taskId,
          description: title,
        });
      }
    },
    onSuccess: refresh,
    onError: (e: Error) => {
      toast.error(e.message);
      refresh();
    },
  });

  const blocked = disabled || !membershipId || !workspaceId;

  return (
    <button
      type="button"
      disabled={blocked || toggle.isPending}
      aria-label={running ? `Stop timer on ${title}` : `Start timer on ${title}`}
      onClick={(event) => {
        event.stopPropagation();
        if (blocked || toggle.isPending) return;
        toggle.mutate();
      }}
      className={cn(
        "flex h-7 w-full items-center gap-1.5 rounded-md px-1.5 text-[12px] transition-colors",
        running
          ? "bg-primary-soft text-primary"
          : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
        blocked && "cursor-not-allowed opacity-40 hover:bg-transparent",
      )}
    >
      {running ? (
        <Square className="h-3.5 w-3.5 shrink-0 fill-current" />
      ) : (
        <Play className="h-3.5 w-3.5 shrink-0" />
      )}
      <span className="truncate font-mono tabular-nums">
        {running ? formatStopwatch(totalSeconds + elapsed) : formatDuration(totalSeconds)}
      </span>
    </button>
  );
}
