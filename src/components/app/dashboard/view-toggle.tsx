import { Building2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { DashboardView } from "@/lib/dashboard/view";

export function ViewToggle({
  value,
  onChange,
}: {
  value: DashboardView;
  onChange: (value: DashboardView) => void;
}) {
  return (
    <div
      className="inline-flex shrink-0 gap-1 rounded-md border border-border bg-surface p-1"
      role="group"
      aria-label="Dashboard view"
    >
      <Button
        size="sm"
        variant={value === "company" ? "secondary" : "ghost"}
        aria-pressed={value === "company"}
        onClick={() => onChange("company")}
      >
        <Building2 className="mr-2 h-4 w-4" />
        Company
      </Button>
      <Button
        size="sm"
        variant={value === "my-work" ? "secondary" : "ghost"}
        aria-pressed={value === "my-work"}
        onClick={() => onChange("my-work")}
      >
        <UserRound className="mr-2 h-4 w-4" />
        My work
      </Button>
    </div>
  );
}
