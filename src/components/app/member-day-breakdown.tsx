import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { EmptyState, StatusBadge } from "@/components/app/common";
import { formatDuration } from "@/lib/format";
import { APPROVAL_LABEL, SOURCE_LABEL, fromISODate, type ApprovalStatus } from "@/lib/time/api";
import type { MemberSummary, TeamTimeEntry } from "@/lib/team-time/api";
import { cn } from "@/lib/utils";
const statusTone = (s: ApprovalStatus) => s === "approved" ? "success" : s === "rejected" ? "danger" : s === "submitted" ? "primary" : "neutral";
export function MemberDayBreakdown({ drill, onClose }: { drill: { row: MemberSummary; day: string } | null; onClose: () => void }) {
  return <Sheet open={!!drill} onOpenChange={(open) => { if (!open) onClose(); }}>
    <SheetContent className="w-full overflow-y-auto sm:max-w-md">
      {drill && <>
        <SheetHeader>
          <SheetTitle>{drill.row.member.name}</SheetTitle>
          <SheetDescription>{fromISODate(drill.day).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })} · Total {formatDuration(drill.row.byDay[drill.day] ?? 0)}</SheetDescription>
        </SheetHeader>
        <div className="mt-4 space-y-3">
          {(drill.row.entriesByDay[drill.day] ?? []).map((entry) => <EntryCard key={entry.id} entry={entry} />)}
          {!(drill.row.entriesByDay[drill.day]?.length) && <EmptyState title="No time recorded" />}
        </div>
        <p className="mt-4 text-[11px] text-muted-foreground">Read-only. Other people's time can't be edited here.</p>
      </>}
    </SheetContent>
  </Sheet>;
}
export function EntryCard({ entry, compact }: { entry: TeamTimeEntry; compact?: boolean }) {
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

