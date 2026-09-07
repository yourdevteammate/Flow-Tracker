import { useEffect, useState, type ReactNode } from "react";
import { AlertCircle, ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

function HistoryNav() {
  const [canGoBack, setCanGoBack] = useState(false);
  const [canGoForward, setCanGoForward] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const update = () => {
      setCanGoBack(window.history.length > 1);
      // The browser never exposes forward availability; enable it once the
      // person has gone back at least once in this session.
      setCanGoForward(window.history.state?.["chronolyWentBack"] === true);
    };
    update();
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);

  if (!canGoBack && !canGoForward) return null;

  return (
    <div className="mb-3 flex items-center gap-1">
      {canGoBack ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label="Go back"
          className="h-7 gap-1 px-2 text-[12px] text-muted-foreground"
          onClick={() => {
            try {
              window.history.replaceState(
                { ...(window.history.state ?? {}), chronolyWentBack: true },
                "",
              );
            } catch {
              /* ignore */
            }
            window.history.back();
          }}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </Button>
      ) : null}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label="Go forward"
        disabled={!canGoForward}
        className="h-7 gap-1 px-2 text-[12px] text-muted-foreground"
        onClick={() => window.history.forward()}
      >
        Forward
        <ArrowRight className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
  showHistoryNav = true,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
  showHistoryNav?: boolean;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-muted/40 px-4 py-10">
      <div className="w-full max-w-[400px]">
        <div className="mb-5 flex items-center justify-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded bg-primary text-[12px] font-bold text-primary-foreground">
            CH
          </div>
          <span className="text-[15px] font-semibold tracking-tight">Chronoly</span>
        </div>
        <div className="rounded-lg border border-border bg-surface p-6 shadow-sm">
          {showHistoryNav ? <HistoryNav /> : null}
          <h1 className="text-[17px] font-semibold tracking-tight">{title}</h1>
          {subtitle ? <p className="mt-1 text-[13px] text-muted-foreground">{subtitle}</p> : null}
          <div className="mt-5">{children}</div>
        </div>
        {footer ? <div className="mt-4 text-center text-[12px] text-muted-foreground">{footer}</div> : null}
      </div>
    </div>
  );
}

export function AuthError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="mb-4 flex items-start gap-2 rounded-md border border-destructive/25 bg-danger-soft px-3 py-2 text-[12px] text-destructive">
      <AlertCircle className="mt-[1px] h-3.5 w-3.5 shrink-0" />
      <span>{message}</span>
    </div>
  );
}
