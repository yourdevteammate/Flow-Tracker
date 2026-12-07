import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState, PageHeader, Panel, StatusBadge } from "@/components/app/common";
import { FiltersMenu } from "@/components/app/filters-menu";
import { RequirePermission } from "@/components/app/permission";
import { useOrganization } from "@/lib/auth/organization-context";
import { formatDuration } from "@/lib/format";
import { fromISODate } from "@/lib/time/api";
import { fetchTeamTimeEntries, groupByProject } from "@/lib/team-time/api";
import {
  TIMESHEET_STATUS_LABEL,
  approveTimesheet,
  canReopenTimesheet,
  fetchTimesheetApprovals,
  rejectTimesheet,
  reopenTimesheet,
  timesheetTone,
  type ApprovalListStatus,
  type TimesheetApprovalRow,
} from "@/lib/timesheets/api";
import { usePermissions } from "@/lib/permissions";

export const Route = createFileRoute("/team/approvals")({
  component: ApprovalsPage,
  head: () => ({
    meta: [
      { title: "Timesheet Approvals | Flowtracker" },
      { name: "description", content: "Review, approve or reject submitted team timesheets." },
      { property: "og:title", content: "Timesheet Approvals | Flowtracker" },
      { property: "og:description", content: "Owner inbox for submitted timesheets across every period." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const STATUS_OPTIONS: { value: ApprovalListStatus; label: string }[] = [
  { value: "submitted", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "all", label: "All" },
];

const dateLabel = (v: string) =>
  fromISODate(v).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

function ApprovalsPage() {
  return (
    <RequirePermission capability="timesheets.approve" message="Only workspace owners can approve timesheets.">
      <ApprovalsInner />
    </RequirePermission>
  );
}

function ApprovalsInner() {
  const { activeWorkspace } = useOrganization();
  const workspaceId = activeWorkspace?.id ?? null;
  const perms = usePermissions();
  const qc = useQueryClient();
  const [status, setStatus] = useState<ApprovalListStatus>("submitted");
  const [person, setPerson] = useState("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [rejecting, setRejecting] = useState<TimesheetApprovalRow | null>(null);
  const [reopening, setReopening] = useState<TimesheetApprovalRow | null>(null);
  const [reason, setReason] = useState("");

  const query = useQuery({
    queryKey: ["team-timesheets", workspaceId, "approvals", status],
    queryFn: () => fetchTimesheetApprovals(workspaceId!, status),
    enabled: !!workspaceId,
  });
  const all = query.data ?? [];
  const people = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of all) m.set(r.membershipId, r.memberName);
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [all]);
  const rows = person === "all" ? all : all.filter((r) => r.membershipId === person);
  const pendingVisible = rows.filter((r) => r.status === "submitted");

  const refresh = () => {
    setSelected(new Set());
    void qc.invalidateQueries({ queryKey: ["team-timesheets"] });
    void qc.invalidateQueries({ queryKey: ["team-time"] });
  };
  const approve = useMutation({
    mutationFn: async (ids: string[]) => { for (const id of ids) await approveTimesheet(id); },
    onSuccess: (_d, ids) => { toast.success(ids.length > 1 ? `${ids.length} timesheets approved` : "Timesheet approved"); refresh(); },
    onError: (e: Error) => { toast.error(e.message); refresh(); },
  });
  const reject = useMutation({
    mutationFn: (v: { id: string; reason: string }) => rejectTimesheet(v.id, v.reason),
    onSuccess: () => { toast.success("Timesheet rejected"); setRejecting(null); setReason(""); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const reopen = useMutation({
    mutationFn: (v: { id: string; reason: string }) => reopenTimesheet(v.id, v.reason),
    onSuccess: () => { toast.success("Timesheet reopened"); setReopening(null); setReason(""); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });

  const toggle = (id: string) =>
    setSelected((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allChecked = pendingVisible.length > 0 && pendingVisible.every((r) => selected.has(r.id));

  if (!workspaceId) return null;

  return (
    <>
      <PageHeader
        title="Timesheet Approvals"
        actions={
          <>
            {selected.size > 0 ? (
              <Button size="sm" disabled={approve.isPending} onClick={() => approve.mutate([...selected])}>
                Approve {selected.size} selected
              </Button>
            ) : null}
            <FiltersMenu
              activeCount={(status !== "submitted" ? 1 : 0) + (person !== "all" ? 1 : 0)}
              onReset={() => { setStatus("submitted"); setPerson("all"); }}
            >
              <div className="space-y-1.5">
                <Label className="text-xs">Status</Label>
                <Select value={status} onValueChange={(v) => { setStatus(v as ApprovalListStatus); setSelected(new Set()); }}>
                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {STATUS_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Person</Label>
                <Select value={person} onValueChange={setPerson}>
                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Everyone</SelectItem>
                    {people.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </FiltersMenu>
          </>
        }
      />
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <Panel
          title={STATUS_OPTIONS.find((o) => o.value === status)?.label ?? "Timesheets"}
          actions={<StatusBadge tone="primary">{rows.length}</StatusBadge>}
          bodyClassName="p-0"
        >
          {query.isLoading ? (
            <p role="status" className="p-4 text-sm text-muted-foreground">Loading timesheets…</p>
          ) : query.isError ? (
            <div role="alert" className="p-4 text-sm text-destructive">
              Could not load timesheets.{" "}
              <Button size="sm" variant="outline" onClick={() => void query.refetch()}>Retry</Button>
            </div>
          ) : rows.length === 0 ? (
            <EmptyState title="Nothing to review" description="No timesheets match these filters." />
          ) : (
            <div className="overflow-x-auto">
              <div className="min-w-[760px]">
                <div className="grid grid-cols-[32px_minmax(0,1.2fr)_minmax(0,1.6fr)_110px_100px_220px] items-center gap-3 border-b border-border px-3 py-2 text-[11px] uppercase tracking-wide text-muted-foreground">
                  <span>
                    {pendingVisible.length > 0 ? (
                      <Checkbox
                        aria-label="Select all pending"
                        checked={allChecked}
                        onCheckedChange={(c) => setSelected(c ? new Set(pendingVisible.map((r) => r.id)) : new Set())}
                      />
                    ) : null}
                  </span>
                  <span>Person</span><span>Period</span><span>Status</span><span className="text-right">Hours</span><span />
                </div>
                <ul className="divide-y divide-border">
                  {rows.map((r) => (
                    <li key={r.id}>
                      <div className="grid grid-cols-[32px_minmax(0,1.2fr)_minmax(0,1.6fr)_110px_100px_220px] items-center gap-3 px-3 py-2.5">
                        <span>
                          {r.status === "submitted" ? (
                            <Checkbox aria-label={`Select ${r.memberName}`} checked={selected.has(r.id)} onCheckedChange={() => toggle(r.id)} />
                          ) : null}
                        </span>
                        <button
                          type="button"
                          className="flex min-w-0 items-center gap-1.5 text-left font-medium"
                          onClick={() => setExpanded(expanded === r.id ? null : r.id)}
                        >
                          {expanded === r.id ? <ChevronDown className="h-3.5 w-3.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
                          <span className="truncate">{r.memberName}</span>
                        </button>
                        <span className="min-w-0">
                          <span className="block truncate">{dateLabel(r.periodStart)} – {dateLabel(r.periodEnd)}</span>
                          <span className="block truncate text-xs text-muted-foreground">
                            Submitted {r.submittedAt ? new Date(r.submittedAt).toLocaleString() : "—"}
                          </span>
                        </span>
                        <span><StatusBadge tone={timesheetTone(r.status)}>{TIMESHEET_STATUS_LABEL[r.status]}</StatusBadge></span>
                        <span className="text-right font-mono tabular-nums">{formatDuration(r.totalSeconds)}</span>
                        <span className="flex justify-end gap-1.5">
                          {r.status === "submitted" ? (
                            <>
                              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { setReason(""); setRejecting(r); }}>Reject</Button>
                              <Button size="sm" className="h-7 text-xs" disabled={approve.isPending} onClick={() => approve.mutate([r.id])}>Approve</Button>
                            </>
                          ) : r.status === "approved" && canReopenTimesheet(perms.role) ? (
                            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => { setReason(""); setReopening(r); }}>Reopen</Button>
                          ) : null}
                        </span>
                      </div>
                      {r.status === "rejected" && r.rejectionReason ? (
                        <p className="px-11 pb-2 text-xs text-muted-foreground">Reason: {r.rejectionReason}</p>
                      ) : null}
                      {expanded === r.id ? <Breakdown workspaceId={workspaceId} row={r} /> : null}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
        </Panel>
      </div>

      <Dialog open={!!rejecting} onOpenChange={(o) => !o && setRejecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reject {rejecting?.memberName}'s timesheet</DialogTitle>
            <DialogDescription>A reason is required. The period unlocks so they can fix and resubmit it.</DialogDescription>
          </DialogHeader>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What needs to change?" />
          <DialogFooter>
            <Button variant="destructive" disabled={!reason.trim() || reject.isPending}
              onClick={() => rejecting && reject.mutate({ id: rejecting.id, reason: reason.trim() })}>
              Reject timesheet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!reopening} onOpenChange={(o) => !o && setReopening(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reopen {reopening?.memberName}'s timesheet</DialogTitle>
            <DialogDescription>This unlocks the whole period again and is recorded in the activity history.</DialogDescription>
          </DialogHeader>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why is this period being reopened?" />
          <DialogFooter>
            <Button disabled={!reason.trim() || reopen.isPending}
              onClick={() => reopening && reopen.mutate({ id: reopening.id, reason: reason.trim() })}>
              Reopen timesheet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Breakdown({ workspaceId, row }: { workspaceId: string; row: TimesheetApprovalRow }) {
  const q = useQuery({
    queryKey: ["team-time", "approval-breakdown", workspaceId, row.id, row.periodStart, row.periodEnd],
    queryFn: () => fetchTeamTimeEntries({ workspaceId, fromDate: row.periodStart, toDate: row.periodEnd, membershipId: row.membershipId }),
  });
  const entries = q.data ?? [];
  const byDay = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of entries) m.set(e.entryDate, (m.get(e.entryDate) ?? 0) + e.durationSeconds);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [entries]);
  const projects = useMemo(() => groupByProject(entries).sort((a, b) => b.total - a.total), [entries]);
  if (q.isLoading) return <p className="px-11 pb-3 text-xs text-muted-foreground">Loading breakdown…</p>;
  if (entries.length === 0) return <p className="px-11 pb-3 text-xs text-muted-foreground">No time entries in this period.</p>;
  return (
    <div className="grid gap-4 bg-muted/30 px-11 py-3 sm:grid-cols-2">
      <div>
        <div className="mb-1 text-[11px] uppercase tracking-wide text-muted-foreground">By project</div>
        <ul className="space-y-1 text-sm">
          {projects.map((p) => (
            <li key={p.projectId ?? "none"} className="flex justify-between gap-3">
              <span className="truncate">{p.projectName}</span>
              <span className="font-mono tabular-nums">{formatDuration(p.total)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <div className="mb-1 text-[11px] uppercase tracking-wide text-muted-foreground">By day</div>
        <ul className="space-y-1 text-sm">
          {byDay.map(([d, s]) => (
            <li key={d} className="flex justify-between gap-3">
              <span>{fromISODate(d).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}</span>
              <span className="font-mono tabular-nums">{formatDuration(s)}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
