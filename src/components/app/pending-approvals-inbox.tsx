import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Panel, EmptyState, StatusBadge } from "@/components/app/common";
import { fetchPendingTimesheetApprovals, type PendingTimesheetApproval } from "@/lib/timesheets/api";
import { formatDuration } from "@/lib/format";
import { fromISODate } from "@/lib/time/api";
import { usePermissions } from "@/lib/permissions";

export function PendingApprovalsInbox({ workspaceId, onSelect }: { workspaceId: string; onSelect: (sheet: PendingTimesheetApproval) => void }) {
  const perms = usePermissions();
  const allowed = perms.has("timesheets.approve");
  const query = useQuery({
    queryKey: ["team-timesheets", workspaceId, "pending"],
    queryFn: () => fetchPendingTimesheetApprovals(workspaceId),
    enabled: allowed && !!workspaceId,
    refetchInterval: 60_000,
  });
  if (!allowed) return null;
  const rows = query.data ?? [];
  const dateLabel = (value: string) => fromISODate(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  return <Panel title="Pending approvals" actions={<StatusBadge tone="primary">{rows.length}</StatusBadge>} bodyClassName="p-0">
    {query.isLoading ? <p role="status" className="p-4 text-sm text-muted-foreground">Loading pending approvals…</p> : query.isError ?
      <div role="alert" className="p-4 text-sm text-destructive">Could not load pending approvals. <Button size="sm" variant="outline" onClick={() => void query.refetch()}>Retry</Button></div> :
      rows.length === 0 ? <EmptyState title="No pending approvals" /> :
      <ul className="divide-y divide-border">{rows.map((row) => <li key={row.id}>
        <Button variant="ghost" className="h-auto w-full justify-start rounded-none px-3 py-3 text-left whitespace-normal" onClick={() => onSelect(row)}>
          <span className="grid w-full gap-1 sm:grid-cols-[1fr_2fr_auto]">
            <span className="font-medium">{row.memberName}</span>
            <span>{dateLabel(row.periodStart)} – {dateLabel(row.periodEnd)}<span className="block text-xs text-muted-foreground">Submitted {row.submittedAt ? new Date(row.submittedAt).toLocaleString() : "—"}</span></span>
            <span className="tabular-nums">{formatDuration(row.totalSeconds)}</span>
          </span>
        </Button>
      </li>)}</ul>}
  </Panel>;
}
