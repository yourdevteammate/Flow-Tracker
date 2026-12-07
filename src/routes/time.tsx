import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Clock, Copy, Download, Pencil, Play, Plus, Square, Trash2 } from "lucide-react";
import { TimesheetExportDialog } from "@/components/app/timesheet-export-dialog";
import { periodFor } from "@/lib/timesheets/period";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  ConfirmDialog,
  EmptyState,
  LockBadge,
  PageHeader,
  Panel,
  StatusBadge,
} from "@/components/app/common";
import { TimeEntryFormDialog } from "@/components/app/time-entry-form";
import { TimeTargetPicker, type TimeTarget } from "@/components/app/time-target-picker";
import { useIdentity } from "@/components/app/workspace";
import { useOrganization } from "@/lib/auth/organization-context";
import { usePermissions } from "@/lib/permissions";
import { formatDuration, formatDurationEmpty, formatStopwatch } from "@/lib/format";
import {
  APPROVAL_LABEL,
  SOURCE_LABEL,
  addDaysISO,
  buildTimesheet,
  deleteTimeEntry,
  entryLockReason,
  fetchActiveTimer,
  fetchMyTimeEntries,
  fromISODate,
  isEntryEditable,
  rowKeyOf,
  switchTimer,
  TIMER_QUERY_KEYS,
  stopTimer,
  toISODate,
  weekDays,
  weekStartISO,
  type TimeEntryRow,
  type TimesheetRow,
} from "@/lib/time/api";
import {
  TIMESHEET_STATUS_LABEL,
  fetchMyTimesheetCovering,
  fetchTimesheetPeriodKind,
  isPeriodLocked,
  submitTimesheetPeriod,
  timesheetTone,
} from "@/lib/timesheets/api";

import { cn } from "@/lib/utils";

export const Route = createFileRoute("/time")({
  component: MyTimePage,
  head: () => ({
    meta: [
      { title: "My Time — Personal timesheets | Flowtracker" },
      {
        name: "description",
        content:
          "Review, add and organise your own tracked time by day or in a weekly timesheet grid.",
      },
      { property: "og:title", content: "My Time — Personal timesheets | Flowtracker" },
      {
        property: "og:description",
        content: "Your personal time entries, weekly totals and running timer in one place.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const dayLabel = (iso: string) =>
  fromISODate(iso).toLocaleDateString(undefined, { weekday: "short", day: "numeric" });

const longDayLabel = (iso: string) =>
  fromISODate(iso).toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });

const approvalTone = (s: TimeEntryRow["approvalStatus"]) =>
  s === "approved" ? "success" : s === "submitted" ? "warning" : s === "rejected" ? "danger" : "neutral";

function MyTimePage() {
  const { membershipId, workspaceId, name: myName } = useIdentity();
  const { activeWorkspace, activeOrganization } = useOrganization();
  const [exportOpen, setExportOpen] = useState(false);
  const perms = usePermissions();
  const qc = useQueryClient();

  const weekStart = (activeWorkspace?.week_start ?? 1) as number;
  const [anchor, setAnchor] = useState(() => weekStartISO(new Date(), weekStart));
  useEffect(() => setAnchor(weekStartISO(new Date(), weekStart)), [weekStart]);

  const days = useMemo(() => weekDays(anchor), [anchor]);
  const rangeEnd = days[6]!;

  const editContext = {
    allowMemberTimeEditing: perms.settings.allowMemberTimeEditing,
    settingApplies: perms.role === "member" || perms.role === "guest",
  };

  /* ------------------------------- data ------------------------------- */
  const entriesQuery = useQuery({
    queryKey: ["my-time", membershipId, workspaceId, anchor],
    queryFn: () =>
      fetchMyTimeEntries({
        membershipId: membershipId!,
        workspaceId: workspaceId!,
        fromDate: anchor,
        toDate: rangeEnd,
      }),
    enabled: Boolean(membershipId && workspaceId),
  });

  const prevWeekQuery = useQuery({
    queryKey: ["my-time", membershipId, workspaceId, addDaysISO(anchor, -7)],
    queryFn: () =>
      fetchMyTimeEntries({
        membershipId: membershipId!,
        workspaceId: workspaceId!,
        fromDate: addDaysISO(anchor, -7),
        toDate: addDaysISO(anchor, -1),
      }),
    enabled: Boolean(membershipId && workspaceId),
  });

  const timerQuery = useQuery({
    queryKey: ["active-timer", membershipId],
    queryFn: () => membershipId ? fetchActiveTimer(membershipId) : Promise.resolve(null),
    enabled: Boolean(membershipId),
  });

  const periodKindQuery = useQuery({
    queryKey: ["timesheet-period", workspaceId],
    queryFn: () => fetchTimesheetPeriodKind(workspaceId!),
    enabled: Boolean(workspaceId),
  });
  const periodKind = periodKindQuery.data ?? "weekly";
  const period = useMemo(() => periodFor(anchor, periodKind, weekStart), [anchor, periodKind, weekStart]);

  const timesheetQuery = useQuery({
    queryKey: ["my-timesheet", membershipId, workspaceId, anchor],
    queryFn: () =>
      fetchMyTimesheetCovering({
        membershipId: membershipId!,
        workspaceId: workspaceId!,
        date: anchor,
      }),
    enabled: Boolean(membershipId && workspaceId),
  });

  const periodEntriesQuery = useQuery({
    queryKey: ["my-time", membershipId, workspaceId, "period", period.start, period.end],
    queryFn: () =>
      fetchMyTimeEntries({
        membershipId: membershipId!,
        workspaceId: workspaceId!,
        fromDate: period.start,
        toDate: period.end,
      }),
    enabled: Boolean(membershipId && workspaceId) && periodKind !== "weekly",
  });

  const entries = entriesQuery.data ?? [];

  const [range, setRange] = useState<"week" | "all">("week");
  const allQuery = useQuery({
    queryKey: ["my-time", membershipId, workspaceId, "all"],
    queryFn: () =>
      fetchMyTimeEntries({ membershipId: membershipId!, workspaceId: workspaceId! }),
    enabled: Boolean(membershipId && workspaceId) && range === "all",
  });


  /* --------------------------- local ui state -------------------------- */
  const [extraRows, setExtraRows] = useState<TimesheetRow[]>([]);
  useEffect(() => setExtraRows([]), [anchor, workspaceId]);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<TimeEntryRow | null>(null);
  const [formDefaults, setFormDefaults] = useState<{
    date?: string;
    projectId?: string | null;
    taskId?: string | null;
    label?: string;
  }>({});
  const [cell, setCell] = useState<{ row: TimesheetRow; day: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<TimeEntryRow | null>(null);

  const { rows, dayTotals, total } = useMemo(
    () => buildTimesheet(entries, days, extraRows),
    [entries, days, extraRows],
  );

  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const t = timerQuery.data;
    if (!t) return setElapsed(0);
    const update = () =>
      setElapsed(Math.max(0, Math.floor((Date.now() - new Date(t.startedAt).getTime()) / 1000)));
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [timerQuery.data]);

  const refresh = () => {
    for (const queryKey of TIMER_QUERY_KEYS) void qc.invalidateQueries({ queryKey });
  };

  const periodTotal =
    periodKind === "weekly"
      ? total
      : (periodEntriesQuery.data ?? []).reduce((sum, e) => sum + e.durationSeconds, 0);

  const submit = useMutation({
    mutationFn: () => submitTimesheetPeriod(workspaceId!, anchor),
    onSuccess: () => {
      toast.success("Timesheet submitted for approval");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });


  const stop = useMutation({
    mutationFn: () => stopTimer(timerQuery.data!.id),
    onSuccess: () => {
      toast.success("Time saved");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  /**
   * Continue tracking the same project/task as an existing entry. Only one
   * timer may run per person, so anything already running is stopped first.
   */
  const resume = useMutation({
    mutationFn: async (entry: TimeEntryRow) => {
      if (!workspaceId) throw new Error("No active workspace");
      await switchTimer({
        workspaceId,
        projectId: entry.projectId,
        taskId: entry.taskId,
        description: entry.description ?? entry.taskTitle ?? null,
      });
    },
    onSuccess: () => {
      toast.success("Timer started");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const timerMatchesEntry = (entry: TimeEntryRow) => {
    const t = timerQuery.data;
    if (!t) return false;
    if (entry.taskId) return t.taskId === entry.taskId;
    return t.taskId === null && t.projectId === entry.projectId;
  };

  const remove = useMutation({
    mutationFn: (id: string) => deleteTimeEntry(id),
    onSuccess: () => {
      toast.success("Entry deleted");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const openAdd = (defaults: typeof formDefaults) => {
    setEditing(null);
    setFormDefaults(defaults);
    setFormOpen(true);
  };
  const openEdit = (entry: TimeEntryRow) => {
    setEditing(entry);
    setFormOpen(true);
  };

  const addRow = (t: TimeTarget) => {
    const key = rowKeyOf({ projectId: t.projectId, taskId: t.taskId });
    if (rows.some((r) => r.key === key)) return;
    setExtraRows((prev) => [
      ...prev,
      {
        key,
        projectId: t.projectId,
        taskId: t.taskId,
        projectName: t.taskId ? (t.label ?? "Project") : t.label,
        taskTitle: t.taskId ? t.label : null,
        color: null,
        byDay: {},
        total: 0,
      },
    ]);
  };

  const copyPreviousWeekRows = () => {
    const prev = prevWeekQuery.data ?? [];
    if (!prev.length) {
      toast.info("No time tracked last week");
      return;
    }
    const seen = new Set(rows.map((r) => r.key));
    const added: TimesheetRow[] = [];
    for (const e of prev) {
      const key = rowKeyOf({ projectId: e.projectId, taskId: e.taskId });
      if (seen.has(key)) continue;
      seen.add(key);
      added.push({
        key,
        projectId: e.projectId,
        taskId: e.taskId,
        projectName: e.projectName ?? "No project",
        taskTitle: e.taskTitle,
        color: e.projectColor,
        byDay: {},
        total: 0,
      });
    }
    if (!added.length) {
      toast.info("Those rows are already here");
      return;
    }
    setExtraRows((p) => [...p, ...added]);
    toast.success(`${added.length} row${added.length > 1 ? "s" : ""} added — enter your hours`);
  };

  if (!perms.canViewOwnTime) {
    return (
      <EmptyState
        title="No access to time tracking"
        description="Your role does not include personal time tracking."
      />
    );
  }

  const timesheet = timesheetQuery.data ?? null;
  const periodLocked = isPeriodLocked(timesheet);
  const canAdd = perms.canAddManualTime && !periodLocked;


  /* ------------------------------- render ------------------------------ */
  const listEntries = range === "week" ? entries : (allQuery.data ?? []);
  const listTotal = listEntries.reduce((s, e) => s + e.durationSeconds, 0);
  const listGroups =
    range === "week"
      ? days
          .map((d) => ({ day: d, items: entries.filter((e) => e.entryDate === d) }))
          .filter((g) => g.items.length)
          .reverse()
      : [...new Set(listEntries.map((e) => e.entryDate))]
          .sort()
          .reverse()
          .map((d) => ({ day: d, items: listEntries.filter((e) => e.entryDate === d) }));
  const projectTotals = (() => {
    const m = new Map<string, { name: string; color: string | null; seconds: number }>();
    for (const e of listEntries) {
      const name = e.projectName ?? "No project";
      const cur = m.get(name) ?? { name, color: e.projectColor ?? null, seconds: 0 };
      cur.seconds += e.durationSeconds;
      m.set(name, cur);
    }
    return [...m.values()].sort((a, b) => b.seconds - a.seconds);
  })();

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TimesheetExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        workspaceId={workspaceId}
        weekStart={weekStart}
        people={membershipId ? [{ membershipId, name: myName }] : []}
        allowPicker={false}
        organizationName={activeOrganization?.name ?? ""}
        workspaceName={activeWorkspace?.name ?? ""}
      />
      <PageHeader
        title="My Time"
        actions={
          <>
            <div className="flex items-center rounded-md border border-border bg-surface">
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 rounded-r-none p-0"
                onClick={() => setAnchor((a) => addDaysISO(a, -7))}
                aria-label="Previous week"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 rounded-none border-x border-border px-2 text-xs"
                onClick={() => setAnchor(weekStartISO(new Date(), weekStart))}
              >
                This week
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 rounded-l-none p-0"
                onClick={() => setAnchor((a) => addDaysISO(a, 7))}
                aria-label="Next week"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
            <span className="text-xs text-muted-foreground">
              {longDayLabel(anchor)} – {longDayLabel(rangeEnd)}
            </span>
            <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={() => setExportOpen(true)}>
              <Download className="h-3.5 w-3.5" /> Download
            </Button>
            {canAdd ? (
              <Button size="sm" className="h-7 gap-1 text-xs" onClick={() => openAdd({})}>
                <Plus className="h-3.5 w-3.5" /> Add time
              </Button>
            ) : null}
          </>
        }
      />

      <div className="min-h-0 flex-1 overflow-auto p-4">
        <Panel className="mb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="leading-tight">
                <div className="text-[11px] text-muted-foreground">
                  Timesheet {fromISODate(period.start).toLocaleDateString(undefined, { month: "short", day: "numeric" })} –{" "}
                  {fromISODate(period.end).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                </div>
                <div className="font-mono text-sm tabular-nums">{formatDuration(periodTotal)}</div>
              </div>
              <StatusBadge tone={timesheetTone(timesheet?.status ?? "draft")}>
                {TIMESHEET_STATUS_LABEL[timesheet?.status ?? "draft"]}
              </StatusBadge>
              {periodLocked ? <LockBadge reason="Locked for editing" /> : null}
            </div>
            <div className="flex items-center gap-2">
              {timesheet?.status === "submitted" ? (
                <span className="text-xs text-muted-foreground">Awaiting approval</span>
              ) : timesheet?.status === "approved" ? (
                <span className="text-xs text-muted-foreground">Approved</span>
              ) : (
                <Button
                  size="sm"
                  className="h-7 text-xs"
                  disabled={submit.isPending || periodTotal === 0}
                  onClick={() => submit.mutate()}
                >
                  {timesheet?.status === "rejected" ? "Resubmit timesheet" : "Submit timesheet"}
                </Button>
              )}
            </div>
          </div>
          {timesheet?.status === "rejected" && timesheet.rejectionReason ? (
            <p className="mt-2 rounded-md border border-border bg-danger-soft px-3 py-2 text-[12px] text-foreground">
              <span className="font-medium">Timesheet rejected:</span> {timesheet.rejectionReason}
            </p>
          ) : null}
        </Panel>


        {timerQuery.data ? (
          <Panel className="mb-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-primary" />
                <div className="leading-tight">
                  <div className="text-[13px] font-medium">
                    {timerQuery.data.taskTitle ??
                      timerQuery.data.description ??
                      timerQuery.data.projectName ??
                      "Running timer"}
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {timerQuery.data.projectName ?? "No project"}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm tabular-nums text-primary">
                  {formatStopwatch(elapsed)}
                </span>
                <Button
                  size="sm"
                  variant="destructive"
                  className="h-7 text-xs"
                  onClick={() => stop.mutate()}
                  disabled={stop.isPending}
                >
                  Stop
                </Button>
              </div>
            </div>
          </Panel>
        ) : null}

        <Tabs defaultValue="list">
          <TabsList className="h-8">
            <TabsTrigger value="list" className="text-xs">
              List
            </TabsTrigger>
            <TabsTrigger value="timesheet" className="text-xs">
              Timesheet
            </TabsTrigger>
          </TabsList>

          {/* ------------------------------ list ------------------------------ */}
          <TabsContent value="list" className="mt-3 space-y-3">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <div className="flex items-center rounded-md border border-border bg-surface">
                  <Button
                    variant={range === "week" ? "secondary" : "ghost"}
                    size="sm"
                    className="h-7 rounded-r-none px-2 text-xs"
                    onClick={() => setRange("week")}
                  >
                    This week
                  </Button>
                  <Button
                    variant={range === "all" ? "secondary" : "ghost"}
                    size="sm"
                    className="h-7 rounded-l-none px-2 text-xs"
                    onClick={() => setRange("all")}
                  >
                    All time
                  </Button>
                </div>
                <span>
                  {listEntries.length} entries{range === "week" ? " this week" : ""}
                </span>
              </div>
              <span className="font-medium text-foreground">
                {range === "week" ? "Week total" : "Total"} {formatDuration(listTotal)}
              </span>
            </div>
            {range === "all" && projectTotals.length > 0 ? (
              <div className="flex flex-wrap gap-2 text-[12px]">
                {projectTotals.map((p) => (
                  <span
                    key={p.name}
                    className="flex items-center gap-1.5 rounded-md border border-border px-2 py-1"
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ background: p.color ?? "var(--color-muted)" }}
                    />
                    {p.name}
                    <span className="font-mono tabular-nums text-muted-foreground">
                      {formatDuration(p.seconds)}
                    </span>
                  </span>
                ))}
              </div>
            ) : null}
            {(range === "week" ? entriesQuery.isLoading : allQuery.isLoading) ? (
              <Panel>
                <p className="text-xs text-muted-foreground">Loading your time…</p>
              </Panel>
            ) : listGroups.length === 0 ? (
              <Panel>
                <EmptyState
                  title="No time tracked this week"
                  description="Start the timer or add time manually to see it here."
                  action={
                    canAdd ? (
                      <Button size="sm" className="h-7 text-xs" onClick={() => openAdd({})}>
                        Add time
                      </Button>
                    ) : null
                  }
                />
              </Panel>
            ) : (
              listGroups.map((group) => (
                <Panel
                  key={group.day}
                  title={longDayLabel(group.day)}
                  actions={
                    <span className="text-[11px] text-muted-foreground">
                      {formatDuration(group.items.reduce((s, e) => s + e.durationSeconds, 0))}
                    </span>
                  }
                  bodyClassName="p-0"
                >
                  <ul className="divide-y divide-border">
                    {group.items.map((e) => {
                      const editable = isEntryEditable(e, editContext);
                      const lock = entryLockReason(e, editContext);
                      return (
                        <li
                          key={e.id}
                          className="flex flex-wrap items-center gap-2 px-3 py-2 text-[13px]"
                        >
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ background: e.projectColor ?? "var(--color-muted)" }}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="truncate font-medium">
                              {e.taskTitle ?? e.description ?? "Untitled time"}
                            </div>
                            <div className="truncate text-[11px] text-muted-foreground">
                              {e.projectName ?? "No project"}
                              {e.description && e.taskTitle ? ` · ${e.description}` : ""}
                            </div>
                          </div>
                          <StatusBadge tone={e.billable ? "success" : "neutral"}>
                            {e.billable ? "Billable" : "Non-billable"}
                          </StatusBadge>
                          <StatusBadge tone={approvalTone(e.approvalStatus)}>
                            {APPROVAL_LABEL[e.approvalStatus]}
                          </StatusBadge>
                          <StatusBadge>{SOURCE_LABEL[e.source]}</StatusBadge>
                          <span className="w-16 text-right font-mono tabular-nums">
                            {formatDuration(e.durationSeconds)}
                          </span>
                          {timerMatchesEntry(e) ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              className="h-7 gap-1 px-2 text-[12px]"
                              aria-label="Stop timer"
                              disabled={stop.isPending}
                              onClick={() => stop.mutate()}
                            >
                              <Square className="h-3 w-3 fill-current" />
                              <span className="font-mono tabular-nums">
                                {formatStopwatch(elapsed)}
                              </span>
                            </Button>
                          ) : (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0"
                              aria-label={`Start timer for ${e.taskTitle ?? e.description ?? "this entry"}`}
                              disabled={!canAdd || resume.isPending}
                              onClick={() => resume.mutate(e)}
                            >
                              <Play className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {editable ? (
                            <div className="flex items-center gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0"
                                aria-label="Edit entry"
                                onClick={() => openEdit(e)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-7 w-7 p-0"
                                aria-label="Delete entry"
                                onClick={() => setConfirmDelete(e)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          ) : (
                            <LockBadge reason={lock ?? "Locked"} />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </Panel>
              ))
            )}
          </TabsContent>

          {/* ---------------------------- timesheet --------------------------- */}
          <TabsContent value="timesheet" className="mt-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {canAdd ? (
                  <>
                    <div className="w-[280px]">
                      <TimeTargetPicker
                        workspaceId={workspaceId}
                        onSelect={addRow}
                        placeholder="Add a task or project row…"
                      />
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1 text-xs"
                      onClick={copyPreviousWeekRows}
                    >
                      <Copy className="h-3.5 w-3.5" /> Copy last week's rows
                    </Button>
                  </>
                ) : null}
              </div>
              <span className="text-xs font-medium">Week total {formatDuration(total)}</span>
            </div>

            <div className="overflow-x-auto rounded-md border border-border bg-surface">
              <table className="w-full min-w-[820px] border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-border text-[11px] text-muted-foreground">
                    <th className="w-[280px] px-3 py-2 text-left font-medium">Task / project</th>
                    {days.map((d) => (
                      <th key={d} className="px-2 py-2 text-center font-medium">
                        {dayLabel(d)}
                      </th>
                    ))}
                    <th className="px-3 py-2 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-3 py-8 text-center text-xs text-muted-foreground">
                        No rows yet. Add a task or project row to start filling in your week.
                      </td>
                    </tr>
                  ) : (
                    rows.map((row) => (
                      <tr key={row.key} className="border-b border-border last:border-0">
                        <td className="px-3 py-2">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ background: row.color ?? "var(--color-muted)" }}
                            />
                            <div className="min-w-0">
                              <div className="truncate font-medium">
                                {row.taskTitle ?? row.projectName}
                              </div>
                              {row.taskTitle ? (
                                <div className="truncate text-[11px] text-muted-foreground">
                                  {row.projectName}
                                </div>
                              ) : null}
                            </div>
                          </div>
                        </td>
                        {days.map((d) => {
                          const cellEntries = row.byDay[d] ?? [];
                          const seconds = cellEntries.reduce((s, e) => s + e.durationSeconds, 0);
                          const multiple = cellEntries.length > 1;
                          return (
                            <td key={d} className="px-1 py-1 text-center">
                              <button
                                type="button"
                                onClick={() => {
                                  if (cellEntries.length) setCell({ row, day: d });
                                  else if (canAdd)
                                    openAdd({
                                      date: d,
                                      projectId: row.projectId,
                                      taskId: row.taskId,
                                      label: row.taskTitle ?? row.projectName,
                                    });
                                }}
                                className={cn(
                                  "h-8 w-full rounded border border-transparent font-mono text-[13px] tabular-nums transition-colors hover:border-border-strong",
                                  seconds ? "bg-surface-muted" : "text-muted-foreground",
                                )}
                              >
                                {formatDurationEmpty(seconds)}
                                {multiple ? (
                                  <span className="ml-1 align-super text-[9px] text-muted-foreground">
                                    {cellEntries.length}
                                  </span>
                                ) : null}
                              </button>
                            </td>
                          );
                        })}
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatDurationEmpty(row.total)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t border-border bg-surface-muted text-[12px] font-medium">
                    <td className="px-3 py-2">Daily total</td>
                    {days.map((d) => (
                      <td key={d} className="px-2 py-2 text-center font-mono tabular-nums">
                        {formatDurationEmpty(dayTotals[d] ?? 0)}
                      </td>
                    ))}
                    <td className="px-3 py-2 text-right font-mono tabular-nums">
                      {formatDuration(total)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* cell drawer: every underlying entry stays visible and editable */}
      <Sheet open={Boolean(cell)} onOpenChange={(v) => !v && setCell(null)}>
        <SheetContent className="w-[420px] sm:max-w-[420px]">
          <SheetHeader>
            <SheetTitle>{cell ? (cell.row.taskTitle ?? cell.row.projectName) : ""}</SheetTitle>
            <SheetDescription>{cell ? longDayLabel(cell.day) : ""}</SheetDescription>
          </SheetHeader>
          <div className="space-y-2 p-4">
            {(cell?.row.byDay[cell.day] ?? []).map((e) => {
              const editable = isEntryEditable(e, editContext);
              return (
                <div
                  key={e.id}
                  className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-[13px]"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{e.description ?? "No description"}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {SOURCE_LABEL[e.source]} · {APPROVAL_LABEL[e.approvalStatus]}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums">{formatDuration(e.durationSeconds)}</span>
                  {editable ? (
                    <>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0"
                        aria-label="Edit entry"
                        onClick={() => {
                          setCell(null);
                          openEdit(e);
                        }}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0"
                        aria-label="Delete entry"
                        onClick={() => setConfirmDelete(e)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  ) : (
                    <LockBadge reason={entryLockReason(e, editContext) ?? "Locked"} />
                  )}
                </div>
              );
            })}
            {canAdd && cell ? (
              <Button
                variant="outline"
                size="sm"
                className="h-7 w-full gap-1 text-xs"
                onClick={() => {
                  const c = cell;
                  setCell(null);
                  openAdd({
                    date: c.day,
                    projectId: c.row.projectId,
                    taskId: c.row.taskId,
                    label: c.row.taskTitle ?? c.row.projectName,
                  });
                }}
              >
                <Plus className="h-3.5 w-3.5" /> Add another entry
              </Button>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>

      <TimeEntryFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        workspaceId={workspaceId}
        entry={editing}
        defaults={formDefaults}
      />

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        onOpenChange={(v) => !v && setConfirmDelete(null)}
        title="Delete this time entry?"
        description="This removes the entry from your timesheet. It cannot be undone."
        onConfirm={() => confirmDelete && remove.mutate(confirmDelete.id)}
      />
    </div>
  );
}
