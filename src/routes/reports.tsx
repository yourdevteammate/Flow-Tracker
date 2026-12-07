import { Fragment, useEffect, useMemo, useState } from "react";
import { FiltersMenu } from "@/components/app/filters-menu";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { EmptyState, KeyValue, PageHeader, Panel, StatusBadge } from "@/components/app/common";
import { RequirePermission } from "@/components/app/permission";
import { useOrganization } from "@/lib/auth/organization-context";
import { useIdentity } from "@/components/app/workspace";
import { usePermissions } from "@/lib/permissions";
import { formatDuration } from "@/lib/format";
import { addDaysISO, toISODate, weekStartISO } from "@/lib/time/api";
import {
  fetchWorkspaceMembers,
  fetchWorkspaceProjects,
  fetchWorkspaceTimers,
} from "@/lib/team-time/api";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  csvGroups,
  csvMonthMatrix,
  fetchReportHours,
  groupHours,
  hours2,
  monthMatrix,
  sumHours,
  yearMonths,
  type HoursGroup,
} from "@/lib/reports/hours";
import {
  csvTaskStatus,
  csvUtilization,
  downloadCsv,
  fetchProjectMeta,
  fetchReportEntries,
  fetchTaskStatusRows,
  fetchWorkspaceClients,
  summarizeTaskStatus,
  utilizationByWeek,
} from "@/lib/reports/api";

export const Route = createFileRoute("/reports")({
  head: () => ({
    meta: [
      { title: "Reports — time, teams and utilization | Flowtracker" },
      {
        name: "description",
        content:
          "On-demand analytics over tracked time: hours by project, member, team and client, task status and utilization.",
      },
      { property: "og:title", content: "Reports — time, teams and utilization | Flowtracker" },
      {
        property: "og:description",
        content: "Read-only analytics calculated live from your tracked time entries.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ReportsRoute,
});

function ReportsRoute() {
  return (
    <RequirePermission capability="reports.view">
      <ReportsPage />
    </RequirePermission>
  );
}

const monthStartISO = () => {
  const d = new Date();
  return toISODate(new Date(d.getFullYear(), d.getMonth(), 1));
};
const todayISO = () => toISODate(new Date());

const TASK_STATUSES = ["todo", "in_progress", "blocked", "completed", "cancelled"];
const TASK_PRIORITIES = ["low", "normal", "high", "urgent"];

function ReportsPage() {
  const { activeOrganization, activeWorkspace } = useOrganization();
  const perms = usePermissions();
  const identity = useIdentity();
  const orgId = activeOrganization?.id ?? null;
  const workspaceId = activeWorkspace?.id ?? null;
  const weekStart = (activeWorkspace?.week_start ?? 1) as number;

  /** Without team visibility the whole page is a personal report. */
  const teamView = perms.has("reports.view_team") && perms.canViewTeamTime;
  const myMembershipId = identity.membershipId;

  const [from, setFrom] = useState(monthStartISO);
  const [to, setTo] = useState(todayISO);
  const [projectId, setProjectId] = useState<string>("all");
  const [clientId, setClientId] = useState<string>("all");
  const [projectType, setProjectType] = useState<"all" | "client" | "internal">("all");
  const [approvedOnly, setApprovedOnly] = useState(false);
  const [memberId, setMemberId] = useState<string>("all");
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [monthlyRows, setMonthlyRows] = useState<"client" | "member">("client");

  useEffect(() => {
    setProjectId("all");
    setClientId("all");
    setMemberId("all");
  }, [orgId, workspaceId]);

  const baseKey = ["reports", orgId, workspaceId] as const;

  const membersQuery = useQuery({
    queryKey: [...baseKey, "members"],
    queryFn: () => fetchWorkspaceMembers(workspaceId!, orgId!),
    enabled: !!workspaceId && !!orgId,
  });
  const projectsQuery = useQuery({
    queryKey: [...baseKey, "projects"],
    queryFn: () => fetchWorkspaceProjects(workspaceId!),
    enabled: !!workspaceId,
  });
  const projectMetaQuery = useQuery({
    queryKey: [...baseKey, "project-meta"],
    queryFn: () => fetchProjectMeta(workspaceId!),
    enabled: !!workspaceId,
  });
  const clientsQuery = useQuery({
    queryKey: [...baseKey, "clients"],
    queryFn: () => fetchWorkspaceClients(workspaceId!),
    enabled: !!workspaceId,
  });
  const timersQuery = useQuery({
    queryKey: [...baseKey, "timers"],
    queryFn: () => fetchWorkspaceTimers(workspaceId!),
    enabled: !!workspaceId,
    refetchInterval: 60_000,
  });
  const tasksQuery = useQuery({
    queryKey: [...baseKey, "task-status", projectId],
    queryFn: () => fetchTaskStatusRows(workspaceId!, projectId),
    enabled: !!workspaceId,
  });

  // Members/guests are pinned to their own membership; managers/admins may pick.
  // Never fall back to "all" for a personal view — that would show other people.
  const effectiveMember = teamView ? memberId : myMembershipId;

  const entriesQuery = useQuery({
    queryKey: [...baseKey, "entries", from, to, projectId, effectiveMember],
    queryFn: () =>
      fetchReportEntries({
        workspaceId: workspaceId!,
        fromDate: from,
        toDate: to,
        projectId,
        membershipId: effectiveMember!,
      }),
    enabled: !!workspaceId && from <= to && (teamView || !!effectiveMember),
  });

  const hoursFilters = {
    clientId,
    membershipId: effectiveMember ?? "all",
    projectId,
    projectType,
    approvedOnly,
  };
  const hoursQuery = useQuery({
    queryKey: [...baseKey, "hours", from, to, hoursFilters],
    queryFn: () => fetchReportHours({ workspaceId: workspaceId!, from, to, ...hoursFilters }),
    enabled: !!workspaceId && from <= to && (teamView || !!effectiveMember),
  });
  const yearQuery = useQuery({
    queryKey: [...baseKey, "hours-year", year, hoursFilters],
    queryFn: () =>
      fetchReportHours({ workspaceId: workspaceId!, from: `${year}-01-01`, to: `${year}-12-31`, ...hoursFilters }),
    enabled: !!workspaceId && (teamView || !!effectiveMember),
  });
  const cells = hoursQuery.data ?? [];
  const byClient = useMemo(() => groupHours(cells, "client", "project"), [cells]);
  const byMember = useMemo(() => groupHours(cells, "member", "project"), [cells]);
  const monthRows = useMemo(
    () => monthMatrix(yearQuery.data ?? [], year, monthlyRows),
    [yearQuery.data, year, monthlyRows],
  );
  const hoursTotal = sumHours(cells);

  const projectMeta = projectMetaQuery.data ?? [];
  const clients = clientsQuery.data ?? [];
  const members = membersQuery.data ?? [];
  const timers = timersQuery.data ?? [];

  const memberNames = useMemo(
    () => new Map(members.map((m) => [m.membershipId, m.name])),
    [members],
  );

  const entries = entriesQuery.data ?? [];
  const taskSummary = useMemo(
    () => summarizeTaskStatus(tasksQuery.data ?? [], projectMeta),
    [tasksQuery.data, projectMeta],
  );
  const utilization = useMemo(
    () =>
      utilizationByWeek(
        entries,
        (teamView ? members : members.filter((m) => m.membershipId === myMembershipId)).map(
          (m) => ({
            membershipId: m.membershipId,
            name: m.name,
            capacityMinutes: m.capacityMinutes,
          }),
        ),
        (iso) => weekStartISO(iso, weekStart),
      ),
    [entries, members, teamView, myMembershipId, weekStart],
  );

  const runningFor = new Set(timers.map((t) => t.membershipId));
  const loading = entriesQuery.isLoading || projectMetaQuery.isLoading;
  const hoursLoading = hoursQuery.isLoading;


  return (
    <div>
      <PageHeader
        title={teamView ? "Reports" : "My reports"}
      />

      <div className="space-y-3 p-4">
        <div className="flex justify-end">
        <FiltersMenu
          activeCount={Number(clientId !== "all") + Number(projectId !== "all") + Number(projectType !== "all") + Number(teamView && memberId !== "all") + Number(approvedOnly)}
        >
          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">From</Label>
            <Input type="date" className="h-8" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">To</Label>
            <Input type="date" className="h-8" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <FilterSelect
            label="Client"
            value={clientId}
            onChange={setClientId}
            allLabel="All clients"
            options={clients}
          />
          <FilterSelect
            label="Project"
            value={projectId}
            onChange={setProjectId}
            allLabel="All projects"
            options={(projectsQuery.data ?? []).map((p) => ({ id: p.id, name: p.name }))}
          />
          <FilterSelect
            label="Project type"
            value={projectType}
            onChange={(v) => setProjectType(v as "all" | "client" | "internal")}
            allLabel="Client and internal"
            options={[
              { id: "client", name: "Client" },
              { id: "internal", name: "Internal" },
            ]}
          />
          {teamView ? (
            <FilterSelect
              label="Member"
              value={memberId}
              onChange={setMemberId}
              allLabel="Everyone"
              options={members.map((m) => ({ id: m.membershipId, name: m.name }))}
            />
          ) : (
            <div className="space-y-1.5">
              <Label className="text-[11px] text-muted-foreground">Member</Label>
              <div className="flex h-8 items-center rounded-md border border-border px-2 text-xs text-muted-foreground">
                Only you
              </div>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="approved-only" className="text-[11px] text-muted-foreground">
              Approved time only
            </Label>
            <div className="flex h-8 items-center">
              <Switch id="approved-only" checked={approvedOnly} onCheckedChange={setApprovedOnly} />
            </div>
          </div>
        </FiltersMenu>
        </div>

        <Panel bodyClassName="flex flex-wrap items-center gap-6 p-3">
          <KeyValue label="Tracked" value={`${hours2(hoursTotal.totalSeconds)}h`} />
          <KeyValue label="Billable" value={`${hours2(hoursTotal.billableSeconds)}h`} />
          <KeyValue label="Entries" value={String(cells.reduce((a, c) => a + c.entryCount, 0))} />
          {teamView ? <KeyValue label="People" value={String(byMember.length)} /> : null}
          {runningFor.size > 0 ? (
            <StatusBadge tone="primary">
              {runningFor.size} timer{runningFor.size === 1 ? "" : "s"} in progress — not counted until stopped
            </StatusBadge>
          ) : null}
        </Panel>

        {from > to ? (
          <Panel bodyClassName="p-0">
            <EmptyState
              title="Invalid date range"
              description="The start date must be on or before the end date."
            />
          </Panel>
        ) : (
          <Tabs defaultValue="client">
            <TabsList>
              <TabsTrigger value="client">By client</TabsTrigger>
              <TabsTrigger value="member">By member</TabsTrigger>
              <TabsTrigger value="monthly">Monthly</TabsTrigger>
              <TabsTrigger value="billable">Billable</TabsTrigger>
              <TabsTrigger value="tasks">Task status</TabsTrigger>
              <TabsTrigger value="utilization">Utilization</TabsTrigger>
            </TabsList>

            <TabsContent value="client" className="mt-3">
              <BreakdownPanel
                title="Hours by client"
                label="Client / project"
                groups={byClient}
                loading={hoursLoading}
                error={hoursQuery.isError}
                onExport={() => downloadCsv(`hours-by-client-${from}-${to}.csv`, csvGroups("Client", "Project", byClient))}
              />
            </TabsContent>

            <TabsContent value="member" className="mt-3">
              <BreakdownPanel
                title={teamView ? "Hours by member" : "My hours"}
                label="Member / project"
                groups={byMember}
                loading={hoursLoading}
                error={hoursQuery.isError}
                onExport={() => downloadCsv(`hours-by-member-${from}-${to}.csv`, csvGroups("Member", "Project", byMember))}
              />
            </TabsContent>

            <TabsContent value="monthly" className="mt-3">
              <Panel
                title={`Monthly hours · ${year}`}
                actions={
                  <div className="flex items-center gap-2">
                    <FiltersMenu>
                    <Select value={monthlyRows} onValueChange={(v) => setMonthlyRows(v as "client" | "member")}>
                      <SelectTrigger className="h-7 w-[130px] text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="client">By client</SelectItem>
                        {teamView ? <SelectItem value="member">By member</SelectItem> : null}
                      </SelectContent>
                    </Select>
                    <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
                      <SelectTrigger className="h-7 w-[90px] text-xs" aria-label="Year">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - i).map((y) => (
                          <SelectItem key={y} value={String(y)}>
                            {y}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    </FiltersMenu>
                    <ExportButton
                      disabled={!monthRows.length}
                      onClick={() =>
                        downloadCsv(
                          `monthly-hours-${monthlyRows}-${year}.csv`,
                          csvMonthMatrix(monthlyRows === "client" ? "Client" : "Member", year, monthRows),
                        )
                      }
                    />
                  </div>
                }
                bodyClassName="p-0"
              >
                {yearQuery.isLoading ? (
                  <Loading />
                ) : yearQuery.isError ? (
                  <LoadError />
                ) : monthRows.length === 0 ? (
                  <NoData description={`No time logged for these filters in ${year}. The date range above doesn't apply here — pick another year or clear filters.`} />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <thead>
                        <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                          <th className="data-cell text-left font-medium">{monthlyRows === "client" ? "Client" : "Member"}</th>
                          {yearMonths(year).map((m) => (
                            <th key={m} className="data-cell text-right font-medium">
                              {new Date(year, Number(m.slice(5, 7)) - 1, 1).toLocaleDateString(undefined, { month: "short" })}
                            </th>
                          ))}
                          <th className="data-cell text-right font-medium">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {monthRows.map((r) => (
                          <tr key={r.key} className="border-b border-border">
                            <td className="data-cell whitespace-nowrap">{r.name}</td>
                            {r.months.map((v, i) => (
                              <td key={i} className="data-cell num text-right text-muted-foreground">
                                {v ? hours2(v) : "—"}
                              </td>
                            ))}
                            <td className="data-cell num text-right font-medium">{hours2(r.totalSeconds)}</td>
                          </tr>
                        ))}
                        <tr className="font-medium">
                          <td className="data-cell">Total</td>
                          {yearMonths(year).map((m, i) => (
                            <td key={m} className="data-cell num text-right">
                              {hours2(monthRows.reduce((a, r) => a + r.months[i]!, 0))}
                            </td>
                          ))}
                          <td className="data-cell num text-right">
                            {hours2(monthRows.reduce((a, r) => a + r.totalSeconds, 0))}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
            </TabsContent>

            <TabsContent value="billable" className="mt-3 space-y-3">
              <Panel bodyClassName="flex flex-wrap items-center gap-6 p-3">
                <KeyValue label="Billable" value={`${hours2(hoursTotal.billableSeconds)}h`} />
                <KeyValue
                  label="Non-billable"
                  value={`${hours2(hoursTotal.totalSeconds - hoursTotal.billableSeconds)}h`}
                />
                <KeyValue
                  label="% billable"
                  value={
                    hoursTotal.totalSeconds
                      ? `${Math.round((hoursTotal.billableSeconds / hoursTotal.totalSeconds) * 100)}%`
                      : "—"
                  }
                />
              </Panel>
              <div className="grid gap-3 lg:grid-cols-2">
                <BreakdownPanel
                  title="Billable split by client"
                  label="Client"
                  groups={byClient.map((g) => ({ ...g, children: [] }))}
                  loading={hoursLoading}
                  error={hoursQuery.isError}
                  onExport={() =>
                    downloadCsv(`billable-by-client-${from}-${to}.csv`, csvGroups("Client", "Project", byClient))
                  }
                />
                <BreakdownPanel
                  title="Billable split by member"
                  label="Member"
                  groups={byMember.map((g) => ({ ...g, children: [] }))}
                  loading={hoursLoading}
                  error={hoursQuery.isError}
                  onExport={() =>
                    downloadCsv(`billable-by-member-${from}-${to}.csv`, csvGroups("Member", "Project", byMember))
                  }
                />
              </div>
            </TabsContent>

            <TabsContent value="tasks" className="mt-3">
              <Panel
                title="Task status overview"
                actions={
                  <ExportButton
                    disabled={!taskSummary.length}
                    onClick={() =>
                      downloadCsv(
                        "task-status.csv",
                        csvTaskStatus(taskSummary, TASK_STATUSES, TASK_PRIORITIES),
                      )
                    }
                  />
                }
                bodyClassName="p-0"
              >
                {tasksQuery.isLoading ? (
                  <Loading />
                ) : taskSummary.length === 0 ? (
                  <NoData description="No tasks are visible to you in this workspace." />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] text-[13px]">
                      <thead>
                        <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                          <th className="data-cell text-left font-medium">Project</th>
                          <th className="data-cell text-right font-medium">Tasks</th>
                          {TASK_STATUSES.map((s) => (
                            <th key={s} className="data-cell text-right font-medium">
                              {s.replace("_", " ")}
                            </th>
                          ))}
                          {TASK_PRIORITIES.map((p) => (
                            <th key={p} className="data-cell text-right font-medium">
                              {p}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {taskSummary.map((r) => (
                          <tr key={r.projectId} className="border-b border-border last:border-0">
                            <td className="data-cell">
                              {r.projectName}
                              {r.archived ? (
                                <span className="ml-2">
                                  <StatusBadge tone="neutral">Archived</StatusBadge>
                                </span>
                              ) : null}
                            </td>
                            <td className="data-cell num text-right font-medium">{r.total}</td>
                            {TASK_STATUSES.map((s) => (
                              <td key={s} className="data-cell num text-right text-muted-foreground">
                                {r.byStatus[s] ?? 0}
                              </td>
                            ))}
                            {TASK_PRIORITIES.map((p) => (
                              <td key={p} className="data-cell num text-right text-muted-foreground">
                                {r.byPriority[p] ?? 0}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
            </TabsContent>

            <TabsContent value="utilization" className="mt-3">
              <Panel
                title="Utilization — tracked vs capacity"
                actions={
                  <ExportButton
                    disabled={!utilization.length}
                    onClick={() => downloadCsv("utilization.csv", csvUtilization(utilization))}
                  />
                }
                bodyClassName="p-0"
              >
                {loading ? (
                  <Loading />
                ) : utilization.length === 0 ? (
                  <NoData />
                ) : (
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                        <th className="data-cell text-left font-medium">Member</th>
                        <th className="data-cell text-left font-medium">Week of</th>
                        <th className="data-cell text-right font-medium">Tracked</th>
                        <th className="data-cell text-right font-medium">Capacity</th>
                        <th className="data-cell text-right font-medium">Utilization</th>
                      </tr>
                    </thead>
                    <tbody>
                      {utilization.map((r) => (
                        <tr
                          key={`${r.membershipId}-${r.weekStart}`}
                          className="border-b border-border last:border-0"
                        >
                          <td className="data-cell">{r.name}</td>
                          <td className="data-cell text-muted-foreground">{r.weekStart}</td>
                          <td className="data-cell num text-right">
                            {formatDuration(r.trackedSeconds)}
                          </td>
                          <td className="data-cell num text-right text-muted-foreground">
                            {r.capacitySeconds === null ? "—" : formatDuration(r.capacitySeconds)}
                          </td>
                          <td className="data-cell num text-right font-medium">
                            {r.ratio === null ? "—" : `${Math.round(r.ratio * 100)}%`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Panel>
            </TabsContent>
          </Tabs>
        )}
      </div>
    </div>
  );
}

function ExportButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={onClick} disabled={disabled}>
      <Download className="mr-1 h-3.5 w-3.5" />
      CSV
    </Button>
  );
}

function Loading() {
  return (
    <div className="space-y-2 p-3">
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-7 w-full" />
      ))}
    </div>
  );
}

function NoData({ description }: { description?: string }) {
  return (
    <EmptyState
      title="No data in this range"
      description={description ?? "Widen the dates or clear the filters."}
    />
  );
}

function LoadError() {
  return <EmptyState title="Couldn't load this report" description="Refresh the page to try again." />;
}

function BreakdownPanel({
  title,
  label,
  groups,
  loading,
  error,
  onExport,
}: {
  title: string;
  label: string;
  groups: HoursGroup[];
  loading: boolean;
  error: boolean;
  onExport: () => void;
}) {
  const t = sumHours(groups);
  const cells = (g: { totalSeconds: number; billableSeconds: number }, strong?: boolean) => (
    <>
      <td className={`data-cell num text-right ${strong ? "font-medium" : "text-muted-foreground"}`}>{hours2(g.totalSeconds)}</td>
      <td className="data-cell num text-right text-muted-foreground">{hours2(g.billableSeconds)}</td>
      <td className="data-cell num text-right text-muted-foreground">{hours2(g.totalSeconds - g.billableSeconds)}</td>
    </>
  );
  return (
    <Panel title={title} actions={<ExportButton disabled={!groups.length} onClick={onExport} />} bodyClassName="p-0">
      {loading ? (
        <Loading />
      ) : error ? (
        <LoadError />
      ) : groups.length === 0 ? (
        <NoData />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                <th className="data-cell text-left font-medium">{label}</th>
                <th className="data-cell text-right font-medium">Hours</th>
                <th className="data-cell text-right font-medium">Billable</th>
                <th className="data-cell text-right font-medium">Non-billable</th>
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => (
                <Fragment key={g.key}>
                  <tr className="border-b border-border">
                    <td className="data-cell font-medium">{g.name}</td>
                    {cells(g, true)}
                  </tr>
                  {g.children.map((c) => (
                    <tr key={`${g.key}-${c.key}`} className="border-b border-border">
                      <td className="data-cell pl-8 text-muted-foreground">{c.name}</td>
                      {cells(c)}
                    </tr>
                  ))}
                </Fragment>
              ))}
              <tr className="font-medium">
                <td className="data-cell">Total</td>
                {cells(t, true)}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
  allLabel,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { id: string; name: string }[];
  allLabel: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-[11px] text-muted-foreground">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-8">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">{allLabel}</SelectItem>
          {options.map((o) => (
            <SelectItem key={o.id} value={o.id}>
              {o.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
