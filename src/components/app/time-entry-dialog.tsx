import { useEffect, useState } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { TaskPicker, type TaskSelection } from "./task-picker";
import { useWorkspace } from "./workspace";
import { addTimeEntry, updateTimeEntry } from "@/lib/data/actions";
import { isoDate, parseClockInput, parseDurationInput } from "@/lib/format";
import type { ID, TimeEntry } from "@/lib/data/types";

export function TimeEntryDialog({
  open,
  onOpenChange,
  entry,
  defaults,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  entry?: TimeEntry | null | undefined;
  defaults?: { date?: string; memberId?: ID; projectId?: ID | null; taskId?: ID | null } | undefined;
}) {
  const { db, me, perms } = useWorkspace();
  const [mode, setMode] = useState<"duration" | "interval">("duration");
  const [date, setDate] = useState(defaults?.date ?? isoDate(new Date()));
  const [duration, setDuration] = useState("1h");
  const [from, setFrom] = useState("9:00 AM");
  const [to, setTo] = useState("10:00 AM");
  const [note, setNote] = useState("");
  const [billable, setBillable] = useState(true);
  const [selection, setSelection] = useState<TaskSelection | null>(null);

  useEffect(() => {
    if (!open) return;
    if (entry) {
      const task = db.tasks.find((t) => t.id === entry.taskId);
      const project = db.projects.find((p) => p.id === entry.projectId);
      setDate(entry.date);
      setDuration(`${Math.floor(entry.seconds / 3600)}h ${Math.round((entry.seconds % 3600) / 60)}m`);
      setNote(entry.note);
      setBillable(entry.billable);
      setSelection({
        projectId: entry.projectId,
        taskId: entry.taskId,
        label: task?.title ?? project?.name ?? "",
      });
      if (entry.startAt && entry.endAt) {
        setFrom(format(new Date(entry.startAt), "h:mm a"));
        setTo(format(new Date(entry.endAt), "h:mm a"));
      }
    } else {
      const project = db.projects.find((p) => p.id === defaults?.projectId);
      const task = db.tasks.find((t) => t.id === defaults?.taskId);
      setDate(defaults?.date ?? isoDate(new Date()));
      setDuration("1h");
      setNote("");
      setBillable(true);
      setSelection(
        defaults?.projectId
          ? {
              projectId: defaults.projectId,
              taskId: defaults.taskId ?? null,
              label: task?.title ?? project?.name ?? "",
            }
          : null,
      );
    }
  }, [open, entry, defaults, db]);

  function save() {
    let seconds = 0;
    let startAt: string | null = null;
    let endAt: string | null = null;
    if (mode === "duration") {
      const parsed = parseDurationInput(duration);
      if (!parsed) {
        toast.error("Enter a duration like 2h 30m or 2.5");
        return;
      }
      seconds = parsed;
    } else {
      const s = parseClockInput(from);
      const e = parseClockInput(to);
      if (s == null || e == null || e <= s) {
        toast.error("Enter a valid start and end time");
        return;
      }
      seconds = e - s;
      const base = new Date(`${date}T00:00:00`);
      startAt = new Date(base.getTime() + s * 1000).toISOString();
      endAt = new Date(base.getTime() + e * 1000).toISOString();
    }

    if (!selection && !db.settings.tracking.allowWithoutTask) {
      toast.error("This workspace requires time to be linked to a task.");
      return;
    }

    if (entry) {
      updateTimeEntry(
        entry.id,
        {
          date,
          seconds,
          note,
          billable,
          projectId: selection?.projectId ?? null,
          taskId: selection?.taskId ?? null,
          startAt,
          endAt,
        },
        me.id,
      );
      toast.success("Time updated");
    } else {
      const result = addTimeEntry(
        {
          memberId: defaults?.memberId ?? me.id,
          projectId: selection?.projectId ?? null,
          taskId: selection?.taskId ?? null,
          date,
          startAt,
          endAt,
          seconds,
          note,
          source: "manual",
          billable,
        },
        me.id,
      );
      if (!result.ok) {
        toast.error("Cannot add time", { description: result.error });
        return;
      }
      toast.success("Time saved");
    }
    onOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>{entry ? "Edit time" : "Add time"}</DialogTitle>
          <DialogDescription className="text-xs">
            Log time by duration or by start and end time.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs">Task or project</Label>
            <TaskPicker value={selection} onSelect={setSelection} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Date</Label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-8" />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Entry mode</Label>
              <Tabs value={mode} onValueChange={(v) => setMode(v as typeof mode)}>
                <TabsList className="h-8 w-full">
                  <TabsTrigger value="duration" className="flex-1 text-xs">
                    Duration
                  </TabsTrigger>
                  <TabsTrigger value="interval" className="flex-1 text-xs">
                    Interval
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          </div>

          {mode === "duration" ? (
            <div className="space-y-1.5">
              <Label className="text-xs">Duration</Label>
              <Input
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                placeholder="2h 30m"
                className="h-8"
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">From</Label>
                <Input value={from} onChange={(e) => setFrom(e.target.value)} className="h-8" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">To</Label>
                <Input value={to} onChange={(e) => setTo(e.target.value)} className="h-8" />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs">Note</Label>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Optional note" />
          </div>

          {perms.canSeeFinancials || perms.role === "member" ? (
            <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
              <Label className="text-xs">Billable</Label>
              <Switch checked={billable} onCheckedChange={setBillable} />
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button size="sm" onClick={save}>
            {entry ? "Save changes" : "Add time"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
