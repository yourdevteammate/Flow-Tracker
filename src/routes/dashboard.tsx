import { ClientHealthSummary } from "@/components/app/client-health-summary";
import {
  CompanyKpis,
  ProjectsAtAGlance,
  CompanyDeadlines,
  CompanyPeople,
  useDashboardPeriod,
} from "@/components/app/dashboard/company-overview";
import { DASHBOARD_PERIODS, PERIOD_LABEL, shiftedPeriodRange, type DashboardPeriod } from "@/lib/dashboard/period";
import { ViewToggle } from "@/components/app/dashboard/view-toggle";
import { dashboardView, isDashboardView, type DashboardView } from "@/lib/dashboard/view";
import { useUiPreference } from "@/lib/preferences/ui-preferences";
import { RecentUpdatesFeed } from "@/components/app/project-updates";
import { MemberDayBreakdown } from "@/components/app/member-day-breakdown";
import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, format, parseISO } from "date-fns";
import { CalendarPlus, ChevronLeft, ChevronRight, Square, TimerOff } from "lucide-react";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  EmptyState,
  KeyValue,
  MetricBar,
  Panel,
  StatusBadge,
  UserAvatar,
  useWeek,
} from "@/components/app/common";
import { useIdentity, useTick } from "@/components/app/workspace";
import { useOrganization } from "@/lib/auth/organization-context";
import { usePermissions } from "@/lib/permissions/use-permissions";
import { useWorkspaceSettings } from "@/lib/settings/use-workspace-settings";
import { MyDay } from "@/components/app/my-day";
import { TimeEntryFormDialog } from "@/components/app/time-entry-form";
import { stopTimer, toISODate } from "@/lib/time/api";
import {
  dashboardCellAction,
  fetchWorkspaceMembers,
  fetchWorkspaceProjects,
  fetchWorkspaceTeams,
  fetchWorkspaceTimers,
  fetchTeamTimeEntries,
  summarizeByMember,
  type MemberSummary,
  type TeamMemberInfo,
  type TeamTimeEntry,
} from "@/lib/team-time/api";
import {
  fetchProjectMeta,
  fetchProjectMemberRates,
  fetchMemberRates,
  type ProjectMeta,
  type MemberRate,
  type ProjectMemberRate,
} from "@/lib/reports/api";
import {
  fetchTimeOffRequests,
  fetchTimeOffTypes,
  createTimeOffRequest,
  type TimeOffRequestRow,
} from "@/lib/time-off/api";
import { fetchExpenses, fetchExpenseCategories } from "@/lib/expenses/api";
import { formatDuration, formatMoney, formatStopwatch, isoDate } from "@/lib/format";

export const Route = createFileRoute("/dashboard")({
  validateSearch: (search: Record<string, unknown>): { projectSort?: string; period?: string | undefined } => ({
    projectSort: typeof search["projectSort"] === "string" ? search["projectSort"] : "due",
    period: typeof search["period"] === "string" ? search["period"] : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Dashboard — Flowtracker workspace overview" },
      {
        name: "description",
        content:
          "Live timers, team timesheets, upcoming time off, project profitability and expenses at a glance.",
      },
      { property: "og:title", content: "Dashboard — Flowtracker workspace overview" },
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
  const identity = useIdentity();
  const perms = usePermissions();
  const { activeOrganization, activeWorkspace } = useOrganization();
  const week = useWeek();
  const currentWeekStart = toISODate(week.start);
  const [preferredView, setPreferredView] = useUiPreference<DashboardView>(
    identity.organizationId,
    identity.userId,
    "dashboard.view",
    "company",
    isDashboardView,
  );
  const view = dashboardView(perms.role, preferredView);
  const period = useDashboardPeriod();
  const navigate = Route.useNavigate();
  const [addTimeOpen, setAddTimeOpen] = useState(false);
  const [timeDefaults, setTimeDefaults] = useState<{ date: string; memberId: string } | null>(null);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border bg-surface px-6 py-5">
        <div>
          <h1 className="font-display text-[27px] leading-none font-normal">
            Good {greeting}, {identity.name.split(" ")[0]}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {activeWorkspace?.name || activeOrganization?.name || "Workspace"} ·{" "}
            {format(new Date(), "EEEE, MMMM d, yyyy")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {view === "company" ? (
            <Select
              value={period}
              onValueChange={(value) => void navigate({ to: ".", search: (prev) => ({ ...prev, period: value }) })}
            >
              <SelectTrigger aria-label="Time period" className="h-9 w-36 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DASHBOARD_PERIODS.map((p) => (
                  <SelectItem key={p} value={p}>
                    {PERIOD_LABEL[p]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          {perms.role === "owner" ? <ViewToggle value={view} onChange={setPreferredView} /> : null}
        </div>
      </div>

      <div className="min-w-0 space-y-4 p-4">
        {view === "company" ? (
          <>
            <CompanyKpis weekStart={currentWeekStart} />
            <div className="flex min-w-0 flex-col gap-4 xl:flex-row xl:items-start">
              <div className="min-w-0 overflow-x-auto xl:flex-[1.6]">
                <LiveTimers />
              </div>
              <div className="min-w-0 empty:hidden xl:flex-1">
                <ClientHealthSummary />
              </div>
            </div>
            <ProjectsAtAGlance weekStart={currentWeekStart} />
            <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
              <TeamSnapshot
                period={period}
                onCell={(memberId, date) => {
                  setTimeDefaults({ memberId, date });
                  setAddTimeOpen(true);
                }}
              />
              <CompanyPeople weekStart={currentWeekStart} />
            </div>
            <CompanyDeadlines weekStart={currentWeekStart} />
            <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
              <RecentUpdatesFeed />
              <UpcomingTimeOff />
            </div>
            {perms.canSeeFinancials ? (
              <div className="grid gap-4 xl:grid-cols-2">
                <ProjectMetrics />
                <TeamMetrics weekStart={week.start} />
              </div>
            ) : null}
            {perms.canSeeFinancials ? <ExpensesSection /> : null}
          </>
        ) : (
          <MyDay />
        )}
      </div>

      <TimeEntryFormDialog
        open={addTimeOpen}
        onOpenChange={setAddTimeOpen}
        workspaceId={identity.workspaceId ?? ""}
        defaults={{ date: timeDefaults?.date }}
      />
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Live timers
 * ------------------------------------------------------------------ */

function LiveTimers() {
  const identity = useIdentity();
  const perms = usePermissions();
  const queryClient = useQueryClient();
  useTick();
  const workspaceId = identity.workspaceId;
  const organizationId = identity.organizationId;
  const today = isoDate(new Date());
  const [stopTarget, setStopTarget] = useState<{ timerId: string; name: string } | null>(null);
  const [reason, setReason] = useState("");

  const membersQuery = useQuery({
    queryKey: ["workspace-members", workspaceId, organizationId],
    queryFn: () => fetchWorkspaceMembers(workspaceId!, organizationId!),
    enabled: !!workspaceId && !!organizationId,
  });
  const timersQuery = useQuery({
    queryKey: ["workspace-timers", workspaceId],
    queryFn: () => fetchWorkspaceTimers(workspaceId!),
    enabled: !!workspaceId,
    refetchInterval: 15_000,
  });
  const todayEntriesQuery = useQuery({
    queryKey: ["dashboard-today-entries", workspaceId, today],
    queryFn: () =>
      fetchTeamTimeEntries({ workspaceId: workspaceId!, fromDate: today, toDate: today }),
    enabled: !!workspaceId,
  });
  const timeOffTodayQuery = useQuery({
    queryKey: ["dashboard-timeoff-today", organizationId, workspaceId, today],
    queryFn: () =>
      fetchTimeOffRequests({
        organizationId: organizationId!,
        workspaceId: workspaceId!,
        status: "approved",
        fromDate: today,
        toDate: today,
      }),
    enabled: !!organizationId && !!workspaceId,
  });

  const stopMutation = useMutation({
    mutationFn: (timerId: string) => stopTimer(timerId, true),
    onSuccess: () => {
      toast.success("Timer stopped");
      queryClient.invalidateQueries({ queryKey: ["workspace-timers"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-today-entries"] });
      setReason("");
      setStopTarget(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const isLoading =
    membersQuery.isLoading || timersQuery.isLoading || todayEntriesQuery.isLoading || timeOffTodayQuery.isLoading;
  const isError =
    membersQuery.isError || timersQuery.isError || todayEntriesQuery.isError || timeOffTodayQuery.isError;

  const members = membersQuery.data ?? [];
  const timers = timersQuery.data ?? [];
  const todayEntries = todayEntriesQuery.data ?? [];
  const onLeaveIds = new Set((timeOffTodayQuery.data ?? []).map((r) => r.membershipId));

  const rows = members.map((m) => {
    const timer = timers.find((t) => t.membershipId === m.membershipId);
    const todaySeconds = todayEntries
      .filter((e) => e.membershipId === m.membershipId)
      .reduce((a, e) => a + e.durationSeconds, 0);
    const status = timer
      ? "working"
      : onLeaveIds.has(m.membershipId)
        ? "time_off"
        : todaySeconds > 0
          ? "idle"
          : "none";
    return {
      member: m,
      timer,
      todaySeconds,
      status,
      taskLabel: timer?.taskTitle ?? timer?.description ?? "—",
      projectLabel: timer?.projectName ?? "—",
    };
  });

  const order = { working: 0, idle: 1, time_off: 2, none: 3 } as const;
  rows.sort((a, b) => order[a.status as keyof typeof order] - order[b.status as keyof typeof order]);

  return (
    <Panel
      title={`Real Timer projects · ${rows.filter((r) => r.status === "working").length} working now`}
      bodyClassName="p-0"
      actions={
        <Link to="/team" className="text-[11px] font-medium text-primary hover:underline">
          Open team monitor
        </Link>
      }
    >
      {isLoading ? (
        <div className="p-6 text-center text-[13px] text-muted-foreground">Loading live timers…</div>
      ) : isError ? (
        <EmptyState title="Couldn't load live timers" description="Try refreshing the page." />
      ) : rows.length === 0 ? (
        <EmptyState title="No team members yet" />
      ) : (
        <table className="w-full text-[13px]">
          <tbody>
            {rows.map((r) => (
              <tr key={r.member.membershipId} className="border-b border-border last:border-0 hover:bg-accent/50">
                <td className="data-cell w-[220px]">
                  <div className="flex items-center gap-2">
                    <UserAvatar name={r.member.name} />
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
                  {r.timer
                    ? formatStopwatch(
                        Math.max(0, Math.floor((Date.now() - new Date(r.timer.startedAt).getTime()) / 1000)),
                      )
                    : "—"}
                </td>
                <td className="data-cell w-[70px] text-right">
                  {r.timer && perms.canApprove && r.member.membershipId !== identity.membershipId ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-6 px-1.5 text-[11px]"
                      onClick={() => setStopTarget({ timerId: r.timer!.id, name: r.member.name })}
                    >
                      <Square className="mr-1 h-3 w-3" /> Stop
                    </Button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <Dialog open={!!stopTarget} onOpenChange={(v) => !v && setStopTarget(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Stop {stopTarget?.name}'s timer</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label className="text-xs">Reason (for your own reference)</Label>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. forgot to stop timer" />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setStopTarget(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={stopMutation.isPending}
              onClick={() => {
                if (!reason.trim()) {
                  toast.error("A short reason is required.");
                  return;
                }
                stopMutation.mutate(stopTarget!.timerId);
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

/* ------------------------------------------------------------------ *
 * Team timesheet snapshot
 * ------------------------------------------------------------------ */

function TeamSnapshot({
  period: pagePeriod,
  onCell,
}: {
  period: DashboardPeriod;
  onCell: (memberId: string, date: string) => void;
}) {
  const identity = useIdentity();
  const [drill, setDrill] = useState<{ row: MemberSummary; day: string } | null>(null);
  const [period, setPeriod] = useState<DashboardPeriod>(pagePeriod);
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    setPeriod(pagePeriod);
    setOffset(0);
  }, [pagePeriod]);
  const workspaceId = identity.workspaceId;
  const organizationId = identity.organizationId;
  const { from: fromDate, to: toDate } = shiftedPeriodRange(period, offset);
  useEffect(() => setDrill(null), [workspaceId, organizationId, identity.membershipId, fromDate]);
  const days: Date[] = [];
  for (let d = parseISO(fromDate); isoDate(d) <= toDate; d = addDays(d, 1)) days.push(d);
  const byWeek = days.length > 7;
  const columns: { key: string; label: string; days: string[] }[] = byWeek
    ? days.reduce<{ key: string; label: string; days: string[] }[]>((acc, d) => {
        const iso = isoDate(d);
        if (!acc.length || d.getDay() === 1) acc.push({ key: iso, label: format(d, "MMM d"), days: [] });
        acc[acc.length - 1]!.days.push(iso);
        return acc;
      }, [])
    : days.map((d) => ({ key: isoDate(d), label: format(d, "EEE d"), days: [isoDate(d)] }));

  const membersQuery = useQuery({
    queryKey: ["workspace-members", workspaceId, organizationId],
    queryFn: () => fetchWorkspaceMembers(workspaceId!, organizationId!),
    enabled: !!workspaceId && !!organizationId,
  });
  const entriesQuery = useQuery({
    queryKey: ["dashboard-week-entries", workspaceId, fromDate, toDate],
    queryFn: () => fetchTeamTimeEntries({ workspaceId: workspaceId!, fromDate, toDate }),
    enabled: !!workspaceId,
    placeholderData: keepPreviousData,
  });

  const isLoading = membersQuery.isLoading || entriesQuery.isLoading;
  const isError = membersQuery.isError || entriesQuery.isError;
  const members = membersQuery.data ?? [];
  const entries = entriesQuery.data ?? [];
  const summaries = summarizeByMember(members, entries, days.map((d) => isoDate(d)));

  return (
    <>
    <Panel
      title="Team timesheet snapshot"
      bodyClassName="p-0 overflow-x-auto"
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-md border border-border bg-surface">
            <Button type="button" variant="ghost" size="sm" aria-label="Previous period" className="h-7 w-7 rounded-r-none p-0" onClick={() => setOffset((o) => o - 1)}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Select
              value={period}
              onValueChange={(v) => {
                setPeriod(v as DashboardPeriod);
                setOffset(0);
              }}
            >
              <SelectTrigger aria-label="Timesheet period" className="h-7 w-32 rounded-none border-y-0 text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DASHBOARD_PERIODS.map((p) => (
                  <SelectItem key={p} value={p}>
                    {PERIOD_LABEL[p]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="button" variant="ghost" size="sm" aria-label="Next period" className="h-7 w-7 rounded-l-none p-0" onClick={() => setOffset((o) => o + 1)}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
          <span className="text-xs text-muted-foreground">
            {fromDate === toDate
              ? format(parseISO(fromDate), "EEE, MMM d, yyyy")
              : `${format(parseISO(fromDate), "MMM d")} – ${format(parseISO(toDate), "MMM d, yyyy")}`}
          </span>
        </div>
      }
    >
      {isLoading && !entriesQuery.data ? (
        <div className="p-6 text-center text-[13px] text-muted-foreground">Loading timesheet…</div>
      ) : isError ? (
        <EmptyState title="Couldn't load the team timesheet" description="Try refreshing the page." />
      ) : members.length === 0 ? (
        <EmptyState title="No team members yet" />
      ) : (
        <table className="w-full min-w-[640px] text-[13px]">
          <thead>
            <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
              <th className="data-cell text-left font-medium">Member</th>
              {columns.map((c) => (
                <th key={c.key} className="data-cell text-right font-medium">
                  {byWeek ? `Wk ${c.label}` : c.label}
                </th>
              ))}
              <th className="data-cell text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {summaries.map((s) => (
              <tr key={s.member.membershipId} className="border-b border-border last:border-0">
                <td className="data-cell">
                  <div className="flex items-center gap-2">
                    <UserAvatar name={s.member.name} size={20} />
                    <span className="truncate">{s.member.name}</span>
                  </div>
                </td>
                {columns.map((c) => {
                  const iso = c.key;
                  const secs = c.days.reduce((a, day) => a + (s.byDay[day] ?? 0), 0);
                  if (byWeek)
                    return (
                      <td key={iso} className={`data-cell num text-right text-xs ${!secs ? "text-muted-foreground" : ""}`}>
                        {secs ? formatDuration(secs) : "—"}
                      </td>
                    );
                  return (
                    <td key={iso} className="data-cell text-right">
                      <button
                        className={`num rounded px-1 py-0.5 text-xs hover:bg-primary-soft ${!secs ? "text-muted-foreground" : ""}`}
                        onClick={() => {
                          if (dashboardCellAction(identity.membershipId, s.member.membershipId) === "personal") onCell(s.member.membershipId, iso);
                          else setDrill({ row: s, day: iso });
                        }}
                      >
                        {secs ? formatDuration(secs) : "—"}
                      </button>
                    </td>
                  );
                })}
                <td className="data-cell num text-right font-semibold">{formatDuration(s.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
    <MemberDayBreakdown drill={drill} onClose={() => setDrill(null)} />
    </>
  );
}

/* ------------------------------------------------------------------ *
 * Upcoming time off
 * ------------------------------------------------------------------ */

function UpcomingTimeOff() {
  const identity = useIdentity();
  const perms = usePermissions();
  const queryClient = useQueryClient();
  const organizationId = identity.organizationId;
  const workspaceId = identity.workspaceId;
  const [open, setOpen] = useState(false);
  const [memberId, setMemberId] = useState<string>(identity.membershipId ?? "");
  const [typeId, setTypeId] = useState<string>("");
  const [start, setStart] = useState(isoDate(new Date()));
  const [end, setEnd] = useState(isoDate(addDays(new Date(), 1)));

  const membersQuery = useQuery({
    queryKey: ["workspace-members", workspaceId, organizationId],
    queryFn: () => fetchWorkspaceMembers(workspaceId!, organizationId!),
    enabled: !!workspaceId && !!organizationId,
  });
  const typesQuery = useQuery({
    queryKey: ["time-off-types", organizationId, workspaceId],
    queryFn: () => fetchTimeOffTypes(organizationId!, workspaceId!),
    enabled: !!organizationId && !!workspaceId,
  });
  const requestsQuery = useQuery({
    queryKey: ["dashboard-timeoff-upcoming", organizationId, workspaceId],
    queryFn: () =>
      fetchTimeOffRequests({
        organizationId: organizationId!,
        workspaceId: workspaceId!,
        status: "all",
        fromDate: isoDate(addDays(new Date(), -3)),
      }),
    enabled: !!organizationId && !!workspaceId,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createTimeOffRequest({
        organizationId: organizationId!,
        workspaceId: workspaceId!,
        membershipId: memberId,
        timeOffTypeId: typeId,
        startDate: start,
        endDate: end,
      }),
    onSuccess: () => {
      toast.success("Time off added");
      queryClient.invalidateQueries({ queryKey: ["dashboard-timeoff-upcoming"] });
      setOpen(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const isLoading = membersQuery.isLoading || typesQuery.isLoading || requestsQuery.isLoading;
  const isError = membersQuery.isError || typesQuery.isError || requestsQuery.isError;
  const members = membersQuery.data ?? [];
  const types = typesQuery.data ?? [];
  const nameById = new Map(members.map((m) => [m.membershipId, m.name]));
  const upcoming = (requestsQuery.data ?? []).slice(0, 8);

  return (
    <Panel
      title="Upcoming time off"
      bodyClassName="p-0"
      actions={
        perms.canApprove ? (
          <Button
            size="sm"
            variant="outline"
            className="h-6 gap-1 px-2 text-[11px]"
            onClick={() => {
              setMemberId(identity.membershipId ?? members[0]?.membershipId ?? "");
              setTypeId(types[0]?.id ?? "");
              setOpen(true);
            }}
          >
            <CalendarPlus className="h-3 w-3" /> Add
          </Button>
        ) : null
      }
    >
      {isLoading ? (
        <div className="p-6 text-center text-[13px] text-muted-foreground">Loading time off…</div>
      ) : isError ? (
        <EmptyState title="Couldn't load time off" description="Try refreshing the page." />
      ) : upcoming.length === 0 ? (
        <EmptyState title="No upcoming time off" description="Approved and pending leave shows up here." />
      ) : (
        <ul className="divide-y divide-border">
          {upcoming.map((r: TimeOffRequestRow) => (
            <li key={r.id} className="flex items-center gap-2 px-3 py-2">
              <UserAvatar name={nameById.get(r.membershipId) ?? "Unknown"} size={20} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13px]">{nameById.get(r.membershipId) ?? "Unknown"}</div>
                <div className="text-[11px] text-muted-foreground">
                  {r.typeName ?? "Time off"} · {format(new Date(`${r.startDate}T12:00`), "MMM d")} –{" "}
                  {format(new Date(`${r.endDate}T12:00`), "MMM d")}
                </div>
              </div>
              <StatusBadge tone={r.status === "approved" ? "success" : r.status === "pending" ? "warning" : "danger"}>
                {r.status}
              </StatusBadge>
            </li>
          ))}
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
                  {members.map((m) => (
                    <SelectItem key={m.membershipId} value={m.membershipId}>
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
                  {types.map((t) => (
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
              disabled={createMutation.isPending || !memberId || !typeId}
              onClick={() => createMutation.mutate()}
            >
              Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

/* ------------------------------------------------------------------ *
 * Financial metrics helpers
 * ------------------------------------------------------------------ */

function rateFor(
  membershipId: string,
  projectId: string | null,
  projectRates: ProjectMemberRate[],
  memberRates: MemberRate[],
): number {
  const override = projectId
    ? projectRates.find((r) => r.projectId === projectId && r.membershipId === membershipId)
    : undefined;
  if (override?.billableRate != null) return override.billableRate;
  const member = memberRates.find((r) => r.membershipId === membershipId);
  return member?.billableRate ?? 0;
}

function costRateFor(membershipId: string, memberRates: MemberRate[]): number {
  return memberRates.find((r) => r.membershipId === membershipId)?.costRate ?? 0;
}

function revenueFor(
  entries: TeamTimeEntry[],
  project: ProjectMeta | undefined,
  projectRates: ProjectMemberRate[],
  memberRates: MemberRate[],
): number {
  if (!project) {
    return entries
      .filter((e) => e.billable)
      .reduce((sum, e) => sum + (e.durationSeconds / 3600) * rateFor(e.membershipId, null, projectRates, memberRates), 0);
  }
  if (project.billingMethod === "fixed_fee") return project.fixedFee ?? 0;
  if (project.billingMethod === "project_rate") {
    const billableHours = entries.filter((e) => e.billable).reduce((s, e) => s + e.durationSeconds / 3600, 0);
    return billableHours * (project.projectRate ?? 0);
  }
  if (project.billingMethod === "non_billable") return 0;
  return entries
    .filter((e) => e.billable)
    .reduce((sum, e) => sum + (e.durationSeconds / 3600) * rateFor(e.membershipId, project.id, projectRates, memberRates), 0);
}

function costFor(entries: TeamTimeEntry[], memberRates: MemberRate[]): number {
  return entries.reduce((sum, e) => sum + (e.durationSeconds / 3600) * costRateFor(e.membershipId, memberRates), 0);
}

/** Wide-enough window to cover "all tracked history" without unbounded queries. */
function metricsWindow() {
  return { fromDate: "2000-01-01", toDate: isoDate(addDays(new Date(), 1)) };
}

function useFinancialsData() {
  const identity = useIdentity();
  const workspaceId = identity.workspaceId;
  const organizationId = identity.organizationId;
  const { fromDate, toDate } = metricsWindow();

  const projectsQuery = useQuery({
    queryKey: ["dashboard-project-meta", workspaceId],
    queryFn: () => fetchProjectMeta(workspaceId!),
    enabled: !!workspaceId,
  });
  const entriesQuery = useQuery({
    queryKey: ["dashboard-financial-entries", workspaceId, fromDate, toDate],
    queryFn: () => fetchTeamTimeEntries({ workspaceId: workspaceId!, fromDate, toDate }),
    enabled: !!workspaceId,
  });
  const membersQuery = useQuery({
    queryKey: ["workspace-members", workspaceId, organizationId],
    queryFn: () => fetchWorkspaceMembers(workspaceId!, organizationId!),
    enabled: !!workspaceId && !!organizationId,
  });
  const projects = projectsQuery.data ?? [];
  const members = membersQuery.data ?? [];
  const projectIds = useMemo(() => projects.map((p) => p.id), [projects]);
  const membershipIds = useMemo(() => members.map((m) => m.membershipId), [members]);

  const projectRatesQuery = useQuery({
    queryKey: ["dashboard-project-rates", projectIds],
    queryFn: () => fetchProjectMemberRates(projectIds),
    enabled: projectIds.length > 0,
  });
  const memberRatesQuery = useQuery({
    queryKey: ["dashboard-member-rates", membershipIds],
    queryFn: () => fetchMemberRates(membershipIds),
    enabled: membershipIds.length > 0,
  });

  return {
    isLoading:
      projectsQuery.isLoading || entriesQuery.isLoading || membersQuery.isLoading ||
      (projectIds.length > 0 && projectRatesQuery.isLoading) ||
      (membershipIds.length > 0 && memberRatesQuery.isLoading),
    isError:
      projectsQuery.isError || entriesQuery.isError || membersQuery.isError ||
      projectRatesQuery.isError || memberRatesQuery.isError,
    projects,
    entries: entriesQuery.data ?? [],
    members,
    projectRates: projectRatesQuery.data ?? [],
    memberRates: memberRatesQuery.data ?? [],
  };
}

function ProjectMetrics() {
  const identity = useIdentity();
  const currency = "USD";
  const [group, setGroup] = useState<"projects" | "clients" | "tasks">("projects");
  const [metric, setMetric] = useState<"tracked" | "billable" | "amount" | "cost" | "profit">("tracked");
  const { isLoading, isError, projects, entries, projectRates, memberRates } = useFinancialsData();
  void identity;

  const rows = useMemo(() => {
    const buckets = new Map<
      string,
      { label: string; tracked: number; billable: number; amount: number; cost: number; profit: number }
    >();
    if (group === "tasks") {
      const byTask = new Map<string, TeamTimeEntry[]>();
      for (const e of entries) {
        const key = e.taskId ?? "none";
        (byTask.get(key) ?? byTask.set(key, []).get(key)!).push(e);
      }
      for (const [key, taskEntries] of byTask) {
        if (key === "none") continue;
        const project = projects.find((p) => p.id === taskEntries[0]!.projectId);
        buckets.set(key, {
          label: taskEntries[0]!.taskTitle ?? "Task",
          tracked: taskEntries.reduce((s, e) => s + e.durationSeconds, 0) / 3600,
          billable: taskEntries.filter((e) => e.billable).reduce((s, e) => s + e.durationSeconds, 0) / 3600,
          amount: revenueFor(taskEntries, project, projectRates, memberRates),
          cost: costFor(taskEntries, memberRates),
          profit: revenueFor(taskEntries, project, projectRates, memberRates) - costFor(taskEntries, memberRates),
        });
      }
    } else {
      for (const p of projects.filter((p) => !p.archived)) {
        const projectEntries = entries.filter((e) => e.projectId === p.id);
        const key = group === "clients" ? (p.clientId ?? "internal") : p.id;
        const label = group === "clients" ? (p.clientId ? p.clientId : "Internal") : p.name;
        const revenue = revenueFor(projectEntries, p, projectRates, memberRates);
        const cost = costFor(projectEntries, memberRates);
        const b = buckets.get(key) ?? { label, tracked: 0, billable: 0, amount: 0, cost: 0, profit: 0 };
        b.tracked += projectEntries.reduce((s, e) => s + e.durationSeconds, 0) / 3600;
        b.billable += projectEntries.filter((e) => e.billable).reduce((s, e) => s + e.durationSeconds, 0) / 3600;
        b.amount += revenue;
        b.cost += cost;
        b.profit += revenue - cost;
        buckets.set(key, b);
      }
    }
    return [...buckets.values()]
      .sort((a, b) => b[metricKey(metric)] - a[metricKey(metric)])
      .slice(0, 8);
  }, [entries, projects, projectRates, memberRates, group, metric]);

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
      {isLoading ? (
        <div className="p-6 text-center text-[13px] text-muted-foreground">Loading metrics…</div>
      ) : isError ? (
        <EmptyState title="Couldn't load project metrics" description="Try refreshing the page." />
      ) : rows.length === 0 ? (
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
  const currency = "USD";
  const [group, setGroup] = useState<"members" | "teams">("members");
  const { isLoading, isError, entries, members, projectRates, memberRates } = useFinancialsData();

  const days = Array.from({ length: 7 }, (_, i) => isoDate(addDays(weekStart, i)));
  const weekEntries = entries.filter((e) => days.includes(e.entryDate));

  const memberRows = useMemo(() => {
    return members.map((m: TeamMemberInfo) => {
      const mine = weekEntries.filter((e) => e.membershipId === m.membershipId);
      const tracked = mine.reduce((s, e) => s + e.durationSeconds, 0) / 3600;
      const billable = mine.filter((e) => e.billable).reduce((s, e) => s + e.durationSeconds, 0) / 3600;
      const revenue = revenueFor(mine, undefined, projectRates, memberRates);
      const cost = costFor(mine, memberRates);
      const capacity = m.capacityMinutes ? m.capacityMinutes / 60 : 0;
      return {
        label: m.name,
        tracked,
        billable,
        pct: capacity ? (tracked / capacity) * 100 : 0,
        cost,
        revenue,
        profit: revenue - cost,
      };
    });
  }, [members, weekEntries, projectRates, memberRates]);

  const teamRows = useMemo(() => {
    const byTeam = new Map<string, TeamMemberInfo[]>();
    for (const m of members) {
      for (const t of m.teams.length ? m.teams : [{ id: "none", name: "No team" }]) {
        (byTeam.get(t.id) ?? byTeam.set(t.id, []).get(t.id)!).push(m);
      }
    }
    const teamNames = new Map<string, string>();
    for (const m of members) for (const t of m.teams) teamNames.set(t.id, t.name);
    return [...byTeam.entries()].map(([id, groupMembers]) => {
      const memberIds = new Set(groupMembers.map((m) => m.membershipId));
      const mine = weekEntries.filter((e) => memberIds.has(e.membershipId));
      const tracked = mine.reduce((s, e) => s + e.durationSeconds, 0) / 3600;
      const billable = mine.filter((e) => e.billable).reduce((s, e) => s + e.durationSeconds, 0) / 3600;
      const revenue = revenueFor(mine, undefined, projectRates, memberRates);
      const cost = costFor(mine, memberRates);
      const capacity = groupMembers.reduce((s, m) => s + (m.capacityMinutes ?? 0), 0) / 60;
      return {
        label: id === "none" ? "No team" : (teamNames.get(id) ?? "Unknown team"),
        tracked,
        billable,
        pct: capacity ? (tracked / capacity) * 100 : 0,
        cost,
        revenue,
        profit: revenue - cost,
      };
    });
  }, [members, weekEntries, projectRates, memberRates]);

  const rows = group === "members" ? memberRows : teamRows;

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
            <SelectItem value="teams">Teams</SelectItem>
          </SelectContent>
        </Select>
      }
    >
      {isLoading ? (
        <div className="p-6 text-center text-[13px] text-muted-foreground">Loading team metrics…</div>
      ) : isError ? (
        <EmptyState title="Couldn't load team metrics" description="Try refreshing the page." />
      ) : rows.length === 0 ? (
        <EmptyState title="No team data yet" />
      ) : (
        <table className="w-full min-w-[520px] text-[13px]">
          <thead>
            <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
              <th className="data-cell text-left font-medium">{group === "members" ? "Member" : "Team"}</th>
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
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ *
 * Expenses (read-only)
 * ------------------------------------------------------------------ */

function ExpensesSection() {
  const identity = useIdentity();
  const { settings } = useWorkspaceSettings();
  const currency = "USD";
  const [group, setGroup] = useState<"category" | "project" | "member">("category");
  const organizationId = identity.organizationId;
  const workspaceId = identity.workspaceId;

  const expensesQuery = useQuery({
    queryKey: ["dashboard-expenses", organizationId, workspaceId],
    queryFn: () => fetchExpenses({ organizationId: organizationId!, workspaceId: workspaceId! }),
    enabled: !!organizationId && !!workspaceId && settings.apps.expenses,
  });
  const categoriesQuery = useQuery({
    queryKey: ["dashboard-expense-categories", organizationId, workspaceId],
    queryFn: () => fetchExpenseCategories({ organizationId: organizationId!, workspaceId: workspaceId! }),
    enabled: !!organizationId && !!workspaceId && settings.apps.expenses,
  });
  const projectsQuery = useQuery({
    queryKey: ["dashboard-expense-projects", workspaceId],
    queryFn: () => fetchWorkspaceProjects(workspaceId!),
    enabled: !!workspaceId && settings.apps.expenses,
  });
  const membersQuery = useQuery({
    queryKey: ["workspace-members", workspaceId, organizationId],
    queryFn: () => fetchWorkspaceMembers(workspaceId!, organizationId!),
    enabled: !!workspaceId && !!organizationId && settings.apps.expenses,
  });

  if (!settings.apps.expenses) return null;

  const isLoading =
    expensesQuery.isLoading || categoriesQuery.isLoading || projectsQuery.isLoading || membersQuery.isLoading;
  const isError = expensesQuery.isError || categoriesQuery.isError || projectsQuery.isError || membersQuery.isError;

  const categories = categoriesQuery.data ?? [];
  const projects = projectsQuery.data ?? [];
  const members = membersQuery.data ?? [];
  const expenses = expensesQuery.data ?? [];

  const buckets = new Map<string, number>();
  for (const e of expenses) {
    const key =
      group === "category"
        ? (categories.find((c) => c.id === e.categoryId)?.name ?? "Other")
        : group === "project"
          ? (projects.find((p) => p.id === e.projectId)?.name ?? "No project")
          : (members.find((m) => m.membershipId === e.memberId)?.name ?? "Unassigned");
    buckets.set(key, (buckets.get(key) ?? 0) + e.amount);
  }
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
      {isLoading ? (
        <div className="p-6 text-center text-[13px] text-muted-foreground">Loading expenses…</div>
      ) : isError ? (
        <EmptyState title="Couldn't load expenses" description="Try refreshing the page." />
      ) : rows.length === 0 ? (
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
