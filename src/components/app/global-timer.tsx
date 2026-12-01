import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, Square, StickyNote } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TimeTargetPicker, type TimeTarget } from "./time-target-picker";
import { useIdentity } from "./workspace";
import { MAX_TIMER_SECONDS, TIMER_QUERY_KEYS, fetchActiveTimer, switchTimer, stopTimer } from "@/lib/time/api";
import { formatStopwatch } from "@/lib/format";
import { cn } from "@/lib/utils";

const elapsedSeconds = (startedAt: string) =>
  Math.min(
    MAX_TIMER_SECONDS,
    Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000)),
  );

/**
 * Global timer control. The running timer lives in the database, so it survives
 * reloads and follows the person across devices. Elapsed time is always derived
 * from the stored start timestamp.
 */
export function GlobalTimer({ className }: { className?: string }) {
  const { membershipId, workspaceId } = useIdentity();
  const qc = useQueryClient();
  const [description, setDescription] = useState("");
  const [target, setTarget] = useState<TimeTarget | null>(null);
  const [elapsed, setElapsed] = useState(0);

  const { data: timer } = useQuery({
    queryKey: ["active-timer", membershipId],
    queryFn: () => membershipId ? fetchActiveTimer(membershipId) : Promise.resolve(null),
    enabled: Boolean(membershipId),
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (!timer) {
      setElapsed(0);
      return;
    }
    const update = () => setElapsed(elapsedSeconds(timer.startedAt));
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [timer]);

  const refresh = () => {
    for (const queryKey of TIMER_QUERY_KEYS) void qc.invalidateQueries({ queryKey });
  };

  const start = useMutation({
    mutationFn: () => {
      if (!workspaceId) throw new Error("No active workspace");
      return switchTimer({
        workspaceId,
        projectId: target?.projectId ?? null,
        taskId: target?.taskId ?? null,
        description: description.trim() || target?.label || null,
      });
    },
    onSuccess: () => {
      setDescription("");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const stop = useMutation({
    mutationFn: () => {
      if (!timer) throw new Error("No running timer");
      return stopTimer(timer.id);
    },
    onSuccess: () => {
      toast.success("Time saved");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const autoStoppedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!timer || elapsed < MAX_TIMER_SECONDS || autoStoppedRef.current === timer.id) return;
    autoStoppedRef.current = timer.id;
    stopTimer(timer.id)
      .catch(() => undefined)
      .finally(() => {
        toast.info("Timer stopped automatically after 6 hours");
        refresh();
        void qc.invalidateQueries({ queryKey: ["task-time-totals"] });
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timer, elapsed]);

  if (!membershipId || !workspaceId) return null;

  const runningLabel = timer
    ? (timer.taskTitle ?? timer.description ?? timer.projectName ?? "Untitled time")
    : "";

  if (timer) {
    return (
      <div className={cn("flex items-center justify-end gap-2", className)}>
        <div className="hidden min-w-0 flex-col leading-tight sm:flex">
          <span className="truncate text-sm font-medium">{runningLabel}</span>
          <span className="truncate text-xs text-muted-foreground">
            {timer.projectName ?? "No project"}
          </span>
        </div>
        <span className="font-mono text-sm tabular-nums text-primary">
          {formatStopwatch(elapsed)}
        </span>
        <Button
          size="sm"
          variant="destructive"
          className="h-7 gap-1 text-xs"
          disabled={stop.isPending}
          onClick={() => stop.mutate()}
        >
          <Square className="h-3.5 w-3.5" /> Stop
        </Button>
      </div>
    );
  }

  return (
    <div className={cn("flex items-center justify-end gap-2", className)}>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="outline" size="sm" className="h-7 gap-1 text-xs">
            <StickyNote className="h-3.5 w-3.5" />
            <span className="hidden max-w-[160px] truncate sm:inline">
              {target?.label || "What are you working on?"}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[360px] space-y-2 p-3">
          <TimeTargetPicker workspaceId={workspaceId} value={target} onSelect={setTarget} />
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description (optional)"
            className="h-8 text-[13px]"
          />
        </PopoverContent>
      </Popover>
      <Button
        size="sm"
        className="h-7 gap-1 text-xs"
        disabled={start.isPending}
        onClick={() => start.mutate()}
      >
        <Play className="h-3.5 w-3.5" /> Start
      </Button>
    </div>
  );
}
