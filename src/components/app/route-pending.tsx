import { Loader2 } from "lucide-react";

/** Shown while a page's code/data is still being prepared, so a click never looks dead. */
export function RoutePending() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3">
      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      <p className="text-[12px] text-muted-foreground">Loading…</p>
    </div>
  );
}

/** Thin top progress bar that appears during any client-side navigation. */
export function NavigationProgress({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 overflow-hidden bg-transparent">
      <div className="h-full w-1/3 animate-[nav-progress_1s_ease-in-out_infinite] bg-primary" />
    </div>
  );
}
