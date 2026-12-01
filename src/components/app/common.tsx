import { type ReactNode, useState } from "react";
import { addDays, format, subDays } from "date-fns";
import { ChevronLeft, ChevronRight, Lock } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { formatMoney, initials, weekStartOf } from "@/lib/format";

export function UserAvatar({
  name,
  color,
  size = 24,
}: {
  name: string;
  color?: string;
  size?: number;
}) {
  return (
    <span
        className="inline-flex shrink-0 items-center justify-center rounded-full bg-primary font-medium text-primary-foreground"
      style={{
        width: size,
        height: size,
        ...(color ? { backgroundColor: color } : {}),
        fontSize: Math.max(9, size * 0.4),
      }}
      title={name}
    >
      {initials(name)}
    </span>
  );
}

type Tone = "neutral" | "primary" | "success" | "warning" | "danger";

const toneClass: Record<Tone, string> = {
  neutral: "bg-muted text-muted-foreground border-border",
  primary: "bg-primary-soft text-primary border-primary/20",
  success: "bg-success-soft text-success border-success/20",
  warning: "bg-warning-soft text-warning-foreground border-warning/30",
  danger: "bg-danger-soft text-destructive border-destructive/20",
};

export function StatusBadge({
  children,
  tone = "neutral",
  className,
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
        toneClass[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

export function LockBadge({ reason }: { reason: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="text-muted-foreground">
          <Lock className="h-3.5 w-3.5" />
        </span>
      </TooltipTrigger>
      <TooltipContent>{reason}</TooltipContent>
    </Tooltip>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
  tabs,
}: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  tabs?: ReactNode;
}) {
  return (
    <div className="border-b border-border bg-surface px-6 pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[27px] leading-none font-normal">{title}</h1>
          {subtitle ? <div className="sr-only">{subtitle}</div> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">{actions}</div>
      </div>
      <div className="mt-4">{tabs}</div>
      {!tabs ? <div className="h-4" /> : null}
    </div>
  );
}

export function Panel({
  title,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("surface-panel", className)}>
      {title ? (
        <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <h2 className="text-sm font-semibold">{title}</h2>
          <div className="flex items-center gap-1.5">{actions}</div>
        </header>
      ) : null}
      <div className={cn("p-4", bodyClassName)}>{children}</div>
    </section>
  );
}

export function EmptyState({
  title,
  description,
  action,
  icon,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-10 text-center">
      {icon ? <div className="text-muted-foreground">{icon}</div> : null}
      <p className="text-sm font-medium">{title}</p>
      {description ? (
        <p className="max-w-sm text-xs text-muted-foreground">{description}</p>
      ) : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Delete",
  destructive = false,
  pending = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  title: string;
  description?: string;
  confirmLabel?: string;
  destructive?: boolean;
  pending?: boolean;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description ? <AlertDialogDescription>{description}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            className={destructive ? buttonVariants({ variant: "destructive" }) : undefined}
            disabled={pending}
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}
          >
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function useWeek(initial?: Date) {
  const [start, setStart] = useState(() => weekStartOf(initial ?? new Date()));
  return {
    start,
    end: addDays(start, 6),
    prev: () => setStart((s) => subDays(s, 7)),
    next: () => setStart((s) => addDays(s, 7)),
    today: () => setStart(weekStartOf(new Date())),
    set: setStart,
  };
}

export function WeekNavigator({
  start,
  onPrev,
  onNext,
  onToday,
  right,
}: {
  start: Date;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  right?: ReactNode;
}) {
  const end = addDays(start, 6);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center rounded-md border border-border bg-surface">
        <Button variant="ghost" size="sm" className="h-7 w-7 rounded-r-none p-0" onClick={onPrev}>
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="sm" className="h-7 rounded-none border-x px-2 text-xs" onClick={onToday}>
          This week
        </Button>
        <Button variant="ghost" size="sm" className="h-7 w-7 rounded-l-none p-0" onClick={onNext}>
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
      <span className="text-xs text-muted-foreground">
        {format(start, "MMM d")} – {format(end, "MMM d, yyyy")}
      </span>
      {right}
    </div>
  );
}

export function BudgetProgress({
  used,
  limit,
  type,
  currency = "USD",
  compact,
}: {
  used: number;
  limit: number | null;
  type: "none" | "hours" | "money";
  currency?: string;
  compact?: boolean;
}) {
  if (type === "none" || !limit) {
    return <span className="text-xs text-muted-foreground">No budget</span>;
  }
  const pct = Math.min(999, (used / limit) * 100);
  const tone = pct >= 100 ? "bg-destructive" : pct >= 90 ? "bg-warning" : "bg-primary";
  const fmt = (v: number) =>
    type === "money" ? formatMoney(v, currency, true) : `${Math.round(v)}h`;
  return (
    <div className="min-w-[110px]">
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full", tone)} style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      {!compact ? (
        <div className="mt-1 num text-[11px] text-muted-foreground">
          {fmt(used)} / {fmt(limit)} · {pct.toFixed(1)}%
        </div>
      ) : null}
    </div>
  );
}

export function MetricBar({
  label,
  value,
  max,
  display,
  tone = "bg-primary",
  meta,
}: {
  label: ReactNode;
  value: number;
  max: number;
  display: string;
  tone?: string;
  meta?: string;
}) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="grid grid-cols-[minmax(120px,1.3fr)_2fr_auto] items-center gap-3 py-1">
      <div className="truncate text-xs">{label}</div>
      <div className="h-2 w-full overflow-hidden rounded-sm bg-muted">
        <div className={cn("h-full rounded-sm", tone)} style={{ width: `${pct}%` }} />
      </div>
      <div className="num text-right text-xs font-medium">
        {display}
        {meta ? <span className="ml-1 font-normal text-muted-foreground">{meta}</span> : null}
      </div>
    </div>
  );
}

export function KeyValue({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] tracking-wide text-muted-foreground uppercase">{label}</div>
      <div className="num mt-0.5 truncate text-sm font-medium">{value}</div>
    </div>
  );
}
