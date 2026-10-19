import { Fragment, useEffect, useMemo, useState } from "react";
import { createFileRoute, useRouterState } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { ChevronDown, ChevronRight, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  EmptyState,
  PageHeader,
  Panel,
  StatusBadge,
  UserAvatar,
} from "@/components/app/common";
import { RequirePermission } from "@/components/app/permission";
import { useOrganization } from "@/lib/auth/organization-context";
import { ROLE_LABEL } from "@/lib/permissions";
import { formatDuration, formatStopwatch } from "@/lib/format";
import {
  APPROVAL_LABEL,
  SOURCE_LABEL,
  addDaysISO,
  fromISODate,
  weekDays,
  weekStartISO,
  type ApprovalStatus,
} from "@/lib/time/api";
import {
  csvForEntries,
  fetchProjectTasks,
  fetchTeamTimeEntries,
  fetchWorkspaceMembers,
  fetchWorkspaceProjects,
  fetchWorkspaceTeams,
  fetchWorkspaceTimers,
  groupByProject,
  summarizeByMember,
  type MemberSummary,
  type RunningTimerInfo,
  type TeamTimeEntry,
} from "@/lib/team-time/api";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useIdentity, useWorkspace } from "@/components/app/workspace";
import { usePermissions } from "@/lib/permissions";
import {
  TIMESHEET_STATUS_LABEL,
  approveTimesheet,
  canApproveTimesheetFor,
  canReopenTimesheet,
  fetchWorkspaceTimesheets,
  rejectTimesheet,
  reopenTimesheet,
  timesheetTone,
  type TimesheetRecord,
  type TimesheetStatus,
} from "@/lib/timesheets/api";
import { cn } from "@/lib/utils";
import { TimesheetExportDialog } from "@/components/app/timesheet-export-dialog";
import { TimeOffTab } from "./team.index";


export const Route = createFileRoute("/team/time")({
  component: TeamTimeRoute,
  head: () => ({
    meta: [
      { title: "Team Time — manager timesheets | Flowtracker" },
      {
        name: "description",
        content:
          "Review tracked time across your team by member, project, task and date, week by week.",
      },
      { property: "og:title", content: "Team Time — manager timesheets | Flowtracker" },
      {
        property: "og:description",
        content: "Weekly team timesheets with capacity, status and live timer visibility.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

function TeamTimeRoute() {
  return (
    <RequirePermission
      capability="time.view_team"
      message="Team Time is available to owners, admins and managers."
    >
      <TeamTimePage />
    </RequirePermission>
  );
}

const STATUSES: ApprovalStatus[] = ["draft", "submitted", "approved", "rejected"];

const statusTone = (s: ApprovalStatus) =>
  s === "approved" ? "success" : s === "rejected" ? "danger" : s === "submitted" ? "primary" : "neutral";

function TeamTimePage() {
  const { settings } = useWorkspace();
  const { activeOrganization, activeWorkspace } = useOrganization();
  const orgId = activeOrganization?.id ?? null;
  const workspaceId = activeWorkspace?.id ?? null;
  const weekStart = (activeWorkspace?.week_start ?? 1) as number;
  const hash = useRouterState({ select: (state) => state.location.hash });
  const initialTab =
    hash === "approvals"
      ? "approvals"
      : hash === "time-off" && settings.apps.timeoff
        ? "timeoff"
        : "member";

  const [rangeStart, setRangeStart] = useState(() => weekStartISO(new Date(), weekStart));
  const [rangeEnd, setRangeEnd] = useState(() => addDaysISO(weekStartISO(new Date(), weekStart), 6));
  const [memberId, setMemberId] = useState<string>("all");
  const [teamId, setTeamId] = useState<string>("all");
  const [projectId, setProjectId] = useState<string>("all");
  const [taskId, setTaskId] = useState<string>("all");
  const [status, setStatus] = useState<ApprovalStatus | "all">("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [expandedProject, setExpandedProject] = useState<string | null>(null);
  const [drill, setDrill] = useState<{ row: MemberSummary; day: string } | null>(null);
  const [now, setNow] = useState(() => Date.now());

  // Switching organization or workspace resets the view completely.
  useEffect(() => {
    setMemberId("all");
    setTeamId("all");
    setProjectId("all");
    setTaskId("all");
    setStatus("all");
    setExpanded(null);
    setExpandedProject(null);
    setDrill(null);
  }, [orgId, workspaceId]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const days = useMemo(() => {
    const out: string[] = [];
    let d = rangeStart;
    for (let i = 0; i < 62 && d <= rangeEnd; i++) {
      out.push(d);
      d = addDaysISO(d, 1);
    }
    return out.length ? out : weekDays(rangeStart);
  }, [rangeStart, rangeEnd]);

  const shiftWeek = (delta: number) => {
    const s = addDaysISO(rangeStart, delta * 7);
    setRangeStart(s);
    setRangeEnd(addDaysISO(s, 6));
  };
  const thisWeek = () => {
    const s = weekStartISO(new Date(), weekStart);
    setRangeStart(s);
    setRangeEnd(addDaysISO(s, 6));
  };

  const baseKey = ["team-time", orgId, workspaceId] as const;

  const membersQuery = useQuery({
    queryKey: [...baseKey, "members"],
    queryFn: () => fetchWorkspaceMembers(workspaceId!, orgId!),
    enabled: !!workspaceId && !!orgId,
  });
  const teamsQuery = useQuery({
    queryKey: [...baseKey, "teams"],
    queryFn: () => fetchWorkspaceTeams(workspaceId!),
    enabled: !!workspaceId,
  });
  const projectsQuery = useQuery({
    queryKey: [...baseKey, "projects"],
    queryFn: () => fetchWorkspaceProjects(workspaceId!),
    enabled: !!workspaceId,
  });
  const tasksQuery = useQuery({
    queryKey: [...baseKey, "tasks", projectId],
    queryFn: () => fetchProjectTasks(projectId),
    enabled: !!workspaceId && projectId !== "all",
  });
  const timersQuery = useQuery({
    queryKey: [...baseKey, "timers"],
    queryFn: () => fetchWorkspaceTimers(workspaceId!),
    enabled: !!workspaceId,
    refetchInterval: 30_000,
  });
  const entriesQuery = useQuery({
    queryKey: [
      ...baseKey,
      "entries",
      rangeStart,
      rangeEnd,
      memberId,
      projectId,
      taskId,
      status,
    ],
    queryFn: () =>
      fetchTeamTimeEntries({
        workspaceId: workspaceId!,
        fromDate: rangeStart,
        toDate: rangeEnd,
        membershipId: memberId,
        projectId,
        taskId,
        status,
      }),
    enabled: !!workspaceId,
  });

  const allMembers = membersQuery.data ?? [];
  const [exportOpen, setExportOpen] = useState(false);

  // Team filtering picks members; entries are still counted once per member.
  const members = useMemo(() => {
    if (teamId === "all") return allMembers;
    if (teamId === "unassigned") return allMembers.filter((m) => m.teams.length === 0);
    return allMembers.filter((m) => m.teams.some((t) => t.id === teamId));
  }, [allMembers, teamId]);

  const visibleIds = useMemo(
    () => new Set(members.map((m) => m.membershipId)),
    [members],
  );
  const entries = useMemo(
    () => (entriesQuery.data ?? []).filter((e) => visibleIds.has(e.membershipId)),
    [entriesQuery.data, visibleIds],
  );

  const rows = useMemo(
    () => summarizeByMember(members, entries, days),
    [members, entries, days],
  );
  const projectGroups = useMemo(() => groupByProject(entries), [entries]);

  const totalSeconds = entries.reduce((s, e) => s + e.durationSeconds, 0);
  const activeMembers = rows.filter((r) => r.total > 0).length;
  const avgSeconds = activeMembers ? totalSeconds / activeMembers : 0;

  const timersBy = useMemo(() => {
    const m = new Map<string, RunningTimerInfo>();
    for (const t of timersQuery.data ?? []) m.set(t.membershipId, t);
    return m;
  }, [timersQuery.data]);

  const nameBy = useMemo(() => {
    const m = new Map<string, string>();
    for (const x of allMembers) m.set(x.membershipId, x.name);
    return m;
  }, [allMembers]);

  const exportCsv = () => {
    const csv = csvForEntries(entries, nameBy);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `team-time-${rangeStart}_${rangeEnd}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!workspaceId) {
    return <EmptyState title="No workspace selected" description="Pick a workspace to review team time." />;
  }

  return (
    <div className="space-y-4">
      <TimesheetExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        workspaceId={workspaceId ?? null}
        weekStart={weekStart}
        people={allMembers.map((m) => ({ membershipId: m.membershipId, name: m.name }))}
        allowPicker
        organizationName={activeOrganization?.name ?? ""}
        workspaceName={activeWorkspace?.name ?? ""}
      />
      <PageHeader
        title="Team Time"
        actions={
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" onClick={exportCsv} disabled={entries.length === 0}>
              <Download className="mr-1.5 h-3.5 w-3.5" /> Export CSV
            </Button>
            <Button size="sm" onClick={() => setExportOpen(true)} disabled={allMembers.length === 0}>
              <Download className="mr-1.5 h-3.5 w-3.5" /> Download timesheets
            </Button>
          </div>
        }
      />

      <Panel>
        <div className="flex flex-wrap items-end gap-2">
          <div className="flex items-center rounded-md border border-border bg-surface">
            <Button variant="ghost" size="sm" className="h-7 rounded-r-none px-2 text-xs" onClick={() => shiftWeek(-1)}>
              Previous
            </Button>
            <Button variant="ghost" size="sm" className="h-7 rounded-none border-x px-2 text-xs" onClick={thisWeek}>
              This week
            </Button>
            <Button variant="ghost" size="sm" className="h-7 rounded-l-none px-2 text-xs" onClick={() => shiftWeek(1)}>
              Next
            </Button>
          </div>
          <div>
            <Label className="text-[11px] text-muted-foreground">From</Label>
            <Input
              type="date"
              className="h-7 w-[140px] text-xs"
              value={rangeStart}
              onChange={(e) => e.target.value && setRangeStart(e.target.value)}
            />
          </div>
          <div>
            <Label className="text-[11px] text-muted-foreground">To</Label>
            <Input
              type="date"
              className="h-7 w-[140px] text-xs"
              value={rangeEnd}
              onChange={(e) => e.target.value && setRangeEnd(e.target.value)}
            />
          </div>

          <FilterSelect label="Member" value={memberId} onChange={setMemberId} options={[{ id: "all", name: "All members" }, ...allMembers.map((m) => ({ id: m.membershipId, name: m.name }))]} />
          <FilterSelect
            label="Team"
            value={teamId}
            onChange={setTeamId}
            options={[
              { id: "all", name: "All teams" },
              ...(teamsQuery.data ?? []),
              { id: "unassigned", name: "Unassigned" },
            ]}
          />
          <FilterSelect
            label="Project"
            value={projectId}
            onChange={(v) => {
              setProjectId(v);
              setTaskId("all");
            }}
            options={[{ id: "all", name: "All projects" }, ...(projectsQuery.data ?? [])]}
          />
          <FilterSelect
            label="Task"
            value={taskId}
            onChange={setTaskId}
            disabled={projectId === "all"}
            options={[{ id: "all", name: "All tasks" }, ...(tasksQuery.data ?? [])]}
          />
          <FilterSelect
            label="Status"
            value={status}
            onChange={(v) => setStatus(v as ApprovalStatus | "all")}
            options={[
              { id: "all", name: "All statuses" },
              ...STATUSES.map((s) => ({ id: s, name: APPROVAL_LABEL[s] })),
            ]}
          />
        </div>
      </Panel>

      <div className="grid gap-3 sm:grid-cols-3">
        <Metric label="Total hours" value={formatDuration(totalSeconds)} />
        <Metric label="Active members" value={String(activeMembers)} />
        <Metric label="Avg hours / member" value={formatDuration(Math.round(avgSeconds))} />
      </div>

      <Tabs key={initialTab} defaultValue={initialTab}>
        <TabsList>
          <TabsTrigger value="member">By member</TabsTrigger>
          <TabsTrigger value="project">By project</TabsTrigger>
          <TabsTrigger value="approvals">Approvals</TabsTrigger>
          {settings.apps.timeoff ? <TabsTrigger value="timeoff">Time off</TabsTrigger> : null}
        </TabsList>


        <TabsContent value="member" className="mt-3">
          <Panel bodyClassName="p-0">
            {entriesQuery.isLoading ? (
              <div className="p-6 text-center text-[13px] text-muted-foreground">Loading team time…</div>
            ) : rows.length === 0 ? (
              <EmptyState title="No members" description="Nobody matches the current filters." />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-[13px]">
                  <thead>
                    <tr className="border-b border-border text-[11px] uppercase text-muted-foreground">
                      <th className="px-3 py-2 text-left font-medium">Member</th>
                      {days.map((d) => (
                        <th key={d} className="px-2 py-2 text-right font-medium">
                          {fromISODate(d).toLocaleDateString(undefined, { weekday: "short", day: "numeric" })}
                        </th>
                      ))}
                      <th className="px-3 py-2 text-right font-medium">Total</th>
                      <th className="px-3 py-2 text-right font-medium">Capacity</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => {
                      const timer = timersBy.get(row.member.membershipId);
                      const capacitySeconds = (row.member.capacityMinutes ?? 0) * 60;
                      const pct = capacitySeconds ? (row.total / capacitySeconds) * 100 : null;
                      const isOpen = expanded === row.member.membershipId;
                      return (
                        <Fragment key={row.member.membershipId}>
                          <tr
                            className={cn(
                              "border-b border-border/60 hover:bg-muted/40",
                              row.total === 0 && "bg-muted/20",
                            )}
                          >
                            <td className="px-3 py-2">
                              <button
                                type="button"
                                className="flex items-center gap-2 text-left"
                                onClick={() => setExpanded(isOpen ? null : row.member.membershipId)}
                              >
                                {isOpen ? (
                                  <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                                )}
                                <UserAvatar name={row.member.name} />
                                <span>
                                  <span className="block font-medium">{row.member.name}</span>
                                  <span className="block text-[11px] text-muted-foreground">
                                    {ROLE_LABEL[row.member.role]}
                                    {row.member.teams.length
                                      ? ` · ${row.member.teams.map((t) => t.name).join(", ")}`
                                      : ""}
                                  </span>
                                </span>
                              </button>
                              <div className="mt-1 flex flex-wrap items-center gap-1 pl-6">
                                {timer ? (
                                  <StatusBadge tone="success">
                                    ● Tracking {timer.taskTitle ?? timer.projectName ?? "time"} ·{" "}
                                    {formatStopwatch((now - new Date(timer.startedAt).getTime()) / 1000)}
                                  </StatusBadge>
                                ) : (
                                  <span className="text-[11px] text-muted-foreground">Not tracking</span>
                                )}
                                {row.statuses.map((s) => (
                                  <StatusBadge key={s} tone={statusTone(s)}>
                                    {APPROVAL_LABEL[s]}
                                  </StatusBadge>
                                ))}
                              </div>
                            </td>
                            {days.map((d) => {
                              const secs = row.byDay[d] ?? 0;
                              return (
                                <td key={d} className="px-2 py-2 text-right">
                                  <button
                                    type="button"
                                    className={cn(
                                      "rounded px-1 py-0.5 tabular-nums hover:bg-muted",
                                      secs === 0 && "text-muted-foreground",
                                    )}
                                    disabled={secs === 0}
                                    onClick={() => setDrill({ row, day: d })}
                                  >
                                    {secs ? formatDuration(secs) : "—"}
                                  </button>
                                </td>
                              );
                            })}
                            <td className="px-3 py-2 text-right font-medium tabular-nums">
                              {formatDuration(row.total)}
                            </td>
                            <td className="px-3 py-2 text-right text-[12px] tabular-nums">
                              {pct === null ? (
                                <span className="text-muted-foreground">—</span>
                              ) : (
                                <span
                                  className={cn(
                                    pct > 100 && "text-destructive",
                                    pct < 50 && "text-amber-600",
                                  )}
                                >
                                  {pct.toFixed(1)}%
                                  <span className="block text-[10px] text-muted-foreground">
                                    of {formatDuration(capacitySeconds)}
                                  </span>
                                </span>
                              )}
                            </td>
                          </tr>
                          {isOpen && (
                            <tr className="border-b border-border/60 bg-muted/20">
                              <td colSpan={days.length + 3} className="px-3 py-3">
                                <MemberBreakdown
                                  entries={entries.filter(
                                    (e) => e.membershipId === row.member.membershipId,
                                  )}
                                />
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </TabsContent>

        <TabsContent value="project" className="mt-3">
          <Panel bodyClassName="p-0">
            {projectGroups.length === 0 ? (
              <EmptyState title="No tracked time" description="Nothing matches the current filters." />
            ) : (
              <div className="divide-y divide-border">
                {projectGroups.map((g) => {
                  const key = g.projectId ?? "none";
                  const open = expandedProject === key;
                  return (
                    <div key={key}>
                      <button
                        type="button"
                        className="flex w-full items-center justify-between px-3 py-2.5 text-left hover:bg-muted/40"
                        onClick={() => setExpandedProject(open ? null : key)}
                      >
                        <span className="flex items-center gap-2 text-[13px] font-medium">
                          {open ? (
                            <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                          )}
                          {g.projectName}
                          <span className="text-[11px] font-normal text-muted-foreground">
                            {g.memberIds.length} member{g.memberIds.length === 1 ? "" : "s"}
                          </span>
                        </span>
                        <span className="tabular-nums text-[13px]">{formatDuration(g.total)}</span>
                      </button>
                      {open && (
                        <div className="space-y-1.5 px-9 pb-3">
                          {g.tasks.map((t) => (
                            <div key={t.taskId ?? "none"}>
                              <div className="flex items-center justify-between text-[12px]">
                                <span>{t.taskTitle}</span>
                                <span className="tabular-nums">{formatDuration(t.total)}</span>
                              </div>
                              <div className="pl-3 text-[11px] text-muted-foreground">
                                {[...new Set(t.entries.map((e) => e.membershipId))].map((id) => {
                                  const secs = t.entries
                                    .filter((e) => e.membershipId === id)
                                    .reduce((s, e) => s + e.durationSeconds, 0);
                                  return (
                                    <div key={id} className="flex items-center justify-between">
                                      <span>{nameBy.get(id) ?? "Unknown"}</span>
                                      <span className="tabular-nums">{formatDuration(secs)}</span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </TabsContent>
        <TabsContent value="approvals" className="mt-3">
          <ApprovalsTab
            workspaceId={workspaceId}
            periodStart={rangeStart}
            weekStart={weekStart}
            rows={rows}
            entries={entries}
            days={days}
          />
        </TabsContent>
        {settings.apps.timeoff ? (
          <TabsContent value="timeoff" className="mt-3">
            <TimeOffTab />
          </TabsContent>
        ) : null}
      </Tabs>


      <Sheet open={!!drill} onOpenChange={(o) => !o && setDrill(null)}>
        <SheetContent className="w-full sm:max-w-md">
          {drill && (
            <>
              <SheetHeader>
                <SheetTitle>{drill.row.member.name}</SheetTitle>
                <SheetDescription>
                  {fromISODate(drill.day).toLocaleDateString(undefined, {
                    weekday: "long",
                    month: "short",
                    day: "numeric",
                  })}{" "}
                  · Total {formatDuration(drill.row.byDay[drill.day] ?? 0)}
                </SheetDescription>
              </SheetHeader>
              <div className="mt-4 space-y-3">
                {(drill.row.entriesByDay[drill.day] ?? []).map((e) => (
                  <EntryCard key={e.id} entry={e} />
                ))}
              </div>
              <p className="mt-4 text-[11px] text-muted-foreground">
                Read-only. Other people's time can't be edited here.
              </p>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { id: string; name: string }[];
  disabled?: boolean;
}) {
  return (
    <div>
      <Label className="text-[11px] text-muted-foreground">{label}</Label>
      <Select value={value} onValueChange={onChange} disabled={disabled ?? false}>
        <SelectTrigger className="h-7 w-[150px] text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.id} value={o.id} className="text-xs">
              {o.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <Panel>
      <div>
        <p className="text-[11px] uppercase text-muted-foreground">{label}</p>
        <p className="mt-1 text-[18px] font-semibold tabular-nums">{value}</p>
      </div>
    </Panel>
  );
}

function MemberBreakdown({ entries }: { entries: TeamTimeEntry[] }) {
  const groups = useMemo(() => groupByProject(entries), [entries]);
  if (groups.length === 0)
    return <p className="text-[12px] text-muted-foreground">No time tracked in this range.</p>;
  return (
    <div className="space-y-3">
      {groups.map((g) => (
        <div key={g.projectId ?? "none"}>
          <div className="flex items-center justify-between text-[12px] font-medium">
            <span>{g.projectName}</span>
            <span className="tabular-nums">{formatDuration(g.total)}</span>
          </div>
          <div className="mt-1 space-y-1 pl-3">
            {g.tasks.map((t) => (
              <div key={t.taskId ?? "none"}>
                <div className="flex items-center justify-between text-[12px] text-muted-foreground">
                  <span>{t.taskTitle}</span>
                  <span className="tabular-nums">{formatDuration(t.total)}</span>
                </div>
                <div className="space-y-1 pl-3 pt-1">
                  {t.entries.map((e) => (
                    <EntryCard key={e.id} entry={e} compact />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function EntryCard({ entry, compact }: { entry: TeamTimeEntry; compact?: boolean }) {
  return (
    <div className={cn("rounded-md border border-border bg-surface p-2", compact && "p-1.5")}>
      <div className="flex items-center justify-between gap-2 text-[12px]">
        <span className="font-medium">{entry.taskTitle ?? entry.projectName ?? "No project"}</span>
        <span className="tabular-nums">{formatDuration(entry.durationSeconds)}</span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
        <span>{entry.entryDate}</span>
        {entry.startedAt && entry.endedAt && (
          <span>
            {new Date(entry.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            {" – "}
            {new Date(entry.endedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
          </span>
        )}
        <StatusBadge tone="neutral">{SOURCE_LABEL[entry.source]}</StatusBadge>
        <StatusBadge tone={statusTone(entry.approvalStatus)}>
          {APPROVAL_LABEL[entry.approvalStatus]}
        </StatusBadge>
      </div>
      {(entry.description || entry.note) && (
        <p className="mt-1 text-[11px] text-muted-foreground">
          {entry.description}
          {entry.note ? ` — ${entry.note}` : ""}
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * Approvals — weekly timesheets, reviewed read-only
 * ------------------------------------------------------------------ */

function ApprovalsTab({
  workspaceId,
  periodStart,
  weekStart,
  rows,
  entries,
  days,
}: {
  workspaceId: string;
  periodStart: string;
  weekStart: number;
  rows: MemberSummary[];
  entries: TeamTimeEntry[];
  days: string[];
}) {
  const qc = useQueryClient();
  const perms = usePermissions();
  const { membershipId } = useIdentity();
  const [statusFilter, setStatusFilter] = useState<TimesheetStatus | "all">("all");
  const [review, setReview] = useState<MemberSummary | null>(null);
  const [rejecting, setRejecting] = useState<{ id: string; name: string } | null>(null);
  const [reopening, setReopening] = useState<{ id: string; name: string } | null>(null);
  const [reason, setReason] = useState("");

  const isWeekStart = weekStartISO(periodStart, weekStart) === periodStart;

  const timesheetsQuery = useQuery({
    queryKey: ["team-timesheets", workspaceId, periodStart],
    queryFn: () => fetchWorkspaceTimesheets({ workspaceId, periodStart }),
    enabled: Boolean(workspaceId) && isWeekStart,
  });

  const byMember = useMemo(() => {
    const m = new Map<string, TimesheetRecord>();
    for (const t of timesheetsQuery.data ?? []) m.set(t.membershipId, t);
    return m;
  }, [timesheetsQuery.data]);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ["team-timesheets"] });
    void qc.invalidateQueries({ queryKey: ["team-time"] });
  };

  const approve = useMutation({
    mutationFn: (id: string) => approveTimesheet(id),
    onSuccess: () => {
      toast.success("Timesheet approved");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const reject = useMutation({
    mutationFn: (v: { id: string; reason: string }) => rejectTimesheet(v.id, v.reason),
    onSuccess: () => {
      toast.success("Timesheet rejected");
      setRejecting(null);
      setReason("");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const reopen = useMutation({
    mutationFn: (v: { id: string; reason: string }) => reopenTimesheet(v.id, v.reason),
    onSuccess: () => {
      toast.success("Timesheet reopened");
      setReopening(null);
      setReason("");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const visible = rows.filter((r) => {
    const status = byMember.get(r.member.membershipId)?.status ?? "draft";
    return statusFilter === "all" || status === statusFilter;
  });

  if (!isWeekStart) {
    return (
      <Panel>
        <p className="text-[13px] text-muted-foreground">
          Timesheets are weekly. Use the week controls above (or set the start date to the first day
          of a week) to review submissions.
        </p>
      </Panel>
    );
  }

  return (
    <>
      <Panel bodyClassName="p-0">
        <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
          <span className="text-[12px] text-muted-foreground">
            Week of {fromISODate(periodStart).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
          </span>
          <FilterSelect
            label=""
            value={statusFilter}
            onChange={(v) => setStatusFilter(v as TimesheetStatus | "all")}
            options={[
              { id: "all", name: "All" },
              { id: "draft", name: "Draft" },
              { id: "submitted", name: "Submitted" },
              { id: "approved", name: "Approved" },
              { id: "rejected", name: "Rejected" },
            ]}
          />
        </div>
        {visible.length === 0 ? (
          <EmptyState title="Nothing to review" description="No timesheets match this filter." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-[13px]">
              <thead>
                <tr className="border-b border-border text-[11px] uppercase text-muted-foreground">
                  <th className="px-3 py-2 text-left font-medium">Member</th>
                  <th className="px-3 py-2 text-right font-medium">Weekly total</th>
                  <th className="px-3 py-2 text-left font-medium">Status</th>
                  <th className="px-3 py-2 text-left font-medium">Submitted</th>
                  <th className="px-3 py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => {
                  const ts = byMember.get(row.member.membershipId) ?? null;
                  const status: TimesheetStatus = ts?.status ?? "draft";
                  const mayReview = canApproveTimesheetFor(
                    perms.role,
                    row.member.role,
                    row.member.membershipId === membershipId,
                  );
                  return (
                    <tr key={row.member.membershipId} className="border-b border-border/60">
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-2">
                          <UserAvatar name={row.member.name} />
                          <span>
                            <span className="block font-medium">{row.member.name}</span>
                            <span className="block text-[11px] text-muted-foreground">
                              {ROLE_LABEL[row.member.role]}
                            </span>
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {formatDuration(row.total)}
                      </td>
                      <td className="px-3 py-2">
                        <StatusBadge tone={timesheetTone(status)}>
                          {TIMESHEET_STATUS_LABEL[status]}
                        </StatusBadge>
                        {status === "rejected" && ts?.rejectionReason ? (
                          <span className="block text-[11px] text-muted-foreground">
                            {ts.rejectionReason}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-2 text-[12px] text-muted-foreground">
                        {ts?.submittedAt
                          ? new Date(ts.submittedAt).toLocaleString(undefined, {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })
                          : "—"}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs"
                            onClick={() => setReview(row)}
                          >
                            Review
                          </Button>
                          {ts && status === "submitted" && mayReview ? (
                            <>
                              <Button
                                size="sm"
                                className="h-7 text-xs"
                                disabled={approve.isPending}
                                onClick={() => approve.mutate(ts.id)}
                              >
                                Approve
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                className="h-7 text-xs"
                                onClick={() => {
                                  setReason("");
                                  setRejecting({ id: ts.id, name: row.member.name });
                                }}
                              >
                                Reject
                              </Button>
                            </>
                          ) : null}
                          {ts && status === "approved" && canReopenTimesheet(perms.role) ? (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-xs"
                              onClick={() => {
                                setReason("");
                                setReopening({ id: ts.id, name: row.member.name });
                              }}
                            >
                              Reopen
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* review drawer — read-only */}
      <Sheet open={!!review} onOpenChange={(o) => !o && setReview(null)}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
          {review && (
            <>
              <SheetHeader>
                <SheetTitle>{review.member.name}</SheetTitle>
                <SheetDescription>
                  Week of{" "}
                  {fromISODate(periodStart).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                  })}{" "}
                  · Total {formatDuration(review.total)}
                  {review.member.capacityMinutes
                    ? ` · Capacity ${formatDuration(review.member.capacityMinutes * 60)}`
                    : ""}
                </SheetDescription>
              </SheetHeader>
              <div className="mt-3 grid grid-cols-7 gap-1 text-center text-[11px]">
                {days.slice(0, 7).map((d) => (
                  <div key={d} className="rounded border border-border p-1">
                    <div className="text-muted-foreground">
                      {fromISODate(d).toLocaleDateString(undefined, { weekday: "short" })}
                    </div>
                    <div className="tabular-nums">{formatDuration(review.byDay[d] ?? 0)}</div>
                  </div>
                ))}
              </div>
              <div className="mt-4">
                <MemberBreakdown
                  entries={entries.filter((e) => e.membershipId === review.member.membershipId)}
                />
              </div>
              <p className="mt-4 text-[11px] text-muted-foreground">
                Read-only. Entries can't be changed from this screen.
              </p>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* reject */}
      <Dialog open={!!rejecting} onOpenChange={(o) => !o && setRejecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject {rejecting?.name}'s timesheet</DialogTitle>
            <DialogDescription>
              A reason is required. The week unlocks so they can fix and resubmit it.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="What needs to change?"
          />
          <DialogFooter>
            <Button
              variant="destructive"
              disabled={!reason.trim() || reject.isPending}
              onClick={() => rejecting && reject.mutate({ id: rejecting.id, reason: reason.trim() })}
            >
              Reject timesheet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* reopen */}
      <Dialog open={!!reopening} onOpenChange={(o) => !o && setReopening(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reopen {reopening?.name}'s timesheet</DialogTitle>
            <DialogDescription>
              This unlocks the whole week again and is recorded in the activity history.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why is this week being reopened?"
          />
          <DialogFooter>
            <Button
              disabled={!reason.trim() || reopen.isPending}
              onClick={() => reopening && reopen.mutate({ id: reopening.id, reason: reason.trim() })}
            >
              Reopen timesheet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
