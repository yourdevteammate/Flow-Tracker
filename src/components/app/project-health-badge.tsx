import { AlertTriangle, CheckCircle2, Clock, MinusCircle, PenLine } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { HEALTH_LABEL, type ProjectHealth, type ProjectHealthRow } from "@/lib/projects/health";
import { cn } from "@/lib/utils";

const STYLE: Record<ProjectHealth, { icon: typeof CheckCircle2; className: string }> = {
  on_track: { icon: CheckCircle2, className: "border-success/20 bg-success-soft text-success" },
  approaching_late: { icon: Clock, className: "border-warning/30 bg-warning-soft text-warning-foreground" },
  overdue: { icon: AlertTriangle, className: "border-destructive/20 bg-danger-soft text-destructive" },
  no_due_date: { icon: MinusCircle, className: "border-border bg-muted text-muted-foreground" },
};

const SHORT_LABEL: Record<ProjectHealth, string> = {
  on_track: "On track",
  approaching_late: "Late soon",
  overdue: "Overdue",
  no_due_date: "No date",
};

export function HealthIcon({ health, className }: { health: ProjectHealth; className?: string | undefined }) {
  const Icon = STYLE[health].icon;
  return <Icon className={cn("h-3.5 w-3.5 shrink-0", className)} aria-hidden />;
}

/** Icon + text label + tooltip with the reason. Never color alone. */
export function ProjectHealthBadge({
  row,
  compact = false,
  className,
}: {
  row: ProjectHealthRow | undefined;
  compact?: boolean;
  className?: string;
}) {
  if (!row) return null;
  const style = STYLE[row.health];
  const label = HEALTH_LABEL[row.health];
  const why = row.overridden
    ? `Overridden${row.overrideBy ? ` by ${row.overrideBy}` : ""}: ${row.overrideReason ?? ""}`
    : row.reason;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span
          tabIndex={0}
          aria-label={`Health: ${label}${row.overridden ? " (overridden)" : ""}. ${why}`}
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded border font-medium whitespace-nowrap",
            compact ? "px-1 py-0 text-[10px]" : "px-2 py-0.5 text-xs",
            style.className,
            className,
          )}
        >
          <HealthIcon health={row.health} className={compact ? "h-3 w-3" : undefined} />
          {compact ? SHORT_LABEL[row.health] : label}
          {row.overridden ? <PenLine className="h-3 w-3" aria-hidden /> : null}
        </span>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-xs">
        <div className="font-medium">
          {label}
          {row.overridden ? " · Overridden" : ""}
        </div>
        <div>{why}</div>
      </TooltipContent>
    </Tooltip>
  );
}
