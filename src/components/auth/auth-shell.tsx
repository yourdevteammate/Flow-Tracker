import type { ReactNode } from "react";
import { AlertCircle } from "lucide-react";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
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
