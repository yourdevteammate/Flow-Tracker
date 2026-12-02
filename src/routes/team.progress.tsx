import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState, PageHeader, Panel, StatusBadge } from "@/components/app/common";
import { useIdentity } from "@/components/app/workspace";
import { usePermissions } from "@/lib/permissions/use-permissions";
import { fetchWorkspaceMembers } from "@/lib/team-time/api";
import { toISODate } from "@/lib/time/api";
import {
  completionRate,
  fetchMemberProjectStatus,
  fetchMonthlyHours,
  fetchTeamProgress,
  onTimeRate,
  PERSON_PROJECT_STATUS_LABEL,
  ratio,
  sumProgress,
  type MemberProjectRow,
  type MonthlyHoursRow,
  type PersonProjectStatus,
  type TeamProgressRow,
} from "@/lib/people/progress";

export const Route = createFileRoute("/team/progress")({
  head: () => ({ meta: [{ title: "People progress · Flowtracker" }] }),
  component: PeopleProgressPage,
});

const STATUSES: PersonProjectStatus[] = ["in_progress", "upcoming", "finished"];
const TONE: Record<PersonProjectStatus, "success" | "primary" | "neutral"> = {
  in_progress: "primary",
  upcoming: "neutral",
  finished: "success",
};

function monthStart(d: Date) {
  return toISODate(new Date(d.getFullYear(), d.getMonth(), 1));
}
function shiftMonth(iso: string, by: number) {
  const [y, m] = iso.split("-").map(Number);
  return monthStart(new Date(y!, m! - 1 + by, 1));
}
function monthLabel(iso: string, short = false) {
  const [y, m] = iso.split("-").map(Number);
  return new Date(y!, m! - 1, 1).toLocaleDateString(undefined, short ? { month: "short" } : { month: "long", year: "numeric" });
}
const h = (n: number) => `${n.toFixed(1)}h`;

function PeopleProgressPage() {
  const identity = useIdentity();
  const perms = usePermissions();
  const workspaceId = identity.workspaceId;
  const orgId = identity.organizationId;
  const isTeam = perms.canSeeOthersTime;
  const thisMonth = monthStart(new Date());
  const [month, setMonth] = useState(thisMonth);

  const membersQ = useQuery({
    queryKey: ["progress-members", workspaceId, orgId],
    queryFn: () => fetchWorkspaceMembers(workspaceId!, orgId!),
    enabled: Boolean(workspaceId && orgId && isTeam),
  });
  const projectsQ = useQuery({
    queryKey: ["progress-projects", workspaceId],
    queryFn: () => fetchMemberProjectStatus(workspaceId!),
    enabled: Boolean(workspaceId),
  });
  const hoursQ = useQuery({
    queryKey: ["progress-hours", workspaceId, month],
    queryFn: () => fetchMonthlyHours(workspaceId!, month),
    enabled: Boolean(workspaceId),
  });
  const metricsQ = useQuery({
    queryKey: ["progress-metrics", workspaceId, month],
    queryFn: () => fetchTeamProgress(workspaceId!, month),
    enabled: Boolean(workspaceId),
  });

  const names = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of membersQ.data ?? []) m.set(p.membershipId, p.name);
    if (identity.membershipId) m.set(identity.membershipId, identity.name);
    return m;
  }, [membersQ.data, identity.membershipId, identity.name]);

  const memberIds = useMemo(() => {
    const ids = new Set<string>((metricsQ.data ?? []).map((r) => r.membershipId));
    return [...ids].sort((a, b) => (names.get(a) ?? "").localeCompare(names.get(b) ?? ""));
  }, [metricsQ.data, names]);

  const loading = projectsQ.isLoading || hoursQ.isLoading || metricsQ.isLoading;
  const error = projectsQ.error || hoursQ.error || metricsQ.error;

  return (
    <div>
      <PageHeader
        title={isTeam ? "People progress" : "My progress"}
        subtitle={
          isTeam
            ? "Each person's projects, monthly hours and progress for the selected month."
            : "Your projects, monthly hours and progress for the selected month."
        }
        actions={
          <div className="flex items-center gap-1">
            <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <span className="min-w-[130px] text-center text-sm font-medium">{monthLabel(month)}</span>
            <Button
              variant="outline"
              size="icon"
              aria-label="Next month"
              disabled={month >= thisMonth}
              onClick={() => setMonth(shiftMonth(month, 1))}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        }
      />
      <div className="space-y-4 p-4">
        {error ? (
          <Panel>
            <EmptyState title="Couldn't load progress" description="Refresh the page to try again." />
          </Panel>
        ) : loading ? (
          <div className="space-y-4">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-40 w-full" />
            ))}
          </div>
        ) : memberIds.length === 0 ? (
          <Panel>
            <EmptyState title="No people in this workspace yet" description="Invite people and give them access to this workspace to see their progress." />
          </Panel>
        ) : (
          <>
            {isTeam ? (
              <TeamTotals rows={metricsQ.data ?? []} hours={hoursQ.data ?? []} month={month} current={month === thisMonth} />
            ) : null}
            {memberIds.map((id) => (
              <MemberCard
                key={id}
                name={names.get(id) ?? "Member"}
                month={month}
                current={month === thisMonth}
                metrics={(metricsQ.data ?? []).find((r) => r.membershipId === id)!}
                hours={(hoursQ.data ?? []).filter((r) => r.membershipId === id)}
                projects={(projectsQ.data ?? []).filter((r) => r.membershipId === id)}
              />
            ))}
          </>
        )}
      </div>
    </div>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="min-w-0 rounded-md border border-border px-3 py-2">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="num text-[17px] font-semibold">{value}</div>
      <div className="truncate text-[11px] text-muted-foreground" title={hint}>{hint}</div>
    </div>
  );
}

function MetricsRow({ m, hours, month, current }: { m: TeamProgressRow; hours: MonthlyHoursRow | undefined; month: string; current: boolean }) {
  const total = hours?.totalHours ?? 0;
  const billable = hours?.billableHours ?? 0;
  const planned = ratio(m.trackedHours, m.plannedHours);
  const comp = completionRate(m);
  const onTime = onTimeRate(m);
  return (
    <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
      <Metric
        label={current ? "Month to date" : monthLabel(month)}
        value={h(total)}
        hint={total === 0 ? "No time logged this month" : `${h(billable)} billable · ${h(total - billable)} non-billable`}
      />
      <Metric
        label="Tracked vs planned"
        value={planned === null ? "—" : `${planned}%`}
        hint={m.plannedHours === 0 ? "No planner hours this month" : `${h(m.trackedHours)} of ${h(m.plannedHours)} planned`}
      />
      <Metric
        label="Task completion"
        value={comp === null ? "—" : `${comp}%`}
        hint={comp === null ? "No tasks completed or due this month" : `${m.completedTasks} done · ${m.openDueTasks} still open and due`}
      />
      <Metric
        label="On-time completion"
        value={onTime === null ? "—" : `${onTime}%`}
        hint={onTime === null ? "No completed tasks with due dates" : `${m.onTimeTasks} of ${m.completedWithDue} on or before due date`}
      />
    </div>
  );
}

function TeamTotals({ rows, hours, month, current }: { rows: TeamProgressRow[]; hours: MonthlyHoursRow[]; month: string; current: boolean }) {
  const inMonth = hours.filter((r) => r.month === month);
  const agg: MonthlyHoursRow = {
    membershipId: "team",
    month,
    totalHours: inMonth.reduce((a, r) => a + r.totalHours, 0),
    billableHours: inMonth.reduce((a, r) => a + r.billableHours, 0),
  };
  return (
    <Panel title={`Team total · ${rows.length} people`}>
      <MetricsRow m={sumProgress(rows)} hours={agg} month={month} current={current} />
    </Panel>
  );
}

function MemberCard({
  name,
  month,
  current,
  metrics,
  hours,
  projects,
}: {
  name: string;
  month: string;
  current: boolean;
  metrics: TeamProgressRow;
  hours: MonthlyHoursRow[];
  projects: MemberProjectRow[];
}) {
  const trend = [...hours].sort((a, b) => a.month.localeCompare(b.month));
  const max = Math.max(1, ...trend.map((t) => t.totalHours));
  return (
    <Panel title={name}>
      <div className="space-y-4">
        <MetricsRow m={metrics} hours={hours.find((r) => r.month === month)} month={month} current={current} />
        <div>
          <div className="mb-1 text-[11px] text-muted-foreground">Last 6 months</div>
          <div className="flex h-16 items-end gap-2">
            {trend.map((t) => (
              <div key={t.month} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`${monthLabel(t.month)}: ${h(t.totalHours)} (${h(t.billableHours)} billable)`}>
                <div className="flex w-full flex-1 items-end">
                  <div
                    className={t.month === month ? "w-full rounded-sm bg-primary" : "w-full rounded-sm bg-primary/30"}
                    style={{ height: `${Math.max(2, (t.totalHours / max) * 100)}%` }}
                  />
                </div>
                <span className="text-[10px] text-muted-foreground">{monthLabel(t.month, true)}</span>
              </div>
            ))}
          </div>
        </div>
        {projects.length === 0 ? (
          <EmptyState title="Not on any projects yet" description="Projects appear here once this person has assigned tasks, logged time or planner bookings." />
        ) : (
          <div className="grid gap-3 md:grid-cols-3">
            {STATUSES.map((s) => {
              const list = projects.filter((p) => p.status === s);
              return (
                <div key={s} className="min-w-0">
                  <div className="mb-1 flex items-center gap-2">
                    <StatusBadge tone={TONE[s]}>{PERSON_PROJECT_STATUS_LABEL[s]}</StatusBadge>
                    <span className="text-[11px] text-muted-foreground">{list.length}</span>
                  </div>
                  {list.length === 0 ? (
                    <p className="text-[12px] text-muted-foreground">None</p>
                  ) : (
                    <ul className="space-y-0.5">
                      {list.map((p) => (
                        <li key={p.projectId}>
                          <Link
                            to="/projects/$id"
                            params={{ id: p.projectId }}
                            className="block truncate text-[13px] hover:underline"
                            title={`${p.openTasks} open · ${p.doneTasks} done · ${h(p.hours)} logged`}
                          >
                            {p.projectName}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Panel>
  );
}
