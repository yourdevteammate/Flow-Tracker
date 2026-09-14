import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { addDays, format } from "date-fns";
import { CalendarPlus, Square, TimerOff } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  EmptyState,
  KeyValue,
  MetricBar,
  Panel,
  StatusBadge,
  UserAvatar,
  WeekNavigator,
  useWeek,
} from "@/components/app/common";
import { useTick, useWorkspace } from "@/components/app/workspace";
import { MyDay } from "@/components/app/my-day";
import { TimeEntryFormDialog } from "@/components/app/time-entry-form";
import { useIdentity } from "@/components/app/workspace";
import { createTimeOff, stopTimer } from "@/lib/data/actions";
import {
  billableSeconds,
  costOf,
  projectStats,
  revenueOf,
  runningSeconds,
  sumSeconds,
  utilization,
} from "@/lib/calc";
import { formatDuration, formatMoney, formatStopwatch, isoDate, weekStartOf } from "@/lib/format";
import type { ID } from "@/lib/data/types";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Chronoly workspace overview" },
      {
        name: "description",
        content:
          "Live timers, team timesheets, upcoming time off, project profitability and expenses at a glance.",
      },
      { property: "og:title", content: "Dashboard — Chronoly workspace overview" },
      {
        property: "og:description",
        content: "Live timers, team timesheets, time off, profitability and expenses at a glance.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HomePage,
});

function HomePage() {
  const { db, me, perms } = useWorkspace();
  const week = useWeek();
  const [addTimeOpen, setAddTimeOpen] = useState(false);
  const identity = useIdentity();
  const [timeDefaults, setTimeDefaults] = useState<{ date: string; memberId: ID } | null>(null);

  return (
    <div>
      <div className="border-b border-border bg-surface px-5 py-4">
        <h1 className="text-[17px] font-semibold">
          Good {new Date().getHours() < 12 ? "morning" : new Date().getHours() < 18 ? "afternoon" : "evening"}, {me.name.split(" ")[0]}
        </h1>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {db.workspace.name} · {format(new Date(), "EEEE, MMMM d, yyyy")}
        </p>
      </div>

      <div className="space-y-4 p-4">
        {perms.canSeeOthersTime ? (
          <>
            <MyDay />
            <LiveTimers />
            <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
              <TeamSnapshot
                week={week}
                onCell={(memberId, date) => {
                  setTimeDefaults({ memberId, date });
                  setAddTimeOpen(true);
                }}
              />
              <UpcomingTimeOff />
            </div>
          </>
        ) : (
          <MyDay />
        )}
        {perms.canSeeFinancials ? (
          <div className="grid gap-4 xl:grid-cols-2">
            <ProjectMetrics />
            <TeamMetrics weekStart={week.start} />
          </div>
        ) : null}
        {perms.canSeeFinancials ? <ExpensesSection /> : null}
      </div>

      <TimeEntryFormDialog
        open={addTimeOpen}
        onOpenChange={setAddTimeOpen}
        workspaceId={identity.workspaceId}
        defaults={{ date: timeDefaults?.date }}
      />
    </div>
  );
}

function LiveTimers() {
  const { db, me, perms } = useWorkspace();
  useTick();
  const today = isoDate(new Date());
  const [stopTarget, setStopTarget] = useState<ID | null>(null);
  const [reason, setReason] = useState("");

  // Members and guests only ever see their own tracking activity.
  const visible = perms.canSeeOthersTime ? db.members : db.members.filter((m) => m.id === me.id);
  const rows = visible.map((m) => {
    const timer = db.activeTimers.find((t) => t.memberId === m.id);
    const todaySeconds = sumSeconds(db.timeEntries.filter((e) => e.memberId === m.id && e.date === today));
    const onLeave = db.timeOffRequests.some(
      (r) => r.memberId === m.id && r.status === "approved" && today >= r.startDate && today <= r.endDate,
    );
    const task = db.tasks.find((t) => t.id === timer?.taskId);
    const project = db.projects.find((p) => p.id === timer?.projectId);
    return {
      member: m,
      timer,
      todaySeconds,
      status: timer ? "working" : onLeave ? "time_off" : todaySeconds > 0 ? "idle" : "none",
      taskLabel: task?.title ?? timer?.note ?? "—",
      projectLabel: project?.name ?? "—",
    };
  });

  const order = { working: 0, idle: 1, time_off: 2, none: 3 } as const;
  rows.sort((a, b) => order[a.status as keyof typeof order] - order[b.status as keyof typeof order]);

  const target = db.members.find((m) => m.id === stopTarget);

  return (
    <Panel
      title={`Live timers · ${rows.filter((r) => r.status === "working").length} working now`}
      bodyClassName="p-0"
      actions={
        <Link to="/team" className="text-[11px] font-medium text-primary hover:underline">
          Open team monitor
        </Link>
      }
    >
      <table className="w-full text-[13px]">
        <tbody>
          {rows.map((r) => (
            <tr key={r.member.id} className="border-b border-border last:border-0 hover:bg-accent/50">
              <td className="data-cell w-[220px]">
                <div className="flex items-center gap-2">
                  <UserAvatar name={r.member.name} color={r.member.color} />
                  <span className="truncate font-medium">{r.member.name}</span>
                </div>
              </td>
              <td className="data-cell">
                <div className="truncate">{r.taskLabel}</div>
                <div className="truncate text-[11px] text-muted-foreground">{r.projectLabel}</div>
              </td>
              <td className="data-cell w-[130px]">
                {r.status === "working" ? (
                  <StatusBadge tone="success">Working</StatusBadge>
                ) : r.status === "idle" ? (
                  <StatusBadge tone="neutral">Idle</StatusBadge>
                ) : r.status === "time_off" ? (
                  <StatusBadge tone="primary">Time off</StatusBadge>
                ) : (
                  <StatusBadge tone="warning">No time today</StatusBadge>
                )}
              </td>
              <td className="data-cell num w-[90px] text-right text-muted-foreground">
                {formatDuration(r.todaySeconds)}
              </td>
              <td className="data-cell num w-[90px] text-right font-semibold">
                {r.timer ? formatStopwatch(runningSeconds(r.timer.startedAt)) : "—"}
              </td>
              <td className="data-cell w-[70px] text-right">
                {r.timer && perms.canApprove && r.member.id !== me.id ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-6 px-1.5 text-[11px]"
                    onClick={() => setStopTarget(r.member.id)}
                  >
                    <Square className="mr-1 h-3 w-3" /> Stop
                  </Button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <Dialog open={!!stopTarget} onOpenChange={(v) => !v && setStopTarget(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Stop {target?.name}'s timer</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label className="text-xs">Reason (recorded in activity history)</Label>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. forgot to stop timer" />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setStopTarget(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (!reason.trim()) {
                  toast.error("A short reason is required.");
                  return;
                }
                stopTimer(stopTarget!, me.id, reason.trim());
                toast.success("Timer stopped", { description: "Recorded in activity history." });
                setReason("");
                setStopTarget(null);
              }}
            >
              Stop timer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

function TeamSnapshot({
  week,
  onCell,
}: {
  week: ReturnType<typeof useWeek>;
  onCell: (memberId: ID, date: string) => void;
}) {
  const { db } = useWorkspace();
  const days = Array.from({ length: 7 }, (_, i) => addDays(week.start, i));
  const normal = db.settings.tracking;

  return (
    <Panel
      title="Team timesheet snapshot"
      bodyClassName="p-0 overflow-x-auto"
      actions={
        <WeekNavigator start={week.start} onPrev={week.prev} onNext={week.next} onToday={week.today} />
      }
    >
      <table className="w-full min-w-[640px] text-[13px]">
        <thead>
          <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
            <th className="data-cell text-left font-medium">Member</th>
            {days.map((d) => (
              <th key={d.toISOString()} className="data-cell text-right font-medium">
                {format(d, "EEE")}
              </th>
            ))}
            <th className="data-cell text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {db.members.map((m) => {
            const weekEntries = db.timeEntries.filter(
              (e) => e.memberId === m.id && weekStartOf(e.date).getTime() === week.start.getTime(),
            );
            const total = sumSeconds(weekEntries);
            return (
              <tr key={m.id} className="border-b border-border last:border-0">
                <td className="data-cell">
                  <div className="flex items-center gap-2">
                    <UserAvatar name={m.name} color={m.color} size={20} />
                    <span className="truncate">{m.name}</span>
                  </div>
                </td>
                {days.map((d) => {
                  const iso = isoDate(d);
                  const secs = sumSeconds(weekEntries.filter((e) => e.date === iso));
                  const hours = secs / 3600;
                  const unusual =
                    hours > 0 && (hours < normal.normalDayMin || hours > normal.normalDayMax);
                  return (
                    <td key={iso} className="data-cell text-right">
                      <button
                        className={`num rounded px-1 py-0.5 text-xs hover:bg-primary-soft ${
                          unusual ? "text-warning-foreground bg-warning-soft" : ""
                        } ${!secs ? "text-muted-foreground" : ""}`}
                        onClick={() => onCell(m.id, iso)}
                      >
                        {secs ? formatDuration(secs) : "—"}
                      </button>
                    </td>
                  );
                })}
                <td className="data-cell num text-right font-semibold">{formatDuration(total)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}

function UpcomingTimeOff() {
  const { db, perms, me } = useWorkspace();
  const [open, setOpen] = useState(false);
  const [memberId, setMemberId] = useState(me.id);
  const [typeId, setTypeId] = useState(db.timeOffTypes[0]!.id);
  const [start, setStart] = useState(isoDate(new Date()));
  const [end, setEnd] = useState(isoDate(addDays(new Date(), 1)));

  const upcoming = db.timeOffRequests
    .filter((r) => r.endDate >= isoDate(addDays(new Date(), -3)))
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .slice(0, 8);

  return (
    <Panel
      title="Upcoming time off"
      bodyClassName="p-0"
      actions={
        perms.canApprove ? (
          <Button size="sm" variant="outline" className="h-6 gap-1 px-2 text-[11px]" onClick={() => setOpen(true)}>
            <CalendarPlus className="h-3 w-3" /> Add
          </Button>
        ) : null
      }
    >
      {upcoming.length === 0 ? (
        <EmptyState title="No upcoming time off" description="Approved and pending leave shows up here." />
      ) : (
        <ul className="divide-y divide-border">
          {upcoming.map((r) => {
            const member = db.members.find((m) => m.id === r.memberId)!;
            const type = db.timeOffTypes.find((t) => t.id === r.typeId)!;
            return (
              <li key={r.id} className="flex items-center gap-2 px-3 py-2">
                <UserAvatar name={member.name} color={member.color} size={20} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px]">{member.name}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {type.name} · {format(new Date(`${r.startDate}T12:00`), "MMM d")} –{" "}
                    {format(new Date(`${r.endDate}T12:00`), "MMM d")}
                  </div>
                </div>
                <StatusBadge tone={r.status === "approved" ? "success" : r.status === "pending" ? "warning" : "danger"}>
                  {r.status}
                </StatusBadge>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Add time off</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Member</Label>
              <Select value={memberId} onValueChange={setMemberId}>
                <SelectTrigger className="h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {db.members.map((m) => (
                    <SelectItem key={m.id} value={m.id}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Type</Label>
              <Select value={typeId} onValueChange={setTypeId}>
                <SelectTrigger className="h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {db.timeOffTypes.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Start</Label>
                <Input type="date" className="h-8" value={start} onChange={(e) => setStart(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">End</Label>
                <Input type="date" className="h-8" value={end} onChange={(e) => setEnd(e.target.value)} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                createTimeOff({ memberId, typeId, startDate: start, endDate: end, status: "approved" });
                toast.success("Time off added");
                setOpen(false);
              }}
            >
              Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

function ProjectMetrics() {
  const { db, currency } = useWorkspace();
  const [group, setGroup] = useState<"projects" | "clients" | "tasks">("projects");
  const [metric, setMetric] = useState<"tracked" | "billable" | "amount" | "cost" | "profit">("tracked");

  const rows = useMemo(() => {
    const buckets = new Map<string, { label: string; tracked: number; billable: number; amount: number; cost: number; profit: number }>();
    db.projects
      .filter((p) => !p.archived)
      .forEach((p) => {
        const stats = projectStats(db, p);
        const client = db.clients.find((c) => c.id === p.clientId);
        const key =
          group === "clients" ? (client?.id ?? "internal") : group === "projects" ? p.id : `p-${p.id}`;
        const label =
          group === "clients" ? (client?.name ?? "Internal") : p.name;
        const b = buckets.get(key) ?? { label, tracked: 0, billable: 0, amount: 0, cost: 0, profit: 0 };
        b.tracked += stats.seconds / 3600;
        b.billable += stats.billableSeconds / 3600;
        b.amount += stats.revenue;
        b.cost += stats.cost;
        b.profit += stats.profit;
        buckets.set(key, b);
      });
    if (group === "tasks") {
      buckets.clear();
      db.tasks.forEach((t) => {
        const entries = db.timeEntries.filter((e) => e.taskId === t.id);
        if (!entries.length) return;
        buckets.set(t.id, {
          label: t.title,
          tracked: sumSeconds(entries) / 3600,
          billable: billableSeconds(entries) / 3600,
          amount: revenueOf(db, entries),
          cost: costOf(db, entries),
          profit: revenueOf(db, entries) - costOf(db, entries),
        });
      });
    }
    return [...buckets.values()]
      .sort((a, b) => b[metricKey(metric)] - a[metricKey(metric)])
      .slice(0, 8);
  }, [db, group, metric]);

  const max = Math.max(1, ...rows.map((r) => r[metricKey(metric)]));

  return (
    <Panel
      title="Project & client metrics"
      actions={
        <div className="flex gap-1.5">
          <Select value={group} onValueChange={(v) => setGroup(v as typeof group)}>
            <SelectTrigger className="h-6 w-[100px] text-[11px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="projects">Projects</SelectItem>
              <SelectItem value="clients">Clients</SelectItem>
              <SelectItem value="tasks">Tasks</SelectItem>
            </SelectContent>
          </Select>
          <Select value={metric} onValueChange={(v) => setMetric(v as typeof metric)}>
            <SelectTrigger className="h-6 w-[120px] text-[11px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="tracked">Tracked time</SelectItem>
              <SelectItem value="billable">Billable time</SelectItem>
              <SelectItem value="amount">Billable amount</SelectItem>
              <SelectItem value="cost">Cost</SelectItem>
              <SelectItem value="profit">Profit</SelectItem>
            </SelectContent>
          </Select>
        </div>
      }
    >
      {rows.length === 0 ? (
        <EmptyState title="No tracked data yet" />
      ) : (
        rows.map((r) => (
          <MetricBar
            key={r.label}
            label={r.label}
            value={r[metricKey(metric)]}
            max={max}
            tone={metric === "profit" && r.profit < 0 ? "bg-destructive" : "bg-primary"}
            display={
              metric === "tracked" || metric === "billable"
                ? formatDuration(r[metricKey(metric)] * 3600)
                : formatMoney(r[metricKey(metric)], currency, true)
            }
          />
        ))
      )}
    </Panel>
  );
}

function metricKey(metric: string) {
  return (metric === "amount" ? "amount" : metric) as "tracked" | "billable" | "amount" | "cost" | "profit";
}

function TeamMetrics({ weekStart }: { weekStart: Date }) {
  const { db, currency } = useWorkspace();
  const [group, setGroup] = useState<"members" | "groups">("members");

  const rows = useMemo(() => {
    if (group === "members") {
      return db.members.map((m) => {
        const u = utilization(db, m, weekStart);
        return { label: m.name, ...u, profit: u.revenue - u.cost };
      });
    }
    return db.teamGroups.map((g) => {
      const members = db.members.filter((m) => m.teamGroupId === g.id);
      const agg = members.reduce(
        (acc, m) => {
          const u = utilization(db, m, weekStart);
          return {
            tracked: acc.tracked + u.tracked,
            billable: acc.billable + u.billable,
            capacity: acc.capacity + u.capacity,
            cost: acc.cost + u.cost,
            revenue: acc.revenue + u.revenue,
          };
        },
        { tracked: 0, billable: 0, capacity: 0, cost: 0, revenue: 0 },
      );
      return {
        label: g.name,
        ...agg,
        pct: agg.capacity ? (agg.tracked / agg.capacity) * 100 : 0,
        billablePct: 0,
        profit: agg.revenue - agg.cost,
      };
    });
  }, [db, group, weekStart]);

  return (
    <Panel
      title="Team metrics · this week"
      bodyClassName="p-0 overflow-x-auto"
      actions={
        <Select value={group} onValueChange={(v) => setGroup(v as typeof group)}>
          <SelectTrigger className="h-6 w-[110px] text-[11px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="members">Members</SelectItem>
            <SelectItem value="groups">Team groups</SelectItem>
          </SelectContent>
        </Select>
      }
    >
      <table className="w-full min-w-[520px] text-[13px]">
        <thead>
          <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
            <th className="data-cell text-left font-medium">{group === "members" ? "Member" : "Group"}</th>
            <th className="data-cell text-right font-medium">Hours</th>
            <th className="data-cell text-right font-medium">Billable</th>
            <th className="data-cell text-right font-medium">Utilization</th>
            <th className="data-cell text-right font-medium">Cost</th>
            <th className="data-cell text-right font-medium">Revenue</th>
            <th className="data-cell text-right font-medium">Profit</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-b border-border last:border-0">
              <td className="data-cell truncate">{r.label}</td>
              <td className="data-cell num text-right">{formatDuration(r.tracked * 3600)}</td>
              <td className="data-cell num text-right">{formatDuration(r.billable * 3600)}</td>
              <td className="data-cell num text-right">{r.pct.toFixed(0)}%</td>
              <td className="data-cell num text-right">{formatMoney(r.cost, currency, true)}</td>
              <td className="data-cell num text-right">{formatMoney(r.revenue, currency, true)}</td>
              <td className={`data-cell num text-right ${r.profit < 0 ? "text-destructive" : ""}`}>
                {formatMoney(r.profit, currency, true)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function ExpensesSection() {
  const { db, currency, settings } = useWorkspace();
  const [group, setGroup] = useState<"category" | "project" | "member">("category");
  if (!settings.apps.expenses) return null;

  const buckets = new Map<string, number>();
  db.expenses.forEach((e) => {
    const key =
      group === "category"
        ? (db.expenseCategories.find((c) => c.id === e.categoryId)?.name ?? "Other")
        : group === "project"
          ? (db.projects.find((p) => p.id === e.projectId)?.name ?? "No project")
          : (db.members.find((m) => m.id === e.memberId)?.name ?? "Unassigned");
    buckets.set(key, (buckets.get(key) ?? 0) + e.amount);
  });
  const rows = [...buckets.entries()].sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map((r) => r[1]));
  const total = rows.reduce((a, r) => a + r[1], 0);

  return (
    <Panel
      title="Expenses"
      actions={
        <div className="flex items-center gap-2">
          <KeyValue label="Total" value={formatMoney(total, currency)} />
          <Select value={group} onValueChange={(v) => setGroup(v as typeof group)}>
            <SelectTrigger className="h-6 w-[110px] text-[11px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="category">Category</SelectItem>
              <SelectItem value="project">Project</SelectItem>
              <SelectItem value="member">Member</SelectItem>
            </SelectContent>
          </Select>
        </div>
      }
    >
      {rows.length === 0 ? (
        <EmptyState title="No expenses recorded" icon={<TimerOff className="h-5 w-5" />} />
      ) : (
        rows.map(([label, amount]) => (
          <MetricBar
            key={label}
            label={label}
            value={amount}
            max={max}
            display={formatMoney(amount, currency)}
            tone="bg-chart-4"
          />
        ))
      )}
    </Panel>
  );
}
