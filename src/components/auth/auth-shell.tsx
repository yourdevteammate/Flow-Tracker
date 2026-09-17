import { useEffect, useState, type ReactNode } from "react";
import { AlertCircle, ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

function HistoryNav() {
  const [canGoForward, setCanGoForward] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const update = () => {
      // The browser never exposes forward availability; enable it once the
      // person has gone back at least once in this session.
      setCanGoForward(window.history.state?.["chronolyWentBack"] === true);
    };
    update();
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);

  return (
    <div className="mb-3 flex items-center gap-1">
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
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-[400px]">
        <div className="mb-5 flex items-center justify-center gap-2">
          <div className="flex h-9 w-9 items-center justify-center rounded-md border border-primary/20 bg-primary-soft font-display text-lg text-primary">
            CH
          </div>
          <span className="font-display text-xl">Chronoly</span>
        </div>
        <div className="glass-strong shadow-float rounded-lg border border-border-strong p-7">
          {showHistoryNav ? <HistoryNav /> : null}
          <h1 className="font-display text-3xl leading-none">{title}</h1>
          {subtitle ? <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p> : null}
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
