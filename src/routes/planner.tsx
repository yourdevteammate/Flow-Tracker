import { useMemo, useState } from "react";
import { RequirePermission } from "@/components/app/permission";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, format } from "date-fns";
import { Plus, Trash2 } from "lucide-react";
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
  ConfirmDialog,
  EmptyState,
  PageHeader,
  Panel,
  StatusBadge,
  UserAvatar,
  WeekNavigator,
  useWeek,
} from "@/components/app/common";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useOrganization } from "@/lib/auth/organization-context";
import { usePermissions } from "@/lib/permissions";
import {
  createPlannerAssignment,
  deletePlannerAssignment,
  fetchPlannerAssignments,
  type PlannerAssignmentRow,
} from "@/lib/planner/api";
import { fetchWorkspaceMembers, type TeamMemberInfo } from "@/lib/team-time/api";
import { fetchProjects, type ProjectRow } from "@/lib/projects/api";
import { isoDate } from "@/lib/format";
import { validatePlannerAssignment } from "@/lib/planner/validation";

export const Route = createFileRoute("/planner")({
  head: () => ({
    meta: [
      { title: "Planner — schedule work against capacity" },
      {
        name: "description",
        content:
          "Plan assignments per member and day, compare planned hours to capacity and spot overbooking.",
      },
      { property: "og:title", content: "Planner — schedule work against capacity" },
      {
        property: "og:description",
        content: "Plan assignments per member and day and spot overbooking before it happens.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: GuardedPlannerPage,
});

function PlannerPage() {
  const { activeOrganization, activeWorkspace, activeOrganizationMembership } = useOrganization();
  const perms = usePermissions();
  const queryClient = useQueryClient();
  const week = useWeek();
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(week.start, i)), [week.start]);
  const [open, setOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PlannerAssignmentRow | null>(null);
  const [prefill, setPrefill] = useState<{ membershipId: string; date: string } | null>(null);

  const organizationId = activeOrganization?.id ?? null;
  const workspaceId = activeWorkspace?.id ?? null;
  const membershipId = activeOrganizationMembership?.id ?? null;

  const fromDate = isoDate(week.start);
  const toDate = isoDate(addDays(week.start, 6));

  const membersQuery = useQuery({
    queryKey: ["workspace-members", workspaceId, organizationId],
    queryFn: () => fetchWorkspaceMembers(workspaceId!, organizationId!),
    enabled: !!workspaceId && !!organizationId,
  });

  const projectsQuery = useQuery({
    queryKey: ["planner-projects", organizationId, workspaceId, membershipId],
    queryFn: () =>
      fetchProjects({
        organizationId: organizationId!,
        membershipId,
        workspaceId: workspaceId!,
        status: "open",
      }),
    enabled: !!organizationId && !!workspaceId,
  });

  const assignmentsQuery = useQuery({
    queryKey: ["planner-assignments", workspaceId, fromDate, toDate],
    queryFn: () =>
      fetchPlannerAssignments({
        organizationId: organizationId!,
        workspaceId: workspaceId!,
        fromDate,
        toDate,
      }),
    enabled: !!organizationId && !!workspaceId,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deletePlannerAssignment(id),
    onSuccess: () => {
      toast.success("Assignment removed");
      queryClient.invalidateQueries({ queryKey: ["planner-assignments"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const members = membersQuery.data ?? [];
  const projects = projectsQuery.data ?? [];
  const assignments = assignmentsQuery.data ?? [];

  const isLoading = membersQuery.isLoading || assignmentsQuery.isLoading || projectsQuery.isLoading;
  const isError = membersQuery.isError || assignmentsQuery.isError || projectsQuery.isError;

  if (!organizationId || !workspaceId) {
    return (
      <EmptyState
        title="No workspace selected"
        description="Pick a workspace to plan assignments."
      />
    );
  }

  return (
    <div>
      <PageHeader
        title="Planner"
        actions={
          perms.canManageProjects ? (
            <Button
              size="sm"
              className="h-7 gap-1 text-xs"
              onClick={() => {
                setPrefill(null);
                setOpen(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" /> New assignment
            </Button>
          ) : null
        }
      />

      <div className="p-4">
        <Tabs defaultValue="schedule">
          <TabsList className="mb-3 h-8">
            <TabsTrigger value="schedule" className="text-xs">Schedule</TabsTrigger>
            <TabsTrigger value="capacity" className="text-xs">Capacity</TabsTrigger>
          </TabsList>
          <TabsContent value="schedule">
            <Panel
              title={`Week of ${format(week.start, "MMM d")}`}
              bodyClassName="p-0 overflow-x-auto"
              actions={
                <WeekNavigator
                  start={week.start}
                  onPrev={week.prev}
                  onNext={week.next}
                  onToday={week.today}
                />
              }
            >
              {isLoading ? (
                <div className="p-6 text-center text-[13px] text-muted-foreground">
                  Loading planner…
                </div>
              ) : isError ? (
                <EmptyState
                  title="Couldn't load the planner"
                  description="Something went wrong fetching assignments. Try refreshing."
                />
              ) : members.length === 0 ? (
                <EmptyState
                  title="No members yet"
                  description="Invite people to this workspace to start planning their work."
                />
              ) : (
                <table className="w-full min-w-[900px] text-[13px]">
                  <thead>
                    <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                      <th className="data-cell text-left font-medium">Member</th>
                      {days.map((d) => (
                        <th key={d.toISOString()} className="data-cell text-left font-medium">
                          {format(d, "EEE d")}
                        </th>
                      ))}
                      <th className="data-cell text-right font-medium">Load</th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m) => {
                      const capacity = m.capacityMinutes != null ? m.capacityMinutes / 60 : 0;
                      const memberAssignments = assignments.filter((a) => a.membershipId === m.membershipId);
                      const planned = days.reduce((sum, d) => {
                        const iso = isoDate(d);
                        return (
                          sum +
                          memberAssignments
                            .filter((a) => iso >= a.startDate && iso <= a.endDate)
                            .reduce((s, a) => s + a.hoursPerDay, 0)
                        );
                      }, 0);
                      const over = planned > capacity;
                      return (
                        <tr key={m.membershipId} className="border-b border-border align-top last:border-0">
                          <td className="data-cell w-[180px]">
                            <div className="flex items-center gap-2">
                              <UserAvatar name={m.name} size={20} />
                              <span className="truncate">{m.name}</span>
                            </div>
                          </td>
                          {days.map((d) => {
                            const iso = isoDate(d);
                            const items = memberAssignments.filter(
                              (a) => iso >= a.startDate && iso <= a.endDate,
                            );
                            return (
                              <td key={iso} className="data-cell w-[110px] p-1">
                                <div className="space-y-1">
                                  {items.map((a) => (
                                    <AssignmentChip
                                      key={a.id}
                                      assignment={a}
                                      onDelete={() => { if (!deleteMutation.isPending) setDeleteTarget(a); }}
                                    />
                                  ))}
                                  {perms.canManageProjects ? (
                                    <button
                                      className="w-full rounded border border-dashed border-border py-0.5 text-[11px] text-muted-foreground opacity-0 hover:bg-accent focus:opacity-100 hover:opacity-100"
                                      onClick={() => {
                                        setPrefill({ membershipId: m.membershipId, date: iso });
                                        setOpen(true);
                                      }}
                                    >
                                      +
                                    </button>
                                  ) : null}
                                </div>
                              </td>
                            );
                          })}
                          <td className="data-cell num w-[100px] text-right">
                            <span className={over ? "font-semibold text-destructive" : ""}>
                              {planned}h
                            </span>
                            <span className="text-[11px] text-muted-foreground">/{capacity}h</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </Panel>
          </TabsContent>
          <TabsContent value="capacity">
            <CapacityTab members={members} isLoading={membersQuery.isLoading} isError={membersQuery.isError} />
          </TabsContent>
        </Tabs>
      </div>

      <ConfirmDialog open={!!deleteTarget} onOpenChange={(open) => { if (!open) setDeleteTarget(null); }} title="Delete planner assignment?"
        description="The entire scheduled assignment, including all its planned days and hours, will be removed. Recorded time is not affected."
        destructive confirmLabel="Delete assignment" pending={deleteMutation.isPending}
        onConfirm={() => { if (deleteTarget && !deleteMutation.isPending) deleteMutation.mutate(deleteTarget.id); }} />
      <AssignmentDialog
        open={open}
        onOpenChange={setOpen}
        prefill={prefill}
        members={members}
        projects={projects}
        organizationId={organizationId}
        workspaceId={workspaceId}
        createdByMembershipId={membershipId}
      />
    </div>
  );
}

function AssignmentChip({
  assignment,
  onDelete,
}: {
  assignment: PlannerAssignmentRow;
  onDelete: () => void;
}) {
  const color = assignment.projectColor ?? assignment.timeOffTypeColor ?? "#64748b";
  const label = assignment.projectName ?? assignment.timeOffTypeName ?? assignment.note ?? "Work";
  return (
    <div
      className="group rounded px-1.5 py-1 text-[11px]"
      style={{
        backgroundColor: `${color}22`,
        borderLeft: `2px solid ${color}`,
      }}
    >
      <div className="flex items-center gap-1">
        <span className="flex-1 truncate">{label}</span>
        <button className="opacity-0 group-hover:opacity-100" onClick={onDelete}>
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
      <div className="num text-muted-foreground">{assignment.hoursPerDay}h</div>
    </div>
  );
}

function CapacityTab({
  members,
  isLoading,
  isError,
}: {
  members: TeamMemberInfo[];
  isLoading: boolean;
  isError: boolean;
}) {
  return (
    <Panel title="Members" bodyClassName="p-0 overflow-x-auto">
      {isLoading ? (
        <div className="p-6 text-center text-[13px] text-muted-foreground">Loading members…</div>
      ) : isError ? (
        <EmptyState title="Couldn't load members" description="Try refreshing the page." />
      ) : members.length === 0 ? (
        <EmptyState title="No members" description="Nobody is on this workspace yet." />
      ) : (
        <table className="w-full min-w-[640px] text-[13px]">
          <thead>
            <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
              <th className="data-cell text-left font-medium">Member</th>
              <th className="data-cell text-left font-medium">Role</th>
              <th className="data-cell text-right font-medium">Capacity</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.membershipId} className="border-b border-border last:border-0">
                <td className="data-cell">
                  <div className="flex items-center gap-2">
                    <UserAvatar name={m.name} size={22} />
                    <div className="min-w-0">
                      <div className="truncate font-medium">{m.name}</div>
                      {m.jobTitle ? (
                        <div className="truncate text-[11px] text-muted-foreground">{m.jobTitle}</div>
                      ) : null}
                    </div>
                  </div>
                </td>
                <td className="data-cell">
                  <StatusBadge tone="neutral">{m.role}</StatusBadge>
                </td>
                <td className="data-cell num text-right">
                  {m.capacityMinutes != null ? `${(m.capacityMinutes / 60).toFixed(0)}h` : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

function AssignmentDialog({
  open,
  onOpenChange,
  prefill,
  members,
  projects,
  organizationId,
  workspaceId,
  createdByMembershipId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  prefill: { membershipId: string; date: string } | null;
  members: TeamMemberInfo[];
  projects: ProjectRow[];
  organizationId: string;
  workspaceId: string;
  createdByMembershipId: string | null;
}) {
  const queryClient = useQueryClient();
  const [membershipId, setMembershipId] = useState(members[0]?.membershipId ?? "");
  const [projectId, setProjectId] = useState(projects[0]?.id ?? "");
  const [start, setStart] = useState(isoDate(new Date()));
  const [end, setEnd] = useState(isoDate(addDays(new Date(), 4)));
  const [hours, setHours] = useState("4");
  const validation = validatePlannerAssignment(start, end, hours);

  const createMutation = useMutation({
    mutationFn: createPlannerAssignment,
    onSuccess: () => {
      toast.success("Assignment planned");
      queryClient.invalidateQueries({ queryKey: ["planner-assignments"] });
      onOpenChange(false);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (v) {
          setMembershipId(prefill?.membershipId ?? members[0]?.membershipId ?? "");
          setProjectId(projects[0]?.id ?? "");
          if (prefill) {
            setStart(prefill.date);
            setEnd(prefill.date);
          }
        }
        onOpenChange(v);
      }}
    >
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle>Plan work</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Member</Label>
              <Select value={membershipId} onValueChange={setMembershipId}>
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
              <Label className="text-xs">Project</Label>
              <Select value={projectId} onValueChange={setProjectId}>
                <SelectTrigger className="h-8">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {projects.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Start</Label>
              <Input
                type="date"
                className="h-8"
                value={start}
                onChange={(e) => setStart(e.target.value)}
                aria-invalid={Boolean(validation.startError)}
              />
              {validation.startError ? <p className="text-xs text-destructive">{validation.startError}</p> : null}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">End</Label>
              <Input
                type="date"
                className="h-8"
                value={end}
                min={start}
                onChange={(e) => setEnd(e.target.value)}
                aria-invalid={Boolean(validation.endError)}
              />
              {validation.endError ? <p className="text-xs text-destructive">{validation.endError}</p> : null}
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Hours / day</Label>
              <Input type="number" step="any" min="0.01" max="24" className="h-8" value={hours} onChange={(e) => setHours(e.target.value)} aria-invalid={Boolean(validation.hoursError)} />
              {validation.hoursError ? <p className="text-xs text-destructive">{validation.hoursError}</p> : null}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={createMutation.isPending || !validation.valid || !membershipId || !projectId}
            onClick={() => {
              if (createMutation.isPending || !validatePlannerAssignment(start, end, hours).valid) return;
              if (!membershipId || !projectId) {
                toast.error("Create a project first, then plan work on it");
                return;
              }
              createMutation.mutate({
                organizationId,
                workspaceId,
                membershipId,
                kind: "project",
                projectId,
                startDate: start,
                endDate: end,
                hoursPerDay: Number(hours),
                createdByMembershipId,
              });
            }}
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function GuardedPlannerPage() {
  return (
    <RequirePermission capability="planner.view">
      <PlannerPage />
    </RequirePermission>
  );
}
