import { useEffect, useMemo, useState } from "react";
import { Play, Square, StickyNote } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Textarea } from "@/components/ui/textarea";
import { TaskPicker, type TaskSelection } from "./task-picker";
import { useWorkspace } from "./workspace";
import { startTimer, stopTimer, updateTimer } from "@/lib/data/actions";
import { formatStopwatch } from "@/lib/format";
import { runningSeconds } from "@/lib/calc";
import { cn } from "@/lib/utils";

/**
 * Global timer control. Elapsed time is always derived from the stored start
 * timestamp so it survives navigation and page reloads.
 */
export function GlobalTimer({ className }: { className?: string }) {
  const { db, me } = useWorkspace();
  const timer = db.activeTimers.find((t) => t.memberId === me.id);
  const [description, setDescription] = useState("");
  const [selection, setSelection] = useState<TaskSelection | null>(null);
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!timer) {
      setElapsed(0);
      return;
    }
    const update = () => setElapsed(runningSeconds(timer.startedAt));
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [timer]);

  const runningLabel = useMemo(() => {
    if (!timer) return "";
    const task = db.tasks.find((t) => t.id === timer.taskId);
    const project = db.projects.find((p) => p.id === timer.projectId);
    return task?.title ?? timer.note ?? project?.name ?? "Untitled time";
  }, [timer, db]);

  const runningProject = db.projects.find((p) => p.id === timer?.projectId);

  function handleStart() {
    if (!selection && !description.trim() && !db.settings.tracking.allowWithoutTask) {
      toast.error("Select a task", { description: "This workspace requires a task to track time." });
      return;
    }
    if (!selection && !description.trim()) {
      toast.error("Add a description or pick a task first.");
      return;
    }
    const result = startTimer({
      memberId: me.id,
      projectId: selection?.projectId ?? null,
      taskId: selection?.taskId ?? null,
      note: description.trim() || (selection?.label ?? ""),
    });
    if (!result.ok) {
      toast.error("Cannot start timer", { description: result.error });
      return;
    }
    toast.success("Timer started", { description: selection?.label ?? description });
    setDescription("");
    setSelection(null);
  }

  function handleStop() {
    stopTimer(me.id);
    toast.success("Timer stopped", { description: "Time entry saved." });
  }

  if (timer) {
    return (
      <div className={cn("flex min-w-0 items-center gap-2", className)}>
        <div className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border border-primary/30 bg-primary-soft px-2.5">
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-primary" />
          </span>
          <span className="truncate text-[13px] font-medium">{runningLabel}</span>
          {runningProject ? (
            <span className="hidden truncate text-[11px] text-muted-foreground sm:inline">
              {runningProject.name}
            </span>
          ) : null}
          <TaskPicker
            value={{ projectId: timer.projectId, taskId: timer.taskId, label: runningLabel }}
            onSelect={(s) => {
              updateTimer(me.id, { projectId: s.projectId, taskId: s.taskId, note: s.label });
              toast.success("Timer task updated");
            }}
          >
            <button className="ml-auto text-[11px] font-medium text-primary hover:underline">
              Change
            </button>
          </TaskPicker>
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="h-8 w-8 p-0" title="Timer note">
              <StickyNote className="h-3.5 w-3.5" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-72 space-y-2">
            <p className="text-xs font-medium">Note</p>
            <Textarea
              defaultValue={timer.note}
              rows={3}
              onBlur={(e) => updateTimer(me.id, { note: e.target.value })}
              placeholder="What are you working on?"
            />
          </PopoverContent>
        </Popover>
        <span className="num w-[74px] text-right text-[15px] font-semibold">
          {formatStopwatch(elapsed)}
        </span>
        <Button size="sm" variant="destructive" className="h-8 gap-1.5" onClick={handleStop}>
          <Square className="h-3 w-3 fill-current" /> Stop
        </Button>
      </div>
    );
  }

  return (
    <div className={cn("flex min-w-0 items-center gap-2", className)}>
      <div className="flex h-8 min-w-0 flex-1 items-center gap-1 rounded-md border border-input bg-surface pr-1 pl-2.5">
        <Input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleStart()}
          placeholder={selection ? selection.label : "Search task or enter description…"}
          className="h-7 border-0 px-0 text-[13px] shadow-none focus-visible:ring-0"
        />
        <TaskPicker value={selection} onSelect={setSelection}>
          <button className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary-soft">
            {selection ? "Change task" : "Pick task"}
          </button>
        </TaskPicker>
      </div>
      <span className="num w-[74px] text-right text-[15px] font-semibold text-muted-foreground">
        00:00:00
      </span>
      <Button size="sm" className="h-8 gap-1.5" onClick={handleStart}>
        <Play className="h-3 w-3 fill-current" /> Start
      </Button>
    </div>
  );
}
