import { useState } from "react";
import { RequirePermission } from "@/components/app/permission";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, format } from "date-fns";
import { Check, Plus, X } from "lucide-react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  EmptyState,
  PageHeader,
  Panel,
  StatusBadge,
  UserAvatar,
  WeekNavigator,
  useWeek,
} from "@/components/app/common";
import { formatDuration, isoDate } from "@/lib/format";
import { ROLE_LABEL, usePermissions } from "@/lib/permissions";
import { OrganizationMembersPanel } from "@/components/app/org-members";
import { PendingInvitationsPanel } from "@/components/app/pending-invitations";
import { InvitationLinkDialog } from "@/components/app/invitation-link-dialog";
import { useOrganization } from "@/lib/auth/organization-context";
import {
  fetchTimeOffRequests,
  fetchTimeOffTypes,
  reviewTimeOffRequest,
  type TimeOffRequestRow,
} from "@/lib/time-off/api";
import { fetchTeamTimeEntries, fetchWorkspaceMembers } from "@/lib/team-time/api";
import type { IssuedInvitation } from "@/lib/members/api";
import { approveTimesheet, fetchWorkspaceTimesheets, rejectTimesheet } from "@/lib/timesheets/api";

export const Route = createFileRoute("/team/")({
  head: () => ({
    meta: [
      { title: "Team — capacity, approvals and time off" },
      {
        name: "description",
        content:
          "Monitor member capacity and utilization, approve weekly timesheets, and manage time off balances.",
      },
      { property: "og:title", content: "Team — capacity, approvals and time off" },
      {
        property: "og:description",
        content: "Member capacity, timesheet approvals and time off balances in one place.",
      },
    ],
  }),
  component: GuardedTeamPage,
});

function TeamPage() {
  const [invitationRefresh, setInvitationRefresh] = useState(0);
  const [latestInvitation, setLatestInvitation] = useState<IssuedInvitation | null>(null);
  const [tab, setTab] = useState("members");
  const perms = usePermissions();

  return (
    <div>
      <PageHeader title="People" subtitle="Company members and invitations." />
      <div className="p-4">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="mb-3 h-8">
            <TabsTrigger value="members" className="text-xs">
              People
            </TabsTrigger>
            {perms.canManageMembers ? (
              <TabsTrigger value="invitations" className="text-xs">
                Invitations
              </TabsTrigger>
            ) : null}
          </TabsList>
          <TabsContent value="members" className="space-y-3">
            <OrganizationMembersPanel
              onInvited={(invitation) => {
                setLatestInvitation(invitation);
                setInvitationRefresh((value) => value + 1);
              }}
            />
          </TabsContent>
          {perms.canManageMembers ? (
            <TabsContent value="invitations">
              <PendingInvitationsPanel
                refreshKey={invitationRefresh}
                onShowLink={(invitation) => setLatestInvitation(invitation)}
              />
            </TabsContent>
          ) : null}
        </Tabs>
        <InvitationLinkDialog
          invitation={latestInvitation}
          onClose={() => setLatestInvitation(null)}
        />
      </div>
    </div>
  );
}

export function CapacityTab() {
  const perms = usePermissions();
  const { activeOrganization, activeWorkspace } = useOrganization();
  const week = useWeek();

  const organizationId = activeOrganization?.id ?? null;
  const workspaceId = activeWorkspace?.id ?? null;
  const currency = activeWorkspace?.currency || "USD";
  const weekIso = isoDate(week.start);
  const weekEndIso = isoDate(addDays(week.start, 6));

  const membersQuery = useQuery({
    queryKey: ["workspace-members", workspaceId, organizationId],
    queryFn: () => fetchWorkspaceMembers(workspaceId!, organizationId!),
    enabled: !!organizationId && !!workspaceId,
  });

  const entriesQuery = useQuery({
    queryKey: ["team-time-entries-for-capacity", workspaceId, weekIso, weekEndIso],
    queryFn: () =>
      fetchTeamTimeEntries({ workspaceId: workspaceId!, fromDate: weekIso, toDate: weekEndIso }),
    enabled: !!workspaceId,
  });

  const actions = (
    <WeekNavigator start={week.start} onPrev={week.prev} onNext={week.next} onToday={week.today} />
  );

  if (!organizationId || !workspaceId) {
    return (
      <Panel title="Members" bodyClassName="p-0 overflow-x-auto" actions={actions}>
        <EmptyState title="No workspace selected" description="Pick a workspace to see capacity." />
      </Panel>
    );
  }

  const isLoading = membersQuery.isLoading || entriesQuery.isLoading;
  const isError = membersQuery.isError || entriesQuery.isError;

  if (isLoading) {
    return (
      <Panel title="Members" bodyClassName="p-0 overflow-x-auto" actions={actions}>
        <div className="p-6 text-center text-[13px] text-muted-foreground">Loading members…</div>
      </Panel>
    );
  }

  if (isError) {
    return (
      <Panel title="Members" bodyClassName="p-0 overflow-x-auto" actions={actions}>
        <EmptyState
          title="Couldn't load members"
          description="Something went wrong fetching capacity. Try refreshing."
        />
      </Panel>
    );
  }

  const members = membersQuery.data ?? [];
  const entries = entriesQuery.data ?? [];

  if (members.length === 0) {
    return (
      <Panel title="Members" bodyClassName="p-0 overflow-x-auto" actions={actions}>
        <EmptyState title="No members yet" />
      </Panel>
    );
  }

  return (
    <Panel title="Members" bodyClassName="p-0 overflow-x-auto" actions={actions}>
      <table className="w-full min-w-[880px] text-[13px]">
        <thead>
          <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
            <th className="data-cell text-left font-medium">Member</th>
            <th className="data-cell text-left font-medium">Role</th>
            <th className="data-cell text-left font-medium">Group</th>
            <th className="data-cell text-right font-medium">Capacity</th>
            <th className="data-cell text-right font-medium">Tracked</th>
            <th className="data-cell text-right font-medium">Utilization</th>
            {perms.canSeeFinancials ? (
              <>
                <th className="data-cell text-right font-medium">Bill rate</th>
                <th className="data-cell text-right font-medium">Cost rate</th>
              </>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {members.map((m) => {
            const memberEntries = entries.filter((e) => e.membershipId === m.membershipId);
            const trackedSeconds = memberEntries.reduce(
              (sum, e) => sum + e.durationSeconds,
              0,
            );
            const capacityHours = m.capacityMinutes != null ? m.capacityMinutes / 60 : null;
            const pct =
              capacityHours && capacityHours > 0 ? (trackedSeconds / 3600 / capacityHours) * 100 : 0;
            const groupName = m.teams.map((t) => t.name).join(", ") || "—";
            return (
              <tr key={m.membershipId} className="border-b border-border last:border-0">
                <td className="data-cell">
                  <div className="flex items-center gap-2">
                    <UserAvatar name={m.name} size={22} />
                    <div className="min-w-0">
                      <div className="truncate font-medium">{m.name}</div>
                    </div>
                  </div>
                </td>
                <td className="data-cell">{ROLE_LABEL[m.role]}</td>
                <td className="data-cell text-muted-foreground">{groupName}</td>
                <td className="data-cell num text-right">
                  {capacityHours != null ? `${capacityHours.toFixed(0)}h` : "—"}
                </td>
                <td className="data-cell num text-right">{formatDuration(trackedSeconds)}</td>
                <td className="data-cell num text-right">
                  <span
                    className={
                      pct > 105 ? "text-destructive" : pct < 60 ? "text-muted-foreground" : ""
                    }
                  >
                    {pct.toFixed(0)}%
                  </span>
                </td>
                {perms.canSeeFinancials ? (
                  <>
                    <td className="data-cell num text-right text-muted-foreground">—</td>
                    <td className="data-cell num text-right text-muted-foreground">—</td>
                  </>
                ) : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}

function ApprovalsTab() {
  const perms = usePermissions();
  const { activeOrganization, activeWorkspace } = useOrganization();
  const week = useWeek();
  const weekIso = isoDate(week.start);
  const weekEndIso = isoDate(addDays(week.start, 6));
  const [reject, setReject] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const queryClient = useQueryClient();

  const organizationId = activeOrganization?.id ?? null;
  const workspaceId = activeWorkspace?.id ?? null;

  const membersQuery = useQuery({
    queryKey: ["workspace-members", workspaceId, organizationId],
    queryFn: () => fetchWorkspaceMembers(workspaceId!, organizationId!),
    enabled: !!organizationId && !!workspaceId && perms.canApprove,
  });

  const timesheetsQuery = useQuery({
    queryKey: ["workspace-timesheets", workspaceId, weekIso],
    queryFn: () => fetchWorkspaceTimesheets({ workspaceId: workspaceId!, periodStart: weekIso }),
    enabled: !!workspaceId && perms.canApprove,
  });

  const entriesQuery = useQuery({
    queryKey: ["team-time-entries-for-approvals", workspaceId, weekIso, weekEndIso],
    queryFn: () =>
      fetchTeamTimeEntries({ workspaceId: workspaceId!, fromDate: weekIso, toDate: weekEndIso }),
    enabled: !!workspaceId && perms.canApprove,
  });

  const invalidateTimesheets = () =>
    queryClient.invalidateQueries({ queryKey: ["workspace-timesheets", workspaceId, weekIso] });

  const approveMutation = useMutation({
    mutationFn: (timesheetId: string) => approveTimesheet(timesheetId),
    onSuccess: () => {
      toast.success("Timesheet approved");
      invalidateTimesheets();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const rejectMutation = useMutation({
    mutationFn: ({ timesheetId, reason }: { timesheetId: string; reason: string }) =>
      rejectTimesheet(timesheetId, reason),
    onSuccess: () => {
      toast.success("Timesheet returned to the member");
      setReason("");
      setReject(null);
      invalidateTimesheets();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!perms.canApprove) {
    return (
      <Panel>
        <EmptyState
          title="No access"
          description="Only supervisors and admins can review timesheets."
        />
      </Panel>
    );
  }

  if (!organizationId || !workspaceId) {
    return (
      <Panel>
        <EmptyState title="No workspace selected" description="Pick a workspace to review timesheets." />
      </Panel>
    );
  }

  const isLoading =
    membersQuery.isLoading || timesheetsQuery.isLoading || entriesQuery.isLoading;
  const isError = membersQuery.isError || timesheetsQuery.isError || entriesQuery.isError;

  if (isLoading) {
    return (
      <Panel>
        <div className="p-6 text-center text-[13px] text-muted-foreground">Loading timesheets…</div>
      </Panel>
    );
  }

  if (isError) {
    return (
      <Panel>
        <EmptyState
          title="Couldn't load timesheets"
          description="Something went wrong fetching timesheets. Try refreshing."
        />
      </Panel>
    );
  }

  const members = membersQuery.data ?? [];
  const timesheets = timesheetsQuery.data ?? [];
  const entries = entriesQuery.data ?? [];

  return (
    <Panel
      title={`Timesheets · week of ${format(week.start, "MMM d")}`}
      bodyClassName="p-0"
      actions={
        <WeekNavigator
          start={week.start}
          onPrev={week.prev}
          onNext={week.next}
          onToday={week.today}
        />
      }
    >
      {members.length === 0 ? (
        <EmptyState title="No members yet" />
      ) : (
        <table className="w-full text-[13px]">
          <tbody>
            {members.map((m) => {
              const memberEntries = entries.filter((e) => e.membershipId === m.membershipId);
              const sheet = timesheets.find((t) => t.membershipId === m.membershipId);
              const status = sheet?.status ?? "draft";
              return (
                <tr key={m.membershipId} className="border-b border-border last:border-0">
                  <td className="data-cell">
                    <div className="flex items-center gap-2">
                      <UserAvatar name={m.name} size={20} />
                      <span>{m.name}</span>
                    </div>
                  </td>
                  <td className="data-cell num w-[90px] text-right">
                    {formatDuration(
                      memberEntries.reduce((sum, e) => sum + e.durationSeconds, 0),
                    )}
                  </td>
                  <td className="data-cell w-[120px]">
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
                  </td>
                  <td className="data-cell w-[190px] text-right">
                    {status === "submitted" && sheet ? (
                      <div className="flex justify-end gap-1">
                        <Button
                          size="sm"
                          className="h-6 gap-1 px-2 text-[11px]"
                          disabled={approveMutation.isPending}
                          onClick={() => approveMutation.mutate(sheet.id)}
                        >
                          <Check className="h-3 w-3" /> Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-6 gap-1 px-2 text-[11px]"
                          onClick={() => setReject(sheet.id)}
                        >
                          <X className="h-3 w-3" /> Reject
                        </Button>
                      </div>
                    ) : status === "approved" ? (
                      <span className="text-[11px] text-muted-foreground">
                        Locked
                        {sheet?.approvedAt ? ` · ${format(new Date(sheet.approvedAt), "MMM d")}` : ""}
                      </span>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      <Dialog open={!!reject} onOpenChange={(v) => !v && setReject(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Reject timesheet</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label className="text-xs">Reason shown to the member</Label>
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Missing Friday hours"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setReject(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={rejectMutation.isPending}
              onClick={() => reject && rejectMutation.mutate({ timesheetId: reject, reason })}
            >
              Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

export function TimeOffTab() {
  const { activeOrganization, activeWorkspace, activeOrganizationMembership } = useOrganization();
  const perms = usePermissions();
  const queryClient = useQueryClient();

  const organizationId = activeOrganization?.id ?? null;
  const workspaceId = activeWorkspace?.id ?? null;
  const reviewerMembershipId = activeOrganizationMembership?.id ?? null;

  const typesQuery = useQuery({
    queryKey: ["time-off-types", organizationId, workspaceId],
    queryFn: () => fetchTimeOffTypes(organizationId!, workspaceId!),
    enabled: !!organizationId && !!workspaceId,
  });

  const requestsQuery = useQuery({
    queryKey: ["time-off-requests", organizationId, workspaceId],
    queryFn: () =>
      fetchTimeOffRequests({
        organizationId: organizationId!,
        workspaceId: workspaceId!,
        status: "all",
      }),
    enabled: !!organizationId && !!workspaceId,
  });

  const membersQuery = useQuery({
    queryKey: ["workspace-members", workspaceId, organizationId],
    queryFn: () => fetchWorkspaceMembers(workspaceId!, organizationId!),
    enabled: !!organizationId && !!workspaceId,
  });

  const reviewMutation = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "approved" | "rejected" }) =>
      reviewTimeOffRequest(id, decision, reviewerMembershipId!),
    onSuccess: (_data, variables) => {
      toast.success(variables.decision === "approved" ? "Time off approved" : "Time off rejected");
      queryClient.invalidateQueries({ queryKey: ["time-off-requests"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!organizationId || !workspaceId) {
    return (
      <Panel>
        <EmptyState title="No workspace selected" description="Pick a workspace to review time off." />
      </Panel>
    );
  }

  const isLoading = typesQuery.isLoading || requestsQuery.isLoading || membersQuery.isLoading;
  const isError = typesQuery.isError || requestsQuery.isError || membersQuery.isError;

  if (isLoading) {
    return (
      <Panel>
        <div className="p-6 text-center text-[13px] text-muted-foreground">Loading time off…</div>
      </Panel>
    );
  }

  if (isError) {
    return (
      <Panel>
        <EmptyState
          title="Couldn't load time off"
          description="Something went wrong fetching requests. Try refreshing."
        />
      </Panel>
    );
  }

  const types = typesQuery.data ?? [];
  const requests = requestsQuery.data ?? [];
  const members = membersQuery.data ?? [];
  const nameById = new Map(members.map((m) => [m.membershipId, m.name]));

  const pending = requests.filter((r) => r.status === "pending");
  const upcoming = requests
    .filter((r) => r.status === "approved" && r.endDate >= isoDate(addDays(new Date(), -1)))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  const usedThisYear = new Map<string, Map<string, number>>();
  const currentYear = new Date().getFullYear();
  for (const r of requests) {
    if (r.status !== "approved") continue;
    if (new Date(`${r.startDate}T00:00`).getFullYear() !== currentYear) continue;
    const days =
      (new Date(`${r.endDate}T00:00`).getTime() - new Date(`${r.startDate}T00:00`).getTime()) /
        86400000 +
      1;
    const byType = usedThisYear.get(r.membershipId) ?? new Map<string, number>();
    byType.set(r.timeOffTypeId, (byType.get(r.timeOffTypeId) ?? 0) + days);
    usedThisYear.set(r.membershipId, byType);
  }

  const requesterName = (r: TimeOffRequestRow) => nameById.get(r.membershipId) ?? "Unknown";
  const typeName = (r: TimeOffRequestRow) => r.typeName ?? "Time off";

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Panel title={`Pending requests (${pending.length})`} bodyClassName="p-0">
        {pending.length === 0 ? (
          <EmptyState title="Nothing to review" />
        ) : (
          <ul className="divide-y divide-border">
            {pending.map((r) => (
              <li key={r.id} className="flex items-center gap-2 px-3 py-2">
                <UserAvatar name={requesterName(r)} size={20} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px]">{requesterName(r)}</div>
                  <div className="text-[11px] text-muted-foreground">
                    {typeName(r)} · {format(new Date(`${r.startDate}T12:00`), "MMM d")} –{" "}
                    {format(new Date(`${r.endDate}T12:00`), "MMM d")}
                  </div>
                </div>
                {perms.canApprove ? (
                  <div className="flex gap-1">
                    <Button
                      size="sm"
                      className="h-6 px-2 text-[11px]"
                      disabled={reviewMutation.isPending}
                      onClick={() => reviewMutation.mutate({ id: r.id, decision: "approved" })}
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-6 px-2 text-[11px]"
                      disabled={reviewMutation.isPending}
                      onClick={() => reviewMutation.mutate({ id: r.id, decision: "rejected" })}
                    >
                      Reject
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel title="Used this year" bodyClassName="p-0 overflow-x-auto">
        {members.length === 0 || types.length === 0 ? (
          <EmptyState title="Nothing to show" description="No members or time off types yet." />
        ) : (
          <table className="w-full min-w-[420px] text-[13px]">
            <thead>
              <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
                <th className="data-cell text-left font-medium">Member</th>
                {types.map((t) => (
                  <th key={t.id} className="data-cell text-right font-medium">
                    {t.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {members.map((m) => (
                <tr key={m.membershipId} className="border-b border-border last:border-0">
                  <td className="data-cell truncate">{m.name}</td>
                  {types.map((t) => (
                    <td key={t.id} className="data-cell num text-right">
                      {(usedThisYear.get(m.membershipId)?.get(t.id) ?? 0).toFixed(1)}
                      <span className="text-[11px] text-muted-foreground"> days</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>

      <Panel title="Upcoming approved leave" bodyClassName="p-0" className="lg:col-span-2">
        {upcoming.length === 0 ? (
          <EmptyState title="No upcoming leave" />
        ) : (
          <ul className="divide-y divide-border">
            {upcoming.map((r) => (
              <li key={r.id} className="flex items-center gap-2 px-3 py-2 text-[13px]">
                <UserAvatar name={requesterName(r)} size={20} />
                <span className="flex-1 truncate">{requesterName(r)}</span>
                <span className="text-[11px] text-muted-foreground">{typeName(r)}</span>
                <span className="num text-[11px]">
                  {format(new Date(`${r.startDate}T12:00`), "MMM d")} –{" "}
                  {format(new Date(`${r.endDate}T12:00`), "MMM d")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function GuardedTeamPage() {
  return (
    <RequirePermission
      capability="time.view_team"
      message="Team management is available to owners, admins and managers."
    >
      <TeamPage />
    </RequirePermission>
  );
}
