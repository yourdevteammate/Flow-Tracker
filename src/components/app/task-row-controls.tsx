import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarDays, Check, Loader2, Plus, Tag as TagIcon, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusBadge } from "@/components/app/common";
import { cn } from "@/lib/utils";
import {
  TASK_PRIORITIES,
  TASK_PRIORITY_LABEL,
  TASK_STATUSES,
  TASK_STATUS_LABEL,
  addTaskTag,
  createWorkspaceTag,
  fetchWorkspaceTags,
  removeTaskTag,
  setTaskStatus,
  updateTask,
  type TaskPriority,
  type TaskRow,
  type TaskStatus,
} from "@/lib/tasks/api";

export const PRIORITY_TONE: Record<TaskPriority, "neutral" | "primary" | "warning" | "danger"> = {
  low: "neutral",
  normal: "primary",
  high: "warning",
  urgent: "danger",
};

export const STATUS_TONE: Record<
  TaskStatus,
  "neutral" | "primary" | "success" | "warning" | "danger"
> = {
  todo: "neutral",
  in_progress: "primary",
  blocked: "warning",
  completed: "success",
  cancelled: "danger",
};

/**
 * Radix keeps a pointer-events lock on <body> while an overlay is open. When a
 * list row re-renders mid-close the lock can survive; always release it.
 */
function useReleasePointerLock(open: boolean) {
  useEffect(() => {
    if (open) return;
    const id = window.setTimeout(() => {
      if (document.body.style.pointerEvents === "none") document.body.style.pointerEvents = "";
    }, 350);
    return () => window.clearTimeout(id);
  }, [open]);
  useEffect(
    () => () => {
      if (document.body.style.pointerEvents === "none") document.body.style.pointerEvents = "";
    },
    [],
  );
}

/**
 * update_task overwrites every column it receives, so a row-level edit has to
 * resend the task's current values alongside the single field being changed.
 */
function taskInputFrom(task: TaskRow, patch: Partial<TaskRow>) {
  const next = { ...task, ...patch };
  return {
    title: next.title,
    description: next.description,
    sectionId: next.sectionId,
    status: next.status,
    priority: next.priority,
    startDate: next.startDate,
    dueDate: next.dueDate,
    estimatedMinutes: next.estimatedMinutes,
  };
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong. Please try again.";
}

/* ---------------- priority ---------------- */

export function TaskPriorityControl({
  task,
  canEdit,
  onChanged,
}: {
  task: TaskRow;
  canEdit: boolean;
  onChanged?: () => void;
}) {
  const [value, setValue] = useState<TaskPriority>(task.priority);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  useReleasePointerLock(open);
  useEffect(() => setValue(task.priority), [task.priority]);

  const badge = <StatusBadge tone={PRIORITY_TONE[value]}>{TASK_PRIORITY_LABEL[value]}</StatusBadge>;
  if (!canEdit) return badge;

  const save = async (next: TaskPriority) => {
    if (next === value) return;
    const previous = value;
    setValue(next);
    setSaving(true);
    try {
      await updateTask(task.id, taskInputFrom(task, { priority: next }));
      onChanged?.();
    } catch (error) {
      setValue(previous);
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center rounded hover:opacity-80 focus:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          aria-label={`Priority: ${TASK_PRIORITY_LABEL[value]}`}
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : badge}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[140px]">
        {TASK_PRIORITIES.map((p) => (
          <DropdownMenuItem key={p} onSelect={() => void save(p)} className="text-[13px]">
            <Check className={cn("h-3.5 w-3.5", p === value ? "opacity-100" : "opacity-0")} />
            {TASK_PRIORITY_LABEL[p]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ---------------- status ---------------- */

export function TaskStatusControl({
  task,
  canEdit,
  onChanged,
}: {
  task: TaskRow;
  canEdit: boolean;
  onChanged?: () => void;
}) {
  const [value, setValue] = useState<TaskStatus>(task.status);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  useReleasePointerLock(open);
  useEffect(() => setValue(task.status), [task.status]);

  const badge = <StatusBadge tone={STATUS_TONE[value]}>{TASK_STATUS_LABEL[value]}</StatusBadge>;
  if (!canEdit) return badge;

  const save = async (next: TaskStatus) => {
    if (next === value) return;
    const previous = value;
    setValue(next);
    setSaving(true);
    try {
      await setTaskStatus(task.id, next);
      onChanged?.();
    } catch (error) {
      setValue(previous);
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center rounded hover:opacity-80 focus:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          aria-label={`Status: ${TASK_STATUS_LABEL[value]}`}
        >
          {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : badge}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-[150px]">
        {TASK_STATUSES.map((s) => (
          <DropdownMenuItem key={s} onSelect={() => void save(s)} className="text-[13px]">
            <Check className={cn("h-3.5 w-3.5", s === value ? "opacity-100" : "opacity-0")} />
            {TASK_STATUS_LABEL[s]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ---------------- due date ---------------- */

function toISODate(date: Date) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
}

export function TaskDueDateControl({
  task,
  canEdit,
  onChanged,
}: {
  task: TaskRow;
  canEdit: boolean;
  onChanged?: () => void;
}) {
  const [value, setValue] = useState<string | null>(task.dueDate);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  useReleasePointerLock(open);
  useEffect(() => setValue(task.dueDate), [task.dueDate]);
  const [start, setStart] = useState<string | null>(task.startDate);
  useEffect(() => setStart(task.startDate), [task.startDate]);

  const overdue =
    value &&
    task.status !== "completed" &&
    task.status !== "cancelled" &&
    new Date(value) < new Date(new Date().toDateString());

  const label = (
    <span
      className={cn(
        "flex min-w-0 items-center gap-1.5 text-[12px]",
        overdue ? "text-destructive" : "text-muted-foreground",
      )}
    >
      {saving ? (
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
      ) : (
        <CalendarDays className="h-3.5 w-3.5 shrink-0" />
      )}
      <span className="truncate" title={start ? `Starts ${start}` : undefined}>
        {value ?? (start ? `Starts ${start}` : "No date")}
      </span>
    </span>
  );
  if (!canEdit) return label;

  const saveDates = async (nextStart: string | null, nextDue: string | null, close = true) => {
    const prev = [start, value] as const;
    setStart(nextStart);
    setValue(nextDue);
    if (close) setOpen(false);
    setSaving(true);
    try {
      await updateTask(task.id, taskInputFrom(task, { startDate: nextStart, dueDate: nextDue }));
      onChanged?.();
    } catch (error) {
      setStart(prev[0]);
      setValue(prev[1]);
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };
  const shift = (days: number) => {
    const today = toISODate(new Date());
    const base = start ?? value ?? today;
    return saveDates(
      shiftISO(start ?? (value ? null : base), days),
      value ? shiftISO(value, days) : null,
    );
  };

  const save = async (next: string | null) => {
    const previous = value;
    setValue(next);
    setOpen(false);
    setSaving(true);
    try {
      await updateTask(task.id, taskInputFrom(task, { dueDate: next }));
      onChanged?.();
    } catch (error) {
      setValue(previous);
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex min-w-0 items-center rounded px-1 py-0.5 text-left hover:bg-muted/60 focus:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          aria-label={value ? `Due ${value}` : "Set due date"}
        >
          {label}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={value ? new Date(`${value}T00:00:00`) : undefined}
          onSelect={(date) => void save(date ? toISODate(date) : null)}
          initialFocus
          className={cn("p-3 pointer-events-auto")}
        />
        <div className="space-y-2 border-t border-border p-2">
          <label className="flex items-center justify-between gap-2 text-[12px] text-muted-foreground">
            Start date
            <Input
              type="date"
              value={start ?? ""}
              onChange={(e) => void saveDates(e.target.value || null, value, false)}
              className="h-7 w-[140px] text-[12px]"
            />
          </label>
          <div className="grid grid-cols-2 gap-1">
            <Button variant="outline" size="sm" className="h-7 text-[12px]" onClick={() => void shift(-7)}>
              ← Previous week
            </Button>
            <Button variant="outline" size="sm" className="h-7 text-[12px]" onClick={() => void shift(7)}>
              Next week →
            </Button>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 w-full text-[12px]"
            onClick={() => void save(null)}
            disabled={!value}
          >
            Clear due date
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/* ---------------- tags ---------------- */

export function TaskTagsControl({
  task,
  canEdit,
  onChanged,
  max = 2,
}: {
  task: TaskRow;
  canEdit: boolean;
  onChanged?: () => void;
  max?: number;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [tags, setTags] = useState(task.tags);
  useReleasePointerLock(open);
  useEffect(() => setTags(task.tags), [task.tags]);

  const tagsQuery = useQuery({
    queryKey: ["workspace-tags", task.workspaceId],
    queryFn: () => fetchWorkspaceTags(task.workspaceId),
    enabled: open && Boolean(task.workspaceId),
  });

  const selectedIds = useMemo(() => new Set(tags.map((t) => t.id)), [tags]);

  const chips = (
    <div className="flex min-w-0 items-center gap-1 overflow-hidden">
      {tags.length ? (
        <>
          {tags.slice(0, max).map((tag) => (
            <span
              key={tag.id}
              className="max-w-[70px] truncate rounded border border-border bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground"
            >
              {tag.name}
            </span>
          ))}
          {tags.length > max ? (
            <span className="shrink-0 text-[11px] text-muted-foreground">
              +{tags.length - max} more
            </span>
          ) : null}
        </>
      ) : (
        <span className="flex items-center gap-1 text-[12px] text-muted-foreground">
          <TagIcon className="h-3.5 w-3.5" />
          No tags
        </span>
      )}
    </div>
  );
  if (!canEdit) return chips;

  const refreshTagList = () => {
    void queryClient.invalidateQueries({ queryKey: ["workspace-tags", task.workspaceId] });
  };

  const toggleTag = async (tag: { id: string; name: string; color: string | null }) => {
    const previous = tags;
    const on = selectedIds.has(tag.id);
    setTags(on ? tags.filter((t) => t.id !== tag.id) : [...tags, tag]);
    setBusy(true);
    try {
      if (on) await removeTaskTag(task.id, tag.id);
      else await addTaskTag(task.id, tag.id);
      onChanged?.();
    } catch (error) {
      setTags(previous);
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const addNew = async () => {
    const name = draft.trim();
    if (!name) return;
    const existing = (tagsQuery.data ?? []).find(
      (t) => t.name.toLowerCase() === name.toLowerCase(),
    );
    setBusy(true);
    try {
      const tagId = existing ? existing.id : await createWorkspaceTag(task.workspaceId, name);
      if (!selectedIds.has(tagId)) {
        await addTaskTag(task.id, tagId);
        setTags((current) => [...current, { id: tagId, name, color: null }]);
      }
      setDraft("");
      refreshTagList();
      onChanged?.();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="flex min-w-0 items-center rounded px-1 py-0.5 text-left hover:bg-muted/60 focus:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          aria-label="Edit tags"
        >
          {chips}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-2" align="start">
        <div className="flex items-center gap-1.5">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void addNew();
              }
            }}
            placeholder="Add tag"
            className="h-7 text-[12px]"
          />
          <Button
            size="sm"
            variant="secondary"
            className="h-7 px-2"
            onClick={() => void addNew()}
            disabled={busy || !draft.trim()}
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Plus className="h-3.5 w-3.5" />
            )}
          </Button>
        </div>
        <div className="mt-2 max-h-56 space-y-0.5 overflow-y-auto">
          {tagsQuery.isLoading ? (
            <div className="flex justify-center py-3 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
          ) : (tagsQuery.data ?? []).length ? (
            (tagsQuery.data ?? []).map((tag) => (
              <button
                key={tag.id}
                type="button"
                onClick={() => void toggleTag(tag)}
                className="flex w-full items-center gap-2 rounded px-2 py-1 text-left text-[13px] hover:bg-muted"
              >
                <Check
                  className={cn(
                    "h-3.5 w-3.5 shrink-0",
                    selectedIds.has(tag.id) ? "opacity-100" : "opacity-0",
                  )}
                />
                <span className="truncate">{tag.name}</span>
              </button>
            ))
          ) : (
            <p className="px-2 py-2 text-[12px] text-muted-foreground">
              No tags yet. Type a name above to create one.
            </p>
          )}
        </div>
        {tags.length ? (
          <div className="mt-2 flex flex-wrap gap-1 border-t border-border pt-2">
            {tags.map((tag) => (
              <span
                key={tag.id}
                className="inline-flex items-center gap-1 rounded border border-border bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground"
              >
                {tag.name}
                <button
                  type="button"
                  aria-label={`Remove ${tag.name}`}
                  onClick={() => void toggleTag(tag)}
                  className="hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function shiftISO(iso: string | null, days: number): string | null {
  if (!iso) return null;
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}
