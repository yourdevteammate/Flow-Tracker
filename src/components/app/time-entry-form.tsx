import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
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
import { TimeTargetPicker, type TimeTarget } from "./time-target-picker";
import { weekOf } from "@/lib/time/export";
import { parseClockInput, parseDurationInput } from "@/lib/format";
import {
  createTimeEntry,
  updateTimeEntry,
  toISODate,
  type TimeEntryRow,
} from "@/lib/time/api";

/** Add or edit one of your own time entries. Every rule is re-checked server side. */
export function TimeEntryFormDialog({
  open,
  onOpenChange,
  workspaceId,
  entry,
  defaults,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  workspaceId: string | null;
  entry?: TimeEntryRow | null | undefined;
  defaults?:
    | { date?: string | undefined; projectId?: string | null; taskId?: string | null; label?: string | undefined }
    | undefined;
}) {
  const qc = useQueryClient();
  const [mode, setMode] = useState<"duration" | "interval">("duration");
  const [date, setDate] = useState(defaults?.date ?? toISODate(new Date()));
  const [duration, setDuration] = useState("1h");
  const [from, setFrom] = useState("09:00");
  const [to, setTo] = useState("10:00");
  const [description, setDescription] = useState("");
  const [note, setNote] = useState("");
  const [billable, setBillable] = useState(true);
  const [target, setTarget] = useState<TimeTarget | null>(null);

  useEffect(() => {
    if (!open) return;
    if (entry) {
      setDate(entry.entryDate);
      const h = Math.floor(entry.durationSeconds / 3600);
      const m = Math.round((entry.durationSeconds % 3600) / 60);
      setDuration(`${h}h ${m}m`);
      setDescription(entry.description ?? "");
      setNote(entry.note ?? "");
      setBillable(entry.billable);
      setTarget(
        entry.projectId || entry.taskId
          ? {
              projectId: entry.projectId,
              taskId: entry.taskId,
              label: entry.taskTitle ?? entry.projectName ?? "",
            }
          : null,
      );
      setMode("duration");
    } else {
      setDate(defaults?.date ?? toISODate(new Date()));
      setDuration("1h");
      setDescription("");
      setNote("");
      setBillable(true);
      setMode("duration");
      setTarget(
        defaults?.projectId || defaults?.taskId
          ? {
              projectId: defaults?.projectId ?? null,
              taskId: defaults?.taskId ?? null,
              label: defaults?.label ?? "",
            }
          : null,
      );
    }
  }, [open, entry, defaults]);

  const save = useMutation({
    mutationFn: async () => {
      let seconds = 0;
      let startedAt: string | null = null;
      let endedAt: string | null = null;

      if (mode === "duration") {
        const parsed = parseDurationInput(duration);
        if (!parsed) throw new Error("Enter a duration like 2h 30m or 2.5");
        seconds = parsed;
      } else {
        const s = parseClockInput(from);
        const e = parseClockInput(to);
        if (s == null || e == null || e <= s) throw new Error("Enter a valid start and end time");
        seconds = e - s;
        const base = new Date(`${date}T00:00:00`);
        startedAt = new Date(base.getTime() + s * 1000).toISOString();
        endedAt = new Date(base.getTime() + e * 1000).toISOString();
      }

      if (entry) {
        await updateTimeEntry(entry.id, {
          entryDate: date,
          durationSeconds: seconds,
          projectId: target?.projectId ?? null,
          taskId: target?.taskId ?? null,
          startedAt,
          endedAt,
          description,
          note,
          billable,
        });
      } else {
        if (!workspaceId) throw new Error("No active workspace");
        await createTimeEntry({
          workspaceId,
          entryDate: date,
          durationSeconds: seconds,
          projectId: target?.projectId ?? null,
          taskId: target?.taskId ?? null,
          startedAt,
          endedAt,
          description,
          note,
          billable,
        });
      }
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["my-time"] });
      toast.success(entry ? "Time updated" : "Time saved");
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>{entry ? "Edit time" : "Add time"}</DialogTitle>
          <DialogDescription>
            {entry ? "Update this entry." : "Log time you have already worked."}
          </DialogDescription>
        </DialogHeader>

        <div className="min-w-0 space-y-3">
          <div className="space-y-1.5">
            <Label className="text-[12px]">Task or project</Label>
            <TimeTargetPicker workspaceId={workspaceId} value={target} onSelect={setTarget} />
          </div>

          <div className="space-y-1.5">
            <Label className="text-[12px]">Date</Label>
            <Input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-8 text-[13px]"
            />
            {entry && date && weekOf(date) !== weekOf(entry.entryDate) ? (
              <p className="text-[11px] text-muted-foreground">
                This moves the time to the week of {weekOf(date)}. Weeks already submitted or approved can't be changed.
              </p>
            ) : null}
          </div>

          <Tabs value={mode} onValueChange={(v) => setMode(v as "duration" | "interval")}>
            <TabsList className="h-7">
              <TabsTrigger value="duration" className="text-[12px]">
                Duration
              </TabsTrigger>
              <TabsTrigger value="interval" className="text-[12px]">
                Start / end
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {mode === "duration" ? (
            <div className="space-y-1.5">
              <Label className="text-[12px]">Duration</Label>
              <Input
                value={duration}
                onChange={(e) => setDuration(e.target.value)}
                placeholder="2h 30m"
                className="h-8 text-[13px]"
              />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label className="text-[12px]">From</Label>
                <Input
                  type="time"
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  className="h-8 text-[13px]"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[12px]">To</Label>
                <Input
                  type="time"
                  value={to}
                  onChange={(e) => setTo(e.target.value)}
                  className="h-8 text-[13px]"
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-[12px]">Description</Label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What did you work on?"
              className="h-8 text-[13px]"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-[12px]">Note</Label>
            <Textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              className="text-[13px]"
            />
          </div>

          <div className="flex items-center justify-between rounded-md border border-border px-3 py-2">
            <Label className="text-[12px]">Billable</Label>
            <Switch checked={billable} onCheckedChange={setBillable} />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending}>
            {entry ? "Save changes" : "Add time"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
