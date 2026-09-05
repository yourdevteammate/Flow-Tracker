import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { addDays, format } from "date-fns";
import { Coffee, LogIn, LogOut, Pencil, Play, Plus, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ConfirmDialog,
  EmptyState,
  KeyValue,
  LockBadge,
  PageHeader,
  Panel,
  StatusBadge,
  WeekNavigator,
  useWeek,
} from "@/components/app/common";
import { TimeEntryDialog } from "@/components/app/time-entry-dialog";
import { usePermissions } from "@/lib/permissions";
import { useTick, useWorkspace } from "@/components/app/workspace";
import {
  addTimeEntry,
  clockIn,
  clockOut,
  deleteTimeEntry,
  endBreak,
  startBreak,
  startTimer,
  submitTimesheet,
  updateTimeEntry,
} from "@/lib/data/actions";
import { billableSeconds, sumSeconds, timecardTotals } from "@/lib/calc";
import {
  formatDuration,
  formatDurationEmpty,
  isoDate,
  parseDurationInput,
  weekStartOf,
} from "@/lib/format";
import type { TimeEntry } from "@/lib/data/types";

export const Route = createFileRoute("/time")({
  head: () => ({
    meta: [
      { title: "My Time — track, review and submit hours" },
      {
        name: "description",
        content:
          "Log time as a list or weekly timesheet grid, submit for approval, and clock in and out with timecards.",
      },
      { property: "og:title", content: "My Time — track, review and submit hours" },
      {
        property: "og:description",
        content: "Log time, submit weekly timesheets for approval, and manage timecards.",
      },
    ],
  }),
  component: MyTimePage,
});

function MyTimePage() {
  const { settings } = useWorkspace();
  const perms = usePermissions();
  const [tab, setTab] = useState("list");
  const [dialog, setDialog] = useState<{ open: boolean; entry?: TimeEntry | null; date?: string }>({
    open: false,
  });

  return (
    <div>
      <PageHeader
        title="My Time"
        subtitle="Everything you have tracked, in the view that suits the task."
        actions={
          perms.canAddManualTime ? (
            <Button size="sm" className="h-7 gap-1 text-xs" onClick={() => setDialog({ open: true })}>
              <Plus className="h-3.5 w-3.5" /> Add time
            </Button>
          ) : null
        }
      />
      <div className="p-4">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="mb-3 h-8">
            <TabsTrigger value="list" className="text-xs">
              List
            </TabsTrigger>
            <TabsTrigger value="timesheet" className="text-xs">
              Timesheet
            </TabsTrigger>
            {settings.apps.timecards ? (
              <TabsTrigger value="timecard" className="text-xs">
                Timecard
              </TabsTrigger>
            ) : null}
          </TabsList>
          <TabsContent value="list">
            <ListView onEdit={(entry) => setDialog({ open: true, entry })} />
          </TabsContent>
          <TabsContent value="timesheet">
            <TimesheetView />
          </TabsContent>
          <TabsContent value="timecard">
            <TimecardView />
          </TabsContent>
        </Tabs>
      </div>

      <TimeEntryDialog
        open={dialog.open}
        onOpenChange={(v) => setDialog((d) => ({ ...d, open: v }))}
        entry={dialog.entry ?? null}
        defaults={dialog.date ? { date: dialog.date } : undefined}
      />
    </div>
  );
}

function ListView({ onEdit }: { onEdit: (entry: TimeEntry) => void }) {
  const { db, me } = useWorkspace();
  const week = useWeek();
  const [confirm, setConfirm] = useState<TimeEntry | null>(null);

  const days = Array.from({ length: 7 }, (_, i) => addDays(week.start, i)).reverse();
  const entries = db.timeEntries.filter(
    (e) => e.memberId === me.id && weekStartOf(e.date).getTime() === week.start.getTime(),
  );
  const total = sumSeconds(entries);

  return (
    <div className="space-y-3">
      <Panel
        bodyClassName="flex flex-wrap items-center gap-6 p-3"
        title="Week summary"
        actions={<WeekNavigator start={week.start} onPrev={week.prev} onNext={week.next} onToday={week.today} />}
      >
        <KeyValue label="Tracked" value={formatDuration(total)} />
        <KeyValue label="Billable" value={formatDuration(billableSeconds(entries))} />
        <KeyValue label="Entries" value={String(entries.length)} />
        <KeyValue label="Daily average" value={formatDuration(Math.round(total / 7))} />
      </Panel>

      {entries.length === 0 ? (
        <Panel>
          <EmptyState
            title="No time tracked this week"
            description="Start the timer in the top bar or add an entry manually."
          />
        </Panel>
      ) : (
        days.map((day) => {
          const iso = isoDate(day);
          const dayEntries = entries
            .filter((e) => e.date === iso)
            .sort((a, b) => (b.startAt ?? b.createdAt).localeCompare(a.startAt ?? a.createdAt));
          if (!dayEntries.length) return null;
          return (
            <Panel
              key={iso}
              title={format(day, "EEEE, MMM d")}
              bodyClassName="p-0"
              actions={
                <span className="num text-xs font-semibold">{formatDuration(sumSeconds(dayEntries))}</span>
              }
            >
              <ul className="divide-y divide-border">
                {dayEntries.map((entry) => {
                  const task = db.tasks.find((t) => t.id === entry.taskId);
                  const project = db.projects.find((p) => p.id === entry.projectId);
                  return (
                    <li key={entry.id} className="group flex items-center gap-3 px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13px]">
                          {task?.title ?? entry.note ?? "Untitled"}
                        </div>
                        <div className="flex items-center gap-1.5 truncate text-[11px] text-muted-foreground">
                          {project ? (
                            <span className="inline-flex items-center gap-1">
                              <span
                                className="h-1.5 w-1.5 rounded-full"
                                style={{ backgroundColor: project.color }}
                              />
                              {project.name}
                            </span>
                          ) : (
                            <span>No project</span>
                          )}
                          {entry.startAt && entry.endAt ? (
                            <span>
                              · {format(new Date(entry.startAt), "h:mm a")} –{" "}
                              {format(new Date(entry.endAt), "h:mm a")}
                            </span>
                          ) : null}
                          {task && entry.note ? <span>· {entry.note}</span> : null}
                        </div>
                      </div>
                      {!entry.billable ? <StatusBadge tone="neutral">Non-billable</StatusBadge> : null}
                      {entry.locked ? <LockBadge reason="Invoiced or approved" /> : null}
                      <span className="num w-[70px] text-right text-[13px] font-semibold">
                        {formatDuration(entry.seconds)}
                      </span>
                      <div className="flex gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6"
                          title="Resume"
                          onClick={() => {
                            startTimer({
                              memberId: me.id,
                              projectId: entry.projectId,
                              taskId: entry.taskId,
                              note: entry.note,
                            });
                            toast.success("Timer started");
                          }}
                        >
                          <Play className="h-3 w-3" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6"
                          title="Edit"
                          disabled={entry.locked}
                          onClick={() => onEdit(entry)}
                        >
                          <Pencil className="h-3 w-3" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-6 w-6"
                          title="Delete"
                          disabled={entry.locked}
                          onClick={() => setConfirm(entry)}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          );
        })
      )}

      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(v) => !v && setConfirm(null)}
        title="Delete time entry?"
        description="This removes the entry from reports and invoices drafts."
        onConfirm={() => {
          if (!confirm) return;
          deleteTimeEntry(confirm.id, me.id);
          toast.success("Entry deleted");
          setConfirm(null);
        }}
      />
    </div>
  );
}

function TimesheetView() {
  const { db, me } = useWorkspace();
  const week = useWeek();
  const days = Array.from({ length: 7 }, (_, i) => addDays(week.start, i));
  const weekIso = isoDate(week.start);

  const sheet = db.timesheets.find((t) => t.memberId === me.id && t.weekStart === weekIso);
  const status = sheet?.status ?? "draft";
  const readOnly = status === "submitted" || status === "approved";

  const entries = db.timeEntries.filter(
    (e) => e.memberId === me.id && weekStartOf(e.date).getTime() === week.start.getTime(),
  );

  const rows = useMemo(() => {
    const map = new Map<string, { projectId: string | null; taskId: string | null }>();
    entries.forEach((e) => {
      map.set(`${e.projectId ?? "none"}::${e.taskId ?? "none"}`, {
        projectId: e.projectId,
        taskId: e.taskId,
      });
    });
    return [...map.entries()].map(([key, v]) => ({ key, ...v }));
  }, [entries]);

  const cellFor = (row: { projectId: string | null; taskId: string | null }, iso: string) =>
    entries.filter((e) => e.projectId === row.projectId && e.taskId === row.taskId && e.date === iso);

  return (
    <Panel
      title={`Timesheet · week of ${format(week.start, "MMM d")}`}
      bodyClassName="p-0 overflow-x-auto"
      actions={
        <div className="flex items-center gap-2">
          <StatusBadge
            tone={
              status === "approved"
                ? "success"
                : status === "submitted"
                  ? "primary"
                  : status === "rejected"
                    ? "danger"
                    : "neutral"
            }
          >
            {status}
          </StatusBadge>
          {sheet?.rejectionReason && status === "rejected" ? (
            <span className="max-w-[220px] truncate text-[11px] text-destructive">
              {sheet.rejectionReason}
            </span>
          ) : null}
          <WeekNavigator start={week.start} onPrev={week.prev} onNext={week.next} onToday={week.today} />
          <Button
            size="sm"
            className="h-6 gap-1 px-2 text-[11px]"
            disabled={readOnly || entries.length === 0}
            onClick={() => {
              submitTimesheet(me.id, weekIso);
              toast.success("Timesheet submitted for approval");
            }}
          >
            <Send className="h-3 w-3" /> Submit
          </Button>
        </div>
      }
    >
      {rows.length === 0 ? (
        <EmptyState title="Nothing to show" description="Track time this week to build your timesheet." />
      ) : (
        <table className="w-full min-w-[760px] text-[13px]">
          <thead>
            <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
              <th className="data-cell text-left font-medium">Project / Task</th>
              {days.map((d) => (
                <th key={d.toISOString()} className="data-cell w-[74px] text-right font-medium">
                  {format(d, "EEE d")}
                </th>
              ))}
              <th className="data-cell w-[80px] text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const project = db.projects.find((p) => p.id === row.projectId);
              const task = db.tasks.find((t) => t.id === row.taskId);
              const rowEntries = entries.filter(
                (e) => e.projectId === row.projectId && e.taskId === row.taskId,
              );
              return (
                <tr key={row.key} className="border-b border-border">
                  <td className="data-cell">
                    <div className="truncate">{task?.title ?? "General"}</div>
                    <div className="truncate text-[11px] text-muted-foreground">
                      {project?.name ?? "No project"}
                    </div>
                  </td>
                  {days.map((d) => {
                    const iso = isoDate(d);
                    const cell = cellFor(row, iso);
                    return (
                      <td key={iso} className="data-cell p-0 text-right">
                        <TimesheetCell
                          seconds={sumSeconds(cell)}
                          disabled={readOnly || cell.some((e) => e.locked)}
                          onCommit={(seconds) => {
                            const existing = cell[0];
                            if (existing) {
                              updateTimeEntry(existing.id, { seconds }, me.id);
                            } else if (seconds > 0) {
                              addTimeEntry(
                                {
                                  memberId: me.id,
                                  projectId: row.projectId,
                                  taskId: row.taskId,
                                  date: iso,
                                  seconds,
                                  note: "",
                                  billable: task?.billable ?? true,
                                  startAt: null,
                                  endAt: null,
                                  source: "manual",
                                },
                                me.id,
                              );
                            }
                          }}
                        />
                      </td>
                    );
                  })}
                  <td className="data-cell num text-right font-semibold">
                    {formatDuration(sumSeconds(rowEntries))}
                  </td>
                </tr>
              );
            })}
            <tr className="bg-muted/50">
              <td className="data-cell text-[11px] font-semibold tracking-wide uppercase">Daily total</td>
              {days.map((d) => {
                const iso = isoDate(d);
                return (
                  <td key={iso} className="data-cell num text-right font-semibold">
                    {formatDurationEmpty(sumSeconds(entries.filter((e) => e.date === iso)))}
                  </td>
                );
              })}
              <td className="data-cell num text-right font-semibold">{formatDuration(sumSeconds(entries))}</td>
            </tr>
          </tbody>
        </table>
      )}
    </Panel>
  );
}

function TimesheetCell({
  seconds,
  disabled,
  onCommit,
}: {
  seconds: number;
  disabled: boolean;
  onCommit: (seconds: number) => void;
}) {
  const [value, setValue] = useState<string | null>(null);
  const display = seconds ? formatDuration(seconds) : "";

  return (
    <Input
      value={value ?? display}
      disabled={disabled}
      placeholder="—"
      className="num h-8 rounded-none border-0 bg-transparent text-right text-[13px] shadow-none focus-visible:bg-primary-soft"
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => {
        if (value === null) return;
        const parsed = value.trim() === "" ? 0 : parseDurationInput(value);
        if (parsed === null) {
          toast.error("Enter a duration like 1:30, 1h 30m or 1.5");
        } else {
          onCommit(parsed);
        }
        setValue(null);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") setValue(null);
      }}
    />
  );
}

function TimecardView() {
  const { db, me } = useWorkspace();
  useTick();
  const today = isoDate(new Date());
  const card = db.timecards.find((c) => c.memberId === me.id && c.date === today);
  const openBreak = card?.breaks.find((b) => !b.end);
  const totals = card ? timecardTotals(card) : { worked: 0, breakSeconds: 0 };
  const recent = db.timecards
    .filter((c) => c.memberId === me.id)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 10);

  return (
    <div className="grid gap-3 lg:grid-cols-[320px_1fr]">
      <Panel title="Today" bodyClassName="space-y-3 p-3">
        <div className="num text-3xl font-semibold tracking-tight">
          {formatDuration(totals.worked, "clock")}
        </div>
        <div className="flex gap-4 text-xs text-muted-foreground">
          <span>Clock in: {card?.clockIn ? format(new Date(card.clockIn), "h:mm a") : "—"}</span>
          <span>Breaks: {formatDuration(totals.breakSeconds)}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {!card?.clockIn || card.clockOut ? (
            <Button
              size="sm"
              className="h-7 gap-1 text-xs"
              onClick={() => {
                clockIn(me.id);
                toast.success("Clocked in");
              }}
            >
              <LogIn className="h-3.5 w-3.5" /> Clock in
            </Button>
          ) : (
            <>
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 text-xs"
                onClick={() => {
                  if (openBreak) {
                    endBreak(me.id);
                    toast.success("Break ended");
                  } else {
                    startBreak(me.id);
                    toast.success("Break started");
                  }
                }}
              >
                <Coffee className="h-3.5 w-3.5" /> {openBreak ? "End break" : "Start break"}
              </Button>
              <Button
                size="sm"
                variant="destructive"
                className="h-7 gap-1 text-xs"
                onClick={() => {
                  clockOut(me.id);
                  toast.success("Clocked out");
                }}
              >
                <LogOut className="h-3.5 w-3.5" /> Clock out
              </Button>
            </>
          )}
        </div>
      </Panel>

      <Panel title="Recent timecards" bodyClassName="p-0">
        {recent.length === 0 ? (
          <EmptyState title="No timecards yet" description="Clock in to create your first timecard." />
        ) : (
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                <th className="data-cell text-left font-medium">Date</th>
                <th className="data-cell text-right font-medium">In</th>
                <th className="data-cell text-right font-medium">Out</th>
                <th className="data-cell text-right font-medium">Breaks</th>
                <th className="data-cell text-right font-medium">Worked</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((c) => {
                const t = timecardTotals(c);
                return (
                  <tr key={c.id} className="border-b border-border last:border-0">
                    <td className="data-cell">{format(new Date(`${c.date}T12:00`), "EEE, MMM d")}</td>
                    <td className="data-cell num text-right">
                      {c.clockIn ? format(new Date(c.clockIn), "h:mm a") : "—"}
                    </td>
                    <td className="data-cell num text-right">
                      {c.clockOut ? format(new Date(c.clockOut), "h:mm a") : "—"}
                    </td>
                    <td className="data-cell num text-right">{formatDurationEmpty(t.breakSeconds)}</td>
                    <td className="data-cell num text-right font-semibold">{formatDuration(t.worked)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  );
}
