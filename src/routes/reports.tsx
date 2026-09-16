import { Fragment, useEffect, useMemo, useState } from "react";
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
  fetchWorkspaceTeams,
  fetchWorkspaceTimers,
} from "@/lib/team-time/api";
import {
  csvGroups,
  csvMembers,
  csvProjects,
  csvTaskStatus,
  csvUtilization,
  downloadCsv,
  fetchProjectMeta,
  fetchReportEntries,
  fetchTaskStatusRows,
  fetchWorkspaceClients,
  summarizeTaskStatus,
  totalsByClient,
  totalsByMember,
  totalsByProject,
  totalsByTeam,
  utilizationByWeek,
} from "@/lib/reports/api";

export const Route = createFileRoute("/reports")({
  head: () => ({
    meta: [
      { title: "Reports — time, teams and utilization | Chronoly" },
      {
        name: "description",
        content:
          "On-demand analytics over tracked time: hours by project, member, team and client, task status and utilization.",
      },
      { property: "og:title", content: "Reports — time, teams and utilization | Chronoly" },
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
  const [teamId, setTeamId] = useState<string>("all");
  const [memberId, setMemberId] = useState<string>("all");

  useEffect(() => {
    setProjectId("all");
    setTeamId("all");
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
  const teamsQuery = useQuery({
    queryKey: [...baseKey, "teams"],
    queryFn: () => fetchWorkspaceTeams(workspaceId!),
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

  const projectMeta = projectMetaQuery.data ?? [];
  const teams = teamsQuery.data ?? [];
  const clients = clientsQuery.data ?? [];
  const members = membersQuery.data ?? [];
  const timers = timersQuery.data ?? [];

  const memberNames = useMemo(
    () => new Map(members.map((m) => [m.membershipId, m.name])),
    [members],
  );

  // Team filter is applied here because a time entry inherits its team from the project.
  const entries = useMemo(() => {
    const all = entriesQuery.data ?? [];
    if (teamId === "all") return all;
    const teamOf = new Map(projectMeta.map((p) => [p.id, p.teamId]));
    return all.filter((e) => (e.projectId ? teamOf.get(e.projectId) : null) === teamId);
  }, [entriesQuery.data, teamId, projectMeta]);

  const days = useMemo(() => {
    const out: string[] = [];
    let d = from;
    for (let i = 0; i < 92 && d <= to; i++) {
      out.push(d);
      d = addDaysISO(d, 1);
    }
    return out;
  }, [from, to]);

  const projectRows = useMemo(() => totalsByProject(entries, projectMeta), [entries, projectMeta]);
  const memberRows = useMemo(() => totalsByMember(entries, memberNames), [entries, memberNames]);
  const teamRows = useMemo(
    () => totalsByTeam(entries, projectMeta, teams),
    [entries, projectMeta, teams],
  );
  const clientRows = useMemo(
    () => totalsByClient(entries, projectMeta, clients),
    [entries, projectMeta, clients],
  );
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

  const total = entries.reduce((a, e) => a + e.durationSeconds, 0);
  const runningFor = new Set(timers.map((t) => t.membershipId));
  const loading = entriesQuery.isLoading || projectMetaQuery.isLoading;

  const dayColumns = days.length <= 31 ? days : [];

  return (
    <div>
      <PageHeader
        title={teamView ? "Reports" : "My reports"}
        subtitle={
          teamView
            ? "Live analytics over tracked time. Nothing here is stored — every total is recalculated on read."
            : "Your own tracked time, summarised. Other people's time is not included."
        }
      />

      <div className="space-y-3 p-4">
        <Panel bodyClassName="grid gap-3 p-3 md:grid-cols-5">
          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">From</Label>
            <Input
              type="date"
              className="h-8"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px] text-muted-foreground">To</Label>
            <Input type="date" className="h-8" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <FilterSelect
            label="Project"
            value={projectId}
            onChange={setProjectId}
            allLabel="All projects"
            options={(projectsQuery.data ?? []).map((p) => ({ id: p.id, name: p.name }))}
          />
          <FilterSelect
            label="Team"
            value={teamId}
            onChange={setTeamId}
            allLabel="All teams"
            options={teams}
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
        </Panel>

        <Panel bodyClassName="flex flex-wrap items-center gap-6 p-3">
          <KeyValue label="Tracked" value={formatDuration(total)} />
          <KeyValue label="Entries" value={String(entries.length)} />
          <KeyValue label="Projects" value={String(projectRows.length)} />
          {teamView ? <KeyValue label="People" value={String(memberRows.length)} /> : null}
          {runningFor.size > 0 ? (
            <StatusBadge tone="primary">
              {runningFor.size} timer{runningFor.size === 1 ? "" : "s"} in progress — not counted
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
          <Tabs defaultValue="project">
            <TabsList>
              <TabsTrigger value="project">By project</TabsTrigger>
              <TabsTrigger value="member">By member</TabsTrigger>
              <TabsTrigger value="team">Team &amp; client</TabsTrigger>
              <TabsTrigger value="tasks">Task status</TabsTrigger>
              <TabsTrigger value="utilization">Utilization</TabsTrigger>
            </TabsList>

            <TabsContent value="project" className="mt-3">
              <Panel
                title="Time by project"
                actions={
                  <ExportButton
                    disabled={!projectRows.length}
                    onClick={() => downloadCsv("time-by-project.csv", csvProjects(projectRows))}
                  />
                }
                bodyClassName="p-0"
              >
                {loading ? (
                  <Loading />
                ) : projectRows.length === 0 ? (
                  <NoData />
                ) : (
                  <table className="w-full text-[13px]">
                    <thead>
                      <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                        <th className="data-cell text-left font-medium">Project / task</th>
                        <th className="data-cell text-right font-medium">Hours</th>
                      </tr>
                    </thead>
                    <tbody>
                      {projectRows.map((p) => (
                        <Fragment key={p.projectId ?? "none"}>
                          <tr className="border-b border-border">
                            <td className="data-cell font-medium">
                              {p.projectName}
                              {p.archived ? (
                                <span className="ml-2">
                                  <StatusBadge tone="neutral">Archived</StatusBadge>
                                </span>
                              ) : null}
                            </td>
                            <td className="data-cell num text-right font-medium">
                              {formatDuration(p.total)}
                            </td>
                          </tr>
                          {p.tasks.map((t) => (
                            <tr
                              key={`${p.projectId ?? "none"}-${t.taskId ?? "none"}`}
                              className="border-b border-border last:border-0"
                            >
                              <td className="data-cell pl-8 text-muted-foreground">
                                {t.taskTitle}
                              </td>
                              <td className="data-cell num text-right text-muted-foreground">
                                {formatDuration(t.total)}
                              </td>
                            </tr>
                          ))}
                        </Fragment>
                      ))}
                    </tbody>
                  </table>
                )}
              </Panel>
            </TabsContent>

            <TabsContent value="member" className="mt-3">
              <Panel
                title={teamView ? "Time by member" : "My time"}
                actions={
                  <ExportButton
                    disabled={!memberRows.length}
                    onClick={() =>
                      downloadCsv("time-by-member.csv", csvMembers(memberRows, dayColumns.length ? dayColumns : []))
                    }
                  />
                }
                bodyClassName="p-0"
              >
                {loading ? (
                  <Loading />
                ) : memberRows.length === 0 ? (
                  <NoData />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[13px]">
                      <thead>
                        <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                          <th className="data-cell text-left font-medium">Member</th>
                          {dayColumns.map((d) => (
                            <th key={d} className="data-cell text-right font-medium">
                              {d.slice(5)}
                            </th>
                          ))}
                          <th className="data-cell text-right font-medium">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {memberRows.map((m) => (
                          <tr key={m.membershipId} className="border-b border-border last:border-0">
                            <td className="data-cell">
                              {m.name}
                              {runningFor.has(m.membershipId) ? (
                                <span className="ml-2">
                                  <StatusBadge tone="primary">In progress</StatusBadge>
                                </span>
                              ) : null}
                            </td>
                            {dayColumns.map((d) => (
                              <td key={d} className="data-cell num text-right text-muted-foreground">
                                {m.byDay[d] ? formatDuration(m.byDay[d]!) : "—"}
                              </td>
                            ))}
                            <td className="data-cell num text-right font-medium">
                              {formatDuration(m.total)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
            </TabsContent>

            <TabsContent value="team" className="mt-3 grid gap-3 lg:grid-cols-2">
              <GroupPanel
                title="Time by team"
                label="Team"
                rows={teamRows}
                loading={loading}
                onExport={() => downloadCsv("time-by-team.csv", csvGroups("Team", teamRows))}
              />
              <GroupPanel
                title="Time by client"
                label="Client"
                rows={clientRows}
                loading={loading}
                onExport={() => downloadCsv("time-by-client.csv", csvGroups("Client", clientRows))}
              />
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
  return <div className="p-6 text-center text-xs text-muted-foreground">Loading…</div>;
}

function NoData({ description }: { description?: string }) {
  return (
    <EmptyState
      title="No data in this range"
      description={description ?? "Widen the dates or clear the filters."}
    />
  );
}

function GroupPanel({
  title,
  label,
  rows,
  loading,
  onExport,
}: {
  title: string;
  label: string;
  rows: { id: string | null; name: string; total: number }[];
  loading: boolean;
  onExport: () => void;
}) {
  return (
    <Panel
      title={title}
      actions={<ExportButton disabled={!rows.length} onClick={onExport} />}
      bodyClassName="p-0"
    >
      {loading ? (
        <Loading />
      ) : rows.length === 0 ? (
        <NoData />
      ) : (
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
              <th className="data-cell text-left font-medium">{label}</th>
              <th className="data-cell text-right font-medium">Hours</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id ?? "none"} className="border-b border-border last:border-0">
                <td className="data-cell">{r.name}</td>
                <td className="data-cell num text-right font-medium">{formatDuration(r.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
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
