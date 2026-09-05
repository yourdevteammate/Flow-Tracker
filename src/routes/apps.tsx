import { createFileRoute } from "@tanstack/react-router";
import { RequirePermission } from "@/components/app/permission";
import { Blocks, Building2, CalendarRange, Clock, Receipt, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { PageHeader, Panel } from "@/components/app/common";
import { useWorkspace } from "@/components/app/workspace";
import { updateSettings } from "@/lib/data/actions";
import type { AppKey } from "@/lib/data/types";

export const Route = createFileRoute("/apps")({
  head: () => ({
    meta: [
      { title: "Apps — turn features on and off" },
      {
        name: "description",
        content:
          "Enable or disable clients, invoices, expenses, timecards, time off and the planner for the workspace.",
      },
      { property: "og:title", content: "Apps — turn features on and off" },
      {
        property: "og:description",
        content: "Enable only the modules your team needs and hide the rest from navigation.",
      },
    ],
  }),
  component: GuardedAppsPage,
});

const APPS: { key: AppKey; name: string; description: string; icon: typeof Blocks }[] = [
  {
    key: "clients",
    name: "Clients",
    description: "Group projects by client and track client-level profitability.",
    icon: Building2,
  },
  {
    key: "invoices",
    name: "Invoices",
    description: "Bill tracked time and expenses, then track payments.",
    icon: Receipt,
  },
  {
    key: "expenses",
    name: "Expenses",
    description: "Log costs against projects and mark them billable.",
    icon: Wallet,
  },
  {
    key: "timecards",
    name: "Timecards",
    description: "Clock in and out with break tracking for shift work.",
    icon: Clock,
  },
  {
    key: "timeoff",
    name: "Time off",
    description: "Request and approve leave with balances per policy.",
    icon: CalendarRange,
  },
  {
    key: "planner",
    name: "Planner",
    description: "Schedule assignments and compare planned hours to capacity.",
    icon: Blocks,
  },
];

function AppsPage() {
  const { settings, perms } = useWorkspace();

  return (
    <div>
      <PageHeader
        title="Apps"
        subtitle="Only show the parts of the product your team actually uses."
      />
      <div className="p-4">
        <Panel bodyClassName="p-0">
          <ul>
            {APPS.map((app) => {
              const Icon = app.icon;
              const enabled = settings.apps[app.key];
              return (
                <li
                  key={app.key}
                  className="flex items-center gap-3 border-b border-border p-3 last:border-0"
                >
                  <div className="flex h-8 w-8 items-center justify-center rounded-md bg-accent">
                    <Icon className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium">{app.name}</div>
                    <div className="text-xs text-muted-foreground">{app.description}</div>
                  </div>
                  <Switch
                    checked={enabled}
                    disabled={!perms.isAdmin}
                    onCheckedChange={(v) => {
                      updateSettings((s) => {
                        s.apps[app.key] = v;
                      });
                      toast.success(`${app.name} ${v ? "enabled" : "disabled"}`);
                    }}
                  />
                </li>
              );
            })}
          </ul>
        </Panel>
      </div>
    </div>
  );
}

function GuardedAppsPage() {
  return (
    <RequirePermission capability="apps.manage">
      <AppsPage />
    </RequirePermission>
  );
}
