import { useState } from "react";
import { RequirePermission } from "@/components/app/permission";
import { createFileRoute } from "@tanstack/react-router";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
import { useWorkspace } from "@/components/app/workspace";
import { reviewTimeOff, reviewTimesheet, saveMember } from "@/lib/data/actions";
import { sumSeconds, timeOffBalance, utilization } from "@/lib/calc";
import { formatDuration, formatMoney, isoDate, weekStartOf } from "@/lib/format";
import { ROLE_LABEL } from "@/lib/permissions";
import type { Member, Role } from "@/lib/data/types";

export const Route = createFileRoute("/team")({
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
  const { perms, settings } = useWorkspace();
  const [open, setOpen] = useState(false);

  return (
    <div>
      <PageHeader
        title="Team"
        subtitle="Capacity, utilization, approvals and leave."
        actions={
          perms.canManageMembers ? (
            <Button size="sm" className="h-7 gap-1 text-xs" onClick={() => setOpen(true)}>
              <Plus className="h-3.5 w-3.5" /> Invite member
            </Button>
          ) : null
        }
      />
      <div className="p-4">
        <Tabs defaultValue="members">
          <TabsList className="mb-3 h-8">
            <TabsTrigger value="members" className="text-xs">
              Members
            </TabsTrigger>
            <TabsTrigger value="approvals" className="text-xs">
              Approvals
            </TabsTrigger>
            {settings.apps.timeoff ? (
              <TabsTrigger value="timeoff" className="text-xs">
                Time off
              </TabsTrigger>
            ) : null}
          </TabsList>
          <TabsContent value="members">
            <MembersTab />
          </TabsContent>
          <TabsContent value="approvals">
            <ApprovalsTab />
          </TabsContent>
          <TabsContent value="timeoff">
            <TimeOffTab />
          </TabsContent>
        </Tabs>
      </div>
      <MemberDialog open={open} onOpenChange={setOpen} />
    </div>
  );
}

function MembersTab() {
  const { db, currency, perms } = useWorkspace();
  const week = useWeek();

  return (
    <Panel
      title="Members"
      bodyClassName="p-0 overflow-x-auto"
      actions={<WeekNavigator start={week.start} onPrev={week.prev} onNext={week.next} onToday={week.today} />}
    >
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
          {db.members.map((m) => {
            const u = utilization(db, m, week.start);
            const group = db.teamGroups.find((g) => g.id === m.teamGroupId);
            return (
              <tr key={m.id} className="border-b border-border last:border-0">
                <td className="data-cell">
                  <div className="flex items-center gap-2">
                    <UserAvatar name={m.name} color={m.color} size={22} />
                    <div className="min-w-0">
                      <div className="truncate font-medium">{m.name}</div>
                      <div className="truncate text-[11px] text-muted-foreground">{m.email}</div>
                    </div>
                    {m.status !== "active" ? <StatusBadge tone="neutral">{m.status}</StatusBadge> : null}
                  </div>
                </td>
                <td className="data-cell">
                  {perms.canManageMembers ? (
                    <Select value={m.role} onValueChange={(v) => saveMember({ ...m, role: v as Role }, m.id)}>
                      <SelectTrigger className="h-6 w-[130px] text-[11px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                          <SelectItem key={r} value={r}>
                            {ROLE_LABEL[r]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    ROLE_LABEL[m.role]
                  )}
                </td>
                <td className="data-cell text-muted-foreground">{group?.name ?? "—"}</td>
                <td className="data-cell num text-right">{m.weeklyCapacity}h</td>
                <td className="data-cell num text-right">{formatDuration(u.tracked * 3600)}</td>
                <td className="data-cell num text-right">
                  <span className={u.pct > 105 ? "text-destructive" : u.pct < 60 ? "text-muted-foreground" : ""}>
                    {u.pct.toFixed(0)}%
                  </span>
                </td>
                {perms.canSeeFinancials ? (
                  <>
                    <td className="data-cell num text-right">{formatMoney(m.billableRate, currency)}</td>
                    <td className="data-cell num text-right">{formatMoney(m.costRate, currency)}</td>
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
  const { db, me, perms } = useWorkspace();
  const week = useWeek();
  const weekIso = isoDate(week.start);
  const [reject, setReject] = useState<string | null>(null);
  const [reason, setReason] = useState("");

  if (!perms.canApprove) {
    return (
      <Panel>
        <EmptyState title="No access" description="Only supervisors and admins can review timesheets." />
      </Panel>
    );
  }

  return (
    <Panel
      title={`Timesheets · week of ${format(week.start, "MMM d")}`}
      bodyClassName="p-0"
      actions={<WeekNavigator start={week.start} onPrev={week.prev} onNext={week.next} onToday={week.today} />}
    >
      <table className="w-full text-[13px]">
        <tbody>
          {db.members.map((m) => {
            const entries = db.timeEntries.filter(
              (e) => e.memberId === m.id && weekStartOf(e.date).getTime() === week.start.getTime(),
            );
            const sheet = db.timesheets.find((t) => t.memberId === m.id && t.weekStart === weekIso);
            const status = sheet?.status ?? "draft";
            return (
              <tr key={m.id} className="border-b border-border last:border-0">
                <td className="data-cell">
                  <div className="flex items-center gap-2">
                    <UserAvatar name={m.name} color={m.color} size={20} />
                    <span>{m.name}</span>
                  </div>
                </td>
                <td className="data-cell num w-[90px] text-right">{formatDuration(sumSeconds(entries))}</td>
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
                  {status === "submitted" ? (
                    <div className="flex justify-end gap-1">
                      <Button
                        size="sm"
                        className="h-6 gap-1 px-2 text-[11px]"
                        onClick={() => {
                          reviewTimesheet(m.id, weekIso, "approved", me.id);
                          toast.success(`Approved ${m.name}'s timesheet`);
                        }}
                      >
                        <Check className="h-3 w-3" /> Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-6 gap-1 px-2 text-[11px]"
                        onClick={() => setReject(m.id)}
                      >
                        <X className="h-3 w-3" /> Reject
                      </Button>
                    </div>
                  ) : status === "approved" ? (
                    <span className="text-[11px] text-muted-foreground">
                      Locked{sheet?.reviewedAt ? ` · ${format(new Date(sheet.reviewedAt), "MMM d")}` : ""}
                    </span>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <Dialog open={!!reject} onOpenChange={(v) => !v && setReject(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Reject timesheet</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label className="text-xs">Reason shown to the member</Label>
            <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Missing Friday hours" />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setReject(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                reviewTimesheet(reject!, weekIso, "rejected", me.id, reason);
                toast.success("Timesheet returned to the member");
                setReason("");
                setReject(null);
              }}
            >
              Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Panel>
  );
}

function TimeOffTab() {
  const { db, perms } = useWorkspace();
  const pending = db.timeOffRequests.filter((r) => r.status === "pending");
  const upcoming = db.timeOffRequests
    .filter((r) => r.status === "approved" && r.endDate >= isoDate(addDays(new Date(), -1)))
    .sort((a, b) => a.startDate.localeCompare(b.startDate));

  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <Panel title={`Pending requests (${pending.length})`} bodyClassName="p-0">
        {pending.length === 0 ? (
          <EmptyState title="Nothing to review" />
        ) : (
          <ul className="divide-y divide-border">
            {pending.map((r) => {
              const m = db.members.find((x) => x.id === r.memberId)!;
              const t = db.timeOffTypes.find((x) => x.id === r.typeId)!;
              return (
                <li key={r.id} className="flex items-center gap-2 px-3 py-2">
                  <UserAvatar name={m.name} color={m.color} size={20} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13px]">{m.name}</div>
                    <div className="text-[11px] text-muted-foreground">
                      {t.name} · {format(new Date(`${r.startDate}T12:00`), "MMM d")} –{" "}
                      {format(new Date(`${r.endDate}T12:00`), "MMM d")}
                    </div>
                  </div>
                  {perms.canApprove ? (
                    <div className="flex gap-1">
                      <Button
                        size="sm"
                        className="h-6 px-2 text-[11px]"
                        onClick={() => {
                          reviewTimeOff(r.id, "approved");
                          toast.success("Time off approved");
                        }}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-6 px-2 text-[11px]"
                        onClick={() => {
                          reviewTimeOff(r.id, "rejected");
                          toast.success("Time off rejected");
                        }}
                      >
                        Reject
                      </Button>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Panel title="Balances" bodyClassName="p-0 overflow-x-auto">
        <table className="w-full min-w-[420px] text-[13px]">
          <thead>
            <tr className="border-b border-border text-[11px] tracking-wide text-muted-foreground uppercase">
              <th className="data-cell text-left font-medium">Member</th>
              {db.timeOffTypes.map((t) => (
                <th key={t.id} className="data-cell text-right font-medium">
                  {t.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {db.members.map((m) => (
              <tr key={m.id} className="border-b border-border last:border-0">
                <td className="data-cell truncate">{m.name}</td>
                {db.timeOffTypes.map((t) => {
                  const b = timeOffBalance(db, m.id, t.id);
                  return (
                    <td key={t.id} className="data-cell num text-right">
                      {b.available.toFixed(1)}
                      <span className="text-[11px] text-muted-foreground">/{b.allocated}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>

      <Panel title="Upcoming approved leave" bodyClassName="p-0" className="lg:col-span-2">
        {upcoming.length === 0 ? (
          <EmptyState title="No upcoming leave" />
        ) : (
          <ul className="divide-y divide-border">
            {upcoming.map((r) => {
              const m = db.members.find((x) => x.id === r.memberId)!;
              const t = db.timeOffTypes.find((x) => x.id === r.typeId)!;
              return (
                <li key={r.id} className="flex items-center gap-2 px-3 py-2 text-[13px]">
                  <UserAvatar name={m.name} color={m.color} size={20} />
                  <span className="flex-1 truncate">{m.name}</span>
                  <span className="text-[11px] text-muted-foreground">{t.name}</span>
                  <span className="num text-[11px]">
                    {format(new Date(`${r.startDate}T12:00`), "MMM d")} –{" "}
                    {format(new Date(`${r.endDate}T12:00`), "MMM d")}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function MemberDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { db } = useWorkspace();
  const [form, setForm] = useState({
    name: "",
    email: "",
    role: "member" as Role,
    weeklyCapacity: "40",
    billableRate: "120",
    costRate: "60",
    teamGroupId: "none",
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Invite member</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1.5">
            <Label className="text-xs">Name</Label>
            <Input className="h-8" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Email</Label>
            <Input className="h-8" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Role</Label>
            <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v as Role })}>
              <SelectTrigger className="h-8">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                  <SelectItem key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Team group</Label>
            <Select value={form.teamGroupId} onValueChange={(v) => setForm({ ...form, teamGroupId: v })}>
              <SelectTrigger className="h-8">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No group</SelectItem>
                {db.teamGroups.map((g) => (
                  <SelectItem key={g.id} value={g.id}>
                    {g.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs">Weekly capacity (h)</Label>
            <Input
              className="h-8"
              value={form.weeklyCapacity}
              onChange={(e) => setForm({ ...form, weeklyCapacity: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label className="text-xs">Bill rate</Label>
              <Input
                className="h-8"
                value={form.billableRate}
                onChange={(e) => setForm({ ...form, billableRate: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Cost rate</Label>
              <Input
                className="h-8"
                value={form.costRate}
                onChange={(e) => setForm({ ...form, costRate: e.target.value })}
              />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={() => {
              if (!form.name.trim() || !form.email.trim()) {
                toast.error("Name and email are required");
                return;
              }
              const member: Partial<Member> & { name: string; email: string } = {
                name: form.name.trim(),
                email: form.email.trim(),
                role: form.role,
                weeklyCapacity: Number(form.weeklyCapacity) || 40,
                billableRate: Number(form.billableRate) || 0,
                costRate: Number(form.costRate) || 0,
                teamGroupId: form.teamGroupId === "none" ? null : form.teamGroupId,
                status: "invited",
              };
              saveMember(member);
              toast.success("Invitation sent");
              onOpenChange(false);
            }}
          >
            Send invite
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}


function GuardedTeamPage() {
  return (
    <RequirePermission capability="time.view_team" message="Team management is available to owners, admins and managers.">
      <TeamPage />
    </RequirePermission>
  );
}
